from dataclasses import asdict
from io import BytesIO
import json
from unittest.mock import Mock
from urllib.error import HTTPError

import pytest

from argus.casefile.build import build_casefile_from_survey
from argus.sources import _broker, fink_adapter
from argus.sources.alerce_adapter import AlerceLsstAdapter, AlerceZtfAdapter
from argus.sources.archive import ZtfHistoryArchiver
from argus.sources.schema import (
    SourceProvenance, SurveyDetection, SurveyLightCurve, SurveyNonDetection, SurveyObject,
)


LARGE_ID = 9223372036854775807


def test_normalized_case_preserves_rubin_id_bands_provenance_and_missing_uncertainty():
    provenance = SourceProvenance("Fink", "lsst")
    obj = SurveyObject(LARGE_ID, "lsst", 15.0, -28.0, provenance=provenance)
    curve = SurveyLightCurve(
        obj,
        [SurveyDetection(60100, "u", 20), SurveyDetection(60099, "r", 19)],
        [SurveyNonDetection(60098, "y", 20.5)],
    )
    assert json.loads(json.dumps(asdict(curve)))["obj"]["oid"] == str(LARGE_ID)
    case = build_casefile_from_survey(curve, "2026-10-01").to_dict()
    assert case["oid"] == str(LARGE_ID)
    assert case["source_survey"] == "lsst"
    assert case["source_provenance"]["broker"] == "Fink"
    assert case["filters_observed"] == ["r", "u", "y"]
    assert [point["band"] for point in case["light_curve_points"]] == ["r", "u"]
    assert case["light_curve_points"][1]["magerr"] is None
    assert "rb-filtered" not in case["evidence_notes"][0]
    assert case["cross_survey_context"]["status"] == "not_requested"


def test_build_empty_normalized_case():
    curve = SurveyLightCurve(SurveyObject("1", "lsst", None, None), [], [])
    case = build_casefile_from_survey(curve, "2026-10-01")
    assert case.detection_count == 0
    assert case.light_curve_points == []
    assert case.anomaly_assessment.label == "unknown"


def test_ztf_maps_history_and_retains_legacy_quality_selection(monkeypatch):
    monkeypatch.setattr("argus.sources.alerce_adapter.current_mjd", lambda: 60010.0)
    client = Mock()
    client.query_objects.side_effect = [{"items": [
        {"oid": "ZTF1", "meanra": 2, "meandec": -4, "ndet": 3, "lastmjd": 60009},
        {"oid": "ZTF2", "ndet": 10, "lastmjd": 59999},
    ]}, {"items": []}]
    client.query_lightcurve.return_value = {
        "detections": [
            {"mjd": 60009, "magpsf": 19, "sigmapsf": 0.1, "fid": 1, "rb": 0.3},
            {"mjd": 60008, "magpsf": 18, "sigmapsf": 0.2, "fid": 3},
        ],
        "non_detections": [{"mjd": 60006, "diffmaglim": 21, "fid": 2}],
    }
    adapter = AlerceZtfAdapter(client, min_interval_seconds=0)
    assert adapter.query_recent_objects(5, 3, 0) == []
    obj, = adapter.query_recent_objects(5, 3, 2)
    assert obj.oid == "ZTF1"
    assert obj.ra == 2
    curve = adapter.fetch_lightcurve(obj.oid)
    client.query_object.assert_not_called()
    assert [point.band for point in curve.detections] == ["g", "i"]
    assert curve.non_detections == [SurveyNonDetection(60006, "r", 21, 2)]
    assert curve.provenance.query_url.endswith("/ZTF1/lightcurve")
    case = build_casefile_from_survey(curve, "2026-10-01")
    assert case.detection_count == 1
    assert case.light_curve_points[0].band == "i"


@pytest.mark.parametrize("adapter_type", [AlerceZtfAdapter, AlerceLsstAdapter])
def test_alerce_recent_selection_fills_limit_with_unique_objects(monkeypatch, adapter_type):
    monkeypatch.setattr("argus.sources.alerce_adapter.current_mjd", lambda: 60010.0)
    client = Mock()
    first = {"oid": "1", "ndet": 4, "lastmjd": 60009}
    second = {"oid": "2", "ndet": 3, "lastmjd": 60008}
    client.query_objects.side_effect = [
        {"items": [first, {**first, "oid": 1}]},
        {"items": [second, {**second, "oid": "3"}]},
    ]
    adapter = adapter_type(client, min_interval_seconds=0)

    assert [obj.oid for obj in adapter.query_recent_objects(5, 3, 2)] == ["1", "2"]
    assert [call.kwargs["page"] for call in client.query_objects.call_args_list] == [1, 2]


def test_alerce_rubin_retry_and_fetch_by_id(monkeypatch):
    client = Mock()
    sleeps = []
    monkeypatch.setattr(_broker.time, "sleep", sleeps.append)
    limited = HTTPError("https://api-lsst.alerce.online", 429, "rate limited", {"Retry-After": "2"}, None)
    client.query_object.side_effect = [limited, {"oid": LARGE_ID, "ra": 12, "dec": -20, "n_det": 6}]
    client.query_lightcurve.return_value = {
        "detections": [
            {"mjd": 60100 + fid, "psfFlux": 100, "psfFluxErr": 10, "band": fid, "band_name": band}
            for fid, band in enumerate("ugrizy")
        ],
        "forced_photometry": [{"oid": LARGE_ID, "mag": 21}],
    }
    curve = AlerceLsstAdapter(client, min_interval_seconds=0).fetch_lightcurve(LARGE_ID)
    assert sleeps == [2]
    assert curve.obj.oid == str(LARGE_ID)
    assert [point.band for point in curve.detections] == list("ugrizy")
    assert curve.detections[0].mag == pytest.approx(26.4)
    assert curve.detections[0].magerr == pytest.approx(0.10857, rel=1e-4)
    assert curve.forced_photometry[0]["oid"] == str(LARGE_ID)
    client.query_lightcurve.assert_called_once_with(oid=str(LARGE_ID), survey="lsst", format="json")


