"""Bounded, unauthenticated queries to the Fink LSST REST API."""
from datetime import datetime, timedelta, timezone
import json
from urllib.request import Request, urlopen

from argus.sources._broker import RequestPacer, number, psf_flux_magnitudes, stringify_ids
from argus.sources.schema import SourceProvenance, SurveyDetection, SurveyLightCurve, SurveyObject

_FINK_URL = "https://api.lsst.fink-portal.org/api/v1"
_OBJECT_COLUMNS = "r:diaObjectId,r:ra,r:dec,r:nDiaSources,r:firstDiaSourceMjdTai,r:lastDiaSourceMjdTai"
_PHOTOMETRY_COLUMNS = "r:diaObjectId,r:midpointMjdTai,r:band,r:psfFlux,r:psfFluxErr"


class FinkLsstAdapter:
    survey_name = "lsst"
    broker_name = "Fink"

    def __init__(
        self, *, recent_tag: str | None = None, min_interval_seconds: float = 0.5,
        timeout_seconds: float = 30.0,
    ):
        self.recent_tag = recent_tag
        self.timeout_seconds = timeout_seconds
        self._pacer = RequestPacer(min_interval_seconds)
        self._objects: dict[str, SurveyObject] = {}

    def _post(self, endpoint: str, **payload) -> tuple[list[dict], SourceProvenance]:
        url = f"{_FINK_URL}/{endpoint}"
        request = Request(
            url,
            data=json.dumps({**payload, "output-format": "json"}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
        )

        def request_rows():
            with urlopen(request, timeout=self.timeout_seconds) as response:
                return json.load(response)

        rows = self._pacer.call(request_rows)
        if not isinstance(rows, list) or any(not isinstance(row, dict) for row in rows):
            raise ValueError("Fink API returned an unexpected response")
        return rows, SourceProvenance(
            self.broker_name, self.survey_name, url,
            datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "Shared public REST API; use Data Transfer for bulk retrieval.",
        )

    def _fetch_objects(self, ids: list[str]) -> list[SurveyObject]:
        rows, provenance = self._post(
            "objects", diaObjectId=",".join(ids), columns=_OBJECT_COLUMNS,
        )
        return [
            SurveyObject(
                row["r:diaObjectId"], self.survey_name,
                number(row.get("r:ra")), number(row.get("r:dec")),
                int(number(row.get("r:nDiaSources")) or 0),
                number(row.get("r:firstDiaSourceMjdTai")),
                number(row.get("r:lastDiaSourceMjdTai")),
                provenance=provenance,
            )
            for row in rows
        ]

    def query_recent_objects(
        self, days_back: int, min_detections: int, max_objects: int,
    ) -> list[SurveyObject]:
        if max_objects <= 0:
            return []
        if not self.recent_tag:
            raise ValueError("Fink recent-object queries require a configured alert tag")
        start = datetime.now(timezone.utc) - timedelta(days=days_back)
        rows, _ = self._post(
            "tags", tag=self.recent_tag, n=max_objects,
            startdate=start.strftime("%Y-%m-%d %H:%M:%S"),
            columns="r:diaObjectId",
        )
        ids = list(dict.fromkeys(str(row["r:diaObjectId"]) for row in rows))[:max_objects]
        if not ids:
            return []
        objects = [obj for obj in self._fetch_objects(ids) if obj.n_detections >= min_detections]
        self._objects.update((obj.oid, obj) for obj in objects)
        return objects[:max_objects]

    def fetch_lightcurve(self, oid: str) -> SurveyLightCurve:
        oid = str(oid)
        obj = self._objects.get(oid)
        if obj is None:
            obj = next((item for item in self._fetch_objects([oid]) if item.oid == oid), None)
            if obj is None:
                raise LookupError(f"Fink object {oid} was not found")
        rows, provenance = self._post(
            "sources", diaObjectId=oid, columns=f"{_PHOTOMETRY_COLUMNS},r:psfFlux_flag",
        )
        forced, _ = self._post("fp", diaObjectId=oid, columns=_PHOTOMETRY_COLUMNS)
        detections = []
        for row in rows:
            raw_band = row.get("r:band")
            mjd = number(row.get("r:midpointMjdTai"))
            mag, magerr = psf_flux_magnitudes(row.get("r:psfFlux"), row.get("r:psfFluxErr"))
            if raw_band in ("u", "g", "r", "i", "z", "y") and mjd is not None and mag is not None:
                if str(row.get("r:psfFlux_flag")).lower() in ("true", "1"):
                    continue
                detections.append(SurveyDetection(
                    mjd, raw_band, mag, magerr, raw_filter_id=raw_band,
                ))
        return SurveyLightCurve(
            obj, detections, [],
            stringify_ids(forced, "r:diaObjectId", "r:diaForcedSourceId"), provenance,
        )
