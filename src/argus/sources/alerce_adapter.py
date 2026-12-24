"""ALeRCE ZTF history and Rubin Multi-Survey API adapters."""
from datetime import datetime, timezone
from itertools import count
from urllib.parse import quote, urlencode

from alerce.core import Alerce

from argus.ingest.alerce import current_mjd
from argus.sources._broker import RequestPacer, number, psf_flux_magnitudes, stringify_ids, value
from argus.sources.schema import (
    SourceProvenance, SurveyDetection, SurveyLightCurve, SurveyNonDetection, SurveyObject,
)

ZTF_TERMS_NOTE = "Shared public service; bounded case-file history only. Credit ZTF and ALeRCE."
_ZTF_URL = "https://api.alerce.online/ztf/v1/objects"
_LSST_URL = "https://api-lsst.alerce.online"


class _AlerceAdapter:
    broker_name = "ALeRCE"
    survey_name: str

    def __init__(self, client=None, *, min_interval_seconds: float = 0.5):
        self._client = client if client is not None else Alerce(ztf_backend="legacy")
        if client is None:
            broker_client = (
                self._client.legacy_ztf_client if self.survey_name == "ztf"
                else self._client.multisurvey_client
            )
            broker_client.session.request = self._with_timeout(broker_client.session.request)
        self._pacer = RequestPacer(min_interval_seconds)
        self._objects: dict[str, SurveyObject] = {}

    @staticmethod
    def _with_timeout(request):
        def bounded_request(*args, **kwargs):
            kwargs.setdefault("timeout", 30)
            return request(*args, **kwargs)
        return bounded_request

    def _provenance(self, url: str) -> SourceProvenance:
        return SourceProvenance(
            self.broker_name, self.survey_name, url,
            datetime.now(timezone.utc).isoformat(timespec="seconds"),
            ZTF_TERMS_NOTE if self.survey_name == "ztf" else "Shared public Multi-Survey API.",
        )

    def _object(self, row: dict, provenance: SourceProvenance) -> SurveyObject:
        label = value(row, "class", "class_name")
        classification = None if label is None else {
            "class": str(label),
            "classifier": value(row, "classifier", "classifier_name"),
            "probability": number(row.get("probability")),
            "source": self.broker_name,
        }
        oid = value(row, "oid", "objectId")
        if oid is None:
            raise ValueError("ALeRCE object is missing an identifier")
        return SurveyObject(
            oid, self.survey_name,
            number(value(row, "meanra", "ra")), number(value(row, "meandec", "dec")),
            int(number(value(row, "ndet", "n_det")) or 0),
            number(value(row, "firstmjd", "first_mjd")),
            number(value(row, "lastmjd", "last_mjd")),
            classification, provenance,
        )

    def query_recent_objects(
        self, days_back: int, min_detections: int, max_objects: int,
    ) -> list[SurveyObject]:
        if max_objects <= 0:
            return []
        ztf = self.survey_name == "ztf"
        url = _ZTF_URL if ztf else f"{_LSST_URL}/object_api/list_objects"
        page_size = min(100, max_objects)
        threshold = current_mjd() - days_back
        results: dict[str, SurveyObject] = {}
        for page in count(1):
            params = {
                "ndet" if ztf else "n_det": min_detections, "lastmjd": threshold,
                "page": page, "page_size": page_size, "order_by": "lastmjd", "order_mode": "DESC",
            }
            rows = self._pacer.call(
                self._client.query_objects, format="json", survey=self.survey_name, **params,
            )
            if isinstance(rows, dict):
                rows = rows["items"]
            provenance = self._provenance(
                f"{url}?{urlencode(params if ztf else {**params, 'survey': self.survey_name}, doseq=True)}"
            )
            for row in rows:
                obj = self._object(row, provenance)
                if obj.n_detections >= min_detections and (
                    obj.last_mjd is not None and obj.last_mjd >= threshold
                ):
                    results.setdefault(obj.oid, obj)
                    if len(results) == max_objects:
                        break
            if len(results) == max_objects or len(rows) < page_size:
                break
        selected = list(results.values())
        self._objects.update((obj.oid, obj) for obj in selected)
        return selected

    def _band(self, row: dict) -> tuple[str | None, str | int | None]:
        raw = value(row, "fid", "band")
        band = value(row, "band_name", "filter", "band")
        if self.survey_name == "ztf":
            band = {"1": "g", "2": "r", "3": "i"}.get(str(raw), band)
        return (band if band in ("u", "g", "r", "i", "z", "y") else None), raw

    def fetch_lightcurve(self, oid: str) -> SurveyLightCurve:
        oid = str(oid)
        ztf = self.survey_name == "ztf"
        escaped_oid = quote(oid, safe="")
        obj = self._objects.get(oid)
        if obj is None:
            row = self._pacer.call(
                self._client.query_object, oid=oid, survey=self.survey_name, format="json",
            )
            object_url = (
                f"{_ZTF_URL}/{escaped_oid}" if ztf else
                f"{_LSST_URL}/object_api/object?survey_id=lsst&oid={escaped_oid}"
            )
            obj = self._object(row, self._provenance(object_url))
        raw = self._pacer.call(
            self._client.query_lightcurve, oid=oid, survey=self.survey_name, format="json",
        )
        url = (
            f"{_ZTF_URL}/{escaped_oid}/lightcurve" if ztf else
            f"{_LSST_URL}/lightcurve_api/lightcurve?survey_id=lsst&oid={escaped_oid}"
        )
        detections, non_detections = [], []
        for row in raw.get("detections") or []:
            band, fid = self._band(row)
            mjd = number(row.get("mjd"))
            mag = number(value(row, "magpsf", "mag"))
            magerr = number(value(row, "sigmapsf", "e_mag", "magerr", "mag_error"))
            if not ztf and mag is None and not row.get("psfFlux_flag"):
                mag, magerr = psf_flux_magnitudes(row.get("psfFlux"), row.get("psfFluxErr"))
            if band is not None and mjd is not None and mag is not None:
                detections.append(SurveyDetection(
                    mjd, band, mag, magerr,
                    number(value(row, "rb", "real_bogus", "reliability")), fid,
                ))
        for row in raw.get("non_detections") or []:
            band, fid = self._band(row)
            mjd = number(row.get("mjd"))
            limit = number(value(row, "diffmaglim", "limiting_mag"))
            if band is not None and mjd is not None and limit is not None:
                non_detections.append(SurveyNonDetection(mjd, band, limit, fid))
        return SurveyLightCurve(
            obj, detections, non_detections,
            stringify_ids(
                raw.get("forced_photometry") or [], "oid", "objectId", "diaObjectId",
                "diaSourceId", "diaForcedSourceId", "measurement_id", "candid",
            ),
            self._provenance(url),
        )


class AlerceZtfAdapter(_AlerceAdapter):
    survey_name = "ztf"


class AlerceLsstAdapter(_AlerceAdapter):
    survey_name = "lsst"