def test_fink_recent_lookup_and_history(monkeypatch):
    requests = []
    payloads = {
        "tags": [{"r:diaObjectId": LARGE_ID}, {"r:diaObjectId": LARGE_ID}],
        "objects": [{"r:diaObjectId": LARGE_ID, "r:nDiaSources": 4, "r:ra": 16, "r:dec": 2}],
        "sources": [
            {"r:band": "z", "r:psfFlux": 100, "r:psfFluxErr": 10, "r:midpointMjdTai": 60100},
            {"r:band": "z", "r:psfFlux": -10, "r:midpointMjdTai": 60102},
        ],
        "fp": [{"r:diaObjectId": LARGE_ID, "r:psfFlux": -20}],
    }

    def fake_open(request, *, timeout):
        endpoint = request.full_url.rsplit("/", 1)[-1]
        requests.append((endpoint, json.loads(request.data)))
        return BytesIO(json.dumps(payloads[endpoint]).encode())

    monkeypatch.setattr(fink_adapter, "urlopen", fake_open)
    adapter = fink_adapter.FinkLsstAdapter(recent_tag="cataloged", min_interval_seconds=0)
    obj, = adapter.query_recent_objects(1, 3, 2)
    assert requests[0][1]["n"] == 2
    assert requests[-1][1]["diaObjectId"] == str(LARGE_ID)
    assert adapter.query_recent_objects(1, 5, 2) == []
    curve = adapter.fetch_lightcurve(obj.oid)
    assert [endpoint for endpoint, _ in requests[-2:]] == ["sources", "fp"]
    assert curve.obj.oid == str(LARGE_ID)
    assert curve.provenance.broker == "Fink"
    assert curve.forced_photometry[0]["r:diaObjectId"] == str(LARGE_ID)
    detection, = curve.detections
    assert detection.mag == pytest.approx(26.4)
    assert detection.magerr == pytest.approx(0.10857, rel=1e-4)
    assert curve.non_detections == []


def test_fink_empty_or_unconfigured_recent_query(monkeypatch):
    monkeypatch.setattr(fink_adapter, "urlopen", lambda *args, **kwargs: BytesIO(b"[]"))
    adapter = fink_adapter.FinkLsstAdapter(recent_tag="cataloged", min_interval_seconds=0)
    assert adapter.query_recent_objects(1, 1, 2) == []
    with pytest.raises(LookupError, match="was not found"):
        adapter.fetch_lightcurve("123")
    with pytest.raises(ValueError, match="configured alert tag"):
        fink_adapter.FinkLsstAdapter().query_recent_objects(1, 1, 2)


def test_fink_recent_selection_refills_duplicate_tags_and_deduplicates_object_rows(monkeypatch):
    adapter = fink_adapter.FinkLsstAdapter(recent_tag="cataloged", min_interval_seconds=0)
    tag_rows = [{"r:diaObjectId": oid} for oid in (LARGE_ID, str(LARGE_ID), LARGE_ID - 1)]
    provenance = SourceProvenance("Fink", "lsst")
    requests = []

    def post(endpoint, **payload):
        requests.append((endpoint, payload))
        if endpoint == "tags":
            return tag_rows[:payload["n"]], provenance
        assert endpoint == "objects"
        assert payload["diaObjectId"] == f"{LARGE_ID},{LARGE_ID - 1}"
        return [{**row, "r:nDiaSources": 4} for row in tag_rows], provenance

    monkeypatch.setattr(adapter, "_post", post)
    assert [obj.oid for obj in adapter.query_recent_objects(1, 3, 2)] == [
        str(LARGE_ID), str(LARGE_ID - 1),
    ]
    assert [payload["n"] for endpoint, payload in requests if endpoint == "tags"] == [2, 4]


def test_ztf_archive_idempotence_force_manifest_and_input_validation(tmp_path):
    archive = ZtfHistoryArchiver(tmp_path)
    provenance = SourceProvenance("ALeRCE", "ztf", retrieved_at="2026-10-01T00:00:00+00:00")
    curve = SurveyLightCurve(SurveyObject("ZTF1", "ztf", 1, 2), [], [], provenance=provenance)
    path = archive.archive(curve)
    initial = path.read_bytes()
    curve.detections.append(SurveyDetection(60100, "i", 19))
    assert archive.archive(curve) == path
    assert path.read_bytes() == initial
    archive.archive(curve, force=True)
    assert json.loads(path.read_bytes())["detections"][0]["band"] == "i"
    manifest = json.loads((tmp_path / "manifest.json").read_text())
    assert manifest["objects"]["ZTF1"]["provenance"] == asdict(provenance)
    assert "ALeRCE" in manifest["terms_note"]
    curve.obj.oid = "../unsafe"
    with pytest.raises(ValueError, match="Invalid ZTF object ID"):
        archive.archive(curve)
    curve.obj.survey = "lsst"
    with pytest.raises(ValueError, match="only ZTF"):
        archive.archive(curve)
