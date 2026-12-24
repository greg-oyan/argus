from datetime import datetime, timezone
import json
from pathlib import Path
from unittest.mock import Mock

import pytest
from requests import ConnectionError

from argus.context import cross_survey
from argus.sources.schema import SurveyDetection, SurveyLightCurve, SurveyObject
from scripts.run_nightly_pipeline import BrokerUnavailable, run_nightly_pipeline


NOW = datetime(2026, 12, 1, 6, tzinfo=timezone.utc)


def _snapshot(path: Path) -> dict:
    return {file.relative_to(path): file.read_bytes() for file in path.rglob("*") if file.is_file()}


def _adapter():
    broker = Mock(survey_name="ztf")
    obj = SurveyObject("ZTFnightly", "ztf", 15, -30, 4, 60000, 60003)
    too_few = SurveyObject("ZTFfew", "ztf", 1, 1, 1)
    broker.query_recent_objects.return_value = [obj, obj, too_few]
    broker.fetch_lightcurve.return_value = SurveyLightCurve(
        obj, [SurveyDetection(60000 + i, "r", 19 + i / 10, 0.1) for i in range(4)], [],
    )
    return broker


@pytest.fixture
def paths(tmp_path):
    return {name: tmp_path / name for name in ("output_dir", "archive_dir", "cache_dir")}


def test_nightly_build_archive_cache_and_stable_rerun(monkeypatch, paths):
    query_catalog = Mock(return_value=[])
    monkeypatch.setattr(cross_survey, "_query_simbad", query_catalog)
    broker = _adapter()
    first = run_nightly_pipeline(**paths, adapter=broker, min_detections=3, now=NOW)
    snapshot = _snapshot(paths["output_dir"])
    assert first["pipeline_funnel"] == {
        "alerts_seen": None, "objects_examined": 2, "cases_built": 1,
        "cases_worth_a_look": 0, "source_survey": "ztf",
    }
    assert first["entries"][0]["cross_survey_context_status"] == "no_match"
    assert set(first["entries"][0]["links"]) == {"json", "html", "markdown"}
    assert first["last_successful_run"] == "2026-12-01T06:00:00+00:00"
    assert (paths["archive_dir"] / "ZTFnightly.json").is_file()
    assert (paths["archive_dir"] / "manifest.json").is_file()
    assert list(paths["cache_dir"].glob("*.json"))
    second = run_nightly_pipeline(
        **paths, adapter=broker, min_detections=3, now=NOW.replace(hour=7),
    )
    assert first == second
    assert _snapshot(paths["output_dir"]) == snapshot
    broker.fetch_lightcurve.assert_called_once_with("ZTFnightly")
    query_catalog.assert_called_once()
    assert run_nightly_pipeline(**paths, offline_only=True, adapter=broker, now=NOW) == first
    assert broker.query_recent_objects.call_count == 2


def test_first_offline_empty_output_does_not_invent_run_time(paths):
    broker = _adapter()
    first = run_nightly_pipeline(**paths, offline_only=True, adapter=broker, now=NOW)
    assert first["last_successful_run"] is None
    assert first["entries"] == []
    assert first["pipeline_funnel"]["cases_built"] == 0
    assert first["pipeline_funnel"]["objects_examined"] is None
    snapshot = _snapshot(paths["output_dir"])
    run_nightly_pipeline(**paths, offline_only=True, adapter=broker, now=NOW.replace(day=2))
    assert _snapshot(paths["output_dir"]) == snapshot
    broker.query_recent_objects.assert_not_called()


@pytest.mark.parametrize("broker_fails", [False, True])
def test_refresh_removes_stale_plots_and_flat_exports(monkeypatch, paths, broker_fails):
    monkeypatch.setattr(cross_survey, "_query_simbad", Mock(return_value=[]))
    broker = _adapter()
    oid = "ZTFnightly"
    output = paths["output_dir"]
    bundle = output / oid
    bundle.mkdir(parents=True)
    stale = {bundle / f"{oid}.{suffix}.png" for suffix in ("lightcurve", "residuals")}
    stale.update(output / f"{oid}.casefile.{suffix}" for suffix in ("json", "md", "html"))
    stale.add(output / f"{oid}.json")
    legacy = json.dumps({"oid": oid, "schema_version": "1.11", "detection_count": 3})
    for path in stale | {bundle / f"{oid}.casefile.json"}:
        path.write_text(legacy, encoding="utf-8")
    unrelated = output / "unrelated.lightcurve.png"
    unrelated.write_bytes(b"unrelated")
    if broker_fails:
        broker.query_recent_objects.return_value.append(SurveyObject("ZTFbroken", "ztf", 1, 2, 10))
        broker.fetch_lightcurve.side_effect = [broker.fetch_lightcurve.return_value, ConnectionError("down")]
    index = run_nightly_pipeline(
        **paths, adapter=broker, min_detections=3, fallback_existing=True, now=NOW,
    )
    assert unrelated.read_bytes() == b"unrelated"
    if broker_fails:
        assert all(path.read_text(encoding="utf-8") == legacy for path in stale)
        return
    assert all(not path.exists() for path in stale)
    entry, = index["entries"]
    assert entry["oid"] == oid
    assert set(entry["links"]) == {"json", "html", "markdown"}
    assert entry["links"]["json"] == f"{oid}/{oid}.casefile.json"
    for suffix in ("md", "html"):
        report = (bundle / f"{oid}.casefile.{suffix}").read_text(encoding="utf-8")
        assert f"{oid}.lightcurve.png" not in report
        assert f"{oid}.residuals.png" not in report


def test_broker_failure_after_building_one_case_never_publishes_partial_batch(monkeypatch, paths):
    monkeypatch.setattr(cross_survey, "_query_simbad", Mock(return_value=[]))
    first = run_nightly_pipeline(**paths, offline_only=True, now=NOW)
    snapshot = _snapshot(paths["output_dir"])
    broker = _adapter()
    broker.query_recent_objects.return_value.append(SurveyObject("ZTFbroken", "ztf", 1, 2, 10))
    broker.fetch_lightcurve.side_effect = [broker.fetch_lightcurve.return_value, ConnectionError("down")]
    second = run_nightly_pipeline(
        **paths, adapter=broker, min_detections=3, fallback_existing=True, now=NOW,
    )
    assert second == first
    assert _snapshot(paths["output_dir"]) == snapshot
    broker.query_recent_objects.side_effect = ConnectionError("down")
    with pytest.raises(BrokerUnavailable, match="down"):
        run_nightly_pipeline(**paths, adapter=broker, now=NOW)
    assert _snapshot(paths["output_dir"]) == snapshot


def test_empty_live_lsst_run_records_zero_without_archiving(paths):
    broker = Mock(survey_name="lsst")
    broker.query_recent_objects.return_value = []
    index = run_nightly_pipeline(**paths, survey="lsst", adapter=broker, now=NOW)
    assert index["last_successful_run"] == "2026-12-01T06:00:00+00:00"
    assert index["pipeline_funnel"] == {
        "alerts_seen": None, "objects_examined": 0, "cases_built": 0,
        "cases_worth_a_look": 0, "source_survey": "lsst",
    }
    broker.fetch_lightcurve.assert_not_called()
    assert not paths["archive_dir"].exists()
