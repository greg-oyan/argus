from collections import Counter
from dataclasses import replace
import json
from pathlib import Path

import pytest
import requests

from argus.sources._broker import RequestPacer
from argus.sources.schema import (
    SourceProvenance, SurveyDetection, SurveyLightCurve, SurveyNonDetection, SurveyObject,
)
from argus.timemachine.harness import (
    evaluate_object_timemachine, evaluate_simple_baseline, summarize_results, truncate_lightcurve,
)
from argus.timemachine.manifest import (
    DEFAULT_MANIFEST_PATH, MANIFEST_VERSION, FrozenManifest, FrozenObject, FrozenScoringConfig,
    load_manifest, save_manifest,
)
from scripts.build_timemachine_manifest import BTS_URL, UNUSUAL_TYPES, select_cohort
from scripts.run_timemachine import fetch_lightcurve, render_report


CUTOFF = 58010.0
OID = "ZTF18aajqcue"
CONFIG = FrozenScoringConfig()
FROZEN_AT = "2026-12-23T00:00:00+00:00"


def frozen_object(oid=OID, group="unusual"):
    return FrozenObject(oid, "SN2018don", group, "SLSN-I", CUTOFF, "Synthetic fixture", "BTS", BTS_URL)


def lightcurve():
    provenance = SourceProvenance("ALeRCE", "ztf", retrieved_at="2026-12-23")
    detections = [
        SurveyDetection(58000.0 + index, "r", mag, 0.05, 0.9)
        for index, mag in enumerate([20, 20.1, 19.5, 20.2, 18, 19.7, 18.5, 19.6])
    ]
    detections += [
        SurveyDetection(CUTOFF, "g", 21, 0.05),
        SurveyDetection(CUTOFF + 1, "r", 10, 0.05, 1.0),
    ]
    return SurveyLightCurve(
        SurveyObject(OID, "ztf", 10.0, -15.0, 800, 57500, 58500, {"class": "external"}, provenance),
        detections, [SurveyNonDetection(t, "g", 21) for t in (57999, CUTOFF, CUTOFF + 1)],
        [{"mjd": 58000}, {"mjd": CUTOFF + 1}], provenance,
    )


def test_truncate_includes_cutoff_and_removes_archive_metadata():
    original = lightcurve()
    snapshot = truncate_lightcurve(original, CUTOFF)
    assert len(snapshot.detections) == snapshot.obj.n_detections == 9
    assert max(point.mjd for point in snapshot.detections) == snapshot.obj.last_mjd == CUTOFF
    assert snapshot.obj.first_mjd == 58000
    assert [point.mjd for point in snapshot.non_detections] == [57999, CUTOFF]
    assert snapshot.obj.classification_metadata is snapshot.obj.provenance is snapshot.provenance is None
    assert snapshot.obj.ra is snapshot.obj.dec is None
    assert not snapshot.forced_photometry
    assert original.obj.n_detections == 800 and len(original.detections) == 10
    with pytest.raises(ValueError, match="finite"):
        truncate_lightcurve(original, float("inf"))


def test_baseline_applies_quality_and_uses_within_band_amplitude_or_excursion():
    snapshot = truncate_lightcurve(lightcurve(), CUTOFF)
    assert evaluate_simple_baseline(snapshot, CONFIG)["flagged"]
    snapshot.detections = [
        SurveyDetection(58000, band, mag, quality_score=quality)
        for band, mag, quality in [
            ("g", 15, 1.0), ("g", 15, 1.0), ("g", 15, 1.0),
            ("r", 22, 1.0), ("r", 22, 1.0), ("r", 11, 0.1),
        ]
    ]
    result = evaluate_simple_baseline(snapshot, CONFIG)
    assert result["usable_detections"] == 5
    assert result["max_amplitude_mag"] == result["max_excursion_mag"] == 0
    assert not result["flagged"]
    snapshot.detections[0] = replace(snapshot.detections[0], mag=14.4)
    result = evaluate_simple_baseline(snapshot, CONFIG)
    assert result["max_amplitude_mag"] < CONFIG.baseline_amplitude_mag_min
    assert result["max_excursion_mag"] >= CONFIG.baseline_max_excursion_mag_min
    assert result["flagged"]
    snapshot.detections = []
    assert evaluate_simple_baseline(snapshot, CONFIG) == {
        "flagged": False, "usable_detections": 0, "max_amplitude_mag": None, "max_excursion_mag": None,
    }


def test_replay_uses_real_scorer_and_is_unchanged_by_future_data():
    original = lightcurve()
    result = evaluate_object_timemachine(frozen_object(), original, CONFIG)
    assert result == evaluate_object_timemachine(frozen_object(), truncate_lightcurve(original, CUTOFF), CONFIG)
    assert result["checkpoint_count"] == 9
    assert result["pre_cutoff_usable_detections"] == 9
    assert result["argus_label_at_cutoff"] == "high"
    assert result["argus_score_at_cutoff"] >= CONFIG.high_score_min
    assert result["flags"]["baseline"] == {
        "flagged_at_cutoff": True, "first_flag_mjd": 58004, "days_before_cutoff": 6,
    }
    high = result["flags"]["argus_high"]
    medium = result["flags"]["argus_medium_plus"]
    assert 58000 <= medium["first_flag_mjd"] <= high["first_flag_mjd"] <= CUTOFF


def test_replay_samples_endpoints_and_handles_empty_or_mismatched_curves(monkeypatch):
    from argus.timemachine import harness

    real_builder = harness.build_casefile_from_survey
    snapshots = []

    def recording_builder(snapshot, date, *, include_cross_survey_context):
        assert not include_cross_survey_context
        assert not snapshot.obj.classification_metadata
        snapshots.append(tuple(point.mjd for point in snapshot.detections))
        return real_builder(snapshot, date, include_cross_survey_context=False)

    monkeypatch.setattr(harness, "build_casefile_from_survey", recording_builder)
    obj = replace(frozen_object(), cutoff_mjd=58000.50)
    curve = lightcurve()
    curve.detections = [SurveyDetection(58000 + i / 100, "g", 17) for i in range(52)]
    result = evaluate_object_timemachine(obj, curve, CONFIG)
    assert result["checkpoint_count"] == len(snapshots) == 20
    assert snapshots[0] == (58000,)
    assert max(snapshots[-1]) == 58000.50
    assert [max(s) for s in snapshots] == sorted(set(max(s) for s in snapshots))

    empty = truncate_lightcurve(curve, 57900)
    result = evaluate_object_timemachine(obj, empty, CONFIG)
    assert result["argus_label_at_cutoff"] == "unknown"
    assert result["checkpoint_count"] == 1 and result["pre_cutoff_usable_detections"] == 0
    assert all(flag["first_flag_mjd"] is None for flag in result["flags"].values())
    with pytest.raises(ValueError, match="Expected light curve"):
        evaluate_object_timemachine(replace(obj, oid="different"), empty, CONFIG)


def test_summarize_uses_covered_groups_and_reports_unavailable_metrics():
    objects = tuple(frozen_object(key, group) for key, group in [
        ("u1", "unusual"), ("u2", "unusual"), ("u3", "unusual"), ("u4", "unusual"),
        ("o1", "ordinary"), ("o2", "ordinary"), ("o3", "ordinary"),
    ])
    manifest = FrozenManifest(MANIFEST_VERSION, FROZEN_AT, CONFIG, objects)

    def result(oid, count, high=None, medium=None, baseline=None):
        return {
            "oid": oid, "fetched": True, "pre_cutoff_usable_detections": count,
            "flags": {
                key: {"first_flag_mjd": CUTOFF - lead if lead is not None else None,
                      "days_before_cutoff": lead}
                for key, lead in [("argus_high", high), ("argus_medium_plus", medium), ("baseline", baseline)]
            },
        }

    rows = [
        result("u1", 9, high=1, medium=4), result("u2", 5, medium=2, baseline=3),
        result("u3", 2), result("o1", 5, high=0, medium=0, baseline=1), result("o2", 3),
        {"oid": "o3", "fetched": False},
    ]
    summary = summarize_results(manifest, rows)
    assert summary["groups"]["unusual"] == {"frozen": 4, "fetched": 3, "covered": 2, "coverage": 0.5}
    assert summary["counts"] == {"frozen": 7, "fetched": 5, "covered": 4, "coverage": 4 / 7}
    assert summary["methods"]["argus_high"] == {
        "true_positives": 1, "false_positives": 1, "recall": 0.5,
        "false_positive_rate": 0.5, "precision": 0.5, "median_days_before_cutoff": 1,
    }
    assert summary["methods"]["argus_medium_plus"]["recall"] == 1
    assert summary["methods"]["argus_medium_plus"]["median_days_before_cutoff"] == 3
    assert summary["methods"]["baseline"]["median_days_before_cutoff"] == 3
    assert summarize_results(manifest, [])["methods"]["baseline"]["precision"] is None
    with pytest.raises(ValueError, match="distinct objects"):
        summarize_results(manifest, [rows[0], rows[0]])


def test_committed_manifest_has_required_real_cohort_and_citations():
    path = Path(__file__).resolve().parents[1] / DEFAULT_MANIFEST_PATH
    manifest = load_manifest(path)
    assert Counter(obj.group for obj in manifest.objects) == {"unusual": 60, "ordinary": 520}
    strata = Counter(obj.catalog_type for obj in manifest.objects if obj.group == "unusual")
    assert set(strata) == set(UNUSUAL_TYPES)
    assert min(strata.values()) >= 4
    for obj in manifest.objects:
        assert obj.source_catalog and obj.source_url == BTS_URL
        assert obj.object_url and obj.object_url.endswith(f"/{obj.oid}/lightcurve")
        assert obj.cutoff_mjd > 58000


def test_manifest_round_trip_and_immutability(tmp_path):
    path = tmp_path / "cohort.json"
    manifest = FrozenManifest(MANIFEST_VERSION, FROZEN_AT, CONFIG, (frozen_object(),))
    save_manifest(manifest, path)
    assert load_manifest(path) == manifest
    with pytest.raises(FileExistsError):
        save_manifest(manifest, path)
    with pytest.raises(ValueError, match="does not match"):
        replace(CONFIG, argus_min_detections=4).validate_scorer()
    with pytest.raises(ValueError, match="does not cover every frozen unusual stratum"):
        select_cohort("ZTFID,IAUID,type,peakt\nZTF18aajqcue,SN2018don,SLSN-I,272.68\n")


def test_fetch_uses_cache_and_preserves_http_errors(tmp_path, monkeypatch):
    cache = tmp_path / "cache"
    session = requests.Session()
    calls = []
    payload = {
        "detections": [{"mjd": 58001, "fid": 2, "magpsf": 17, "magpsf_corr": 11, "rb": 0.9}],
        "non_detections": [{"mjd": 58000, "fid": 1, "diffmaglim": 21}],
    }

    def get(url, *, timeout):
        calls.append((url, timeout))
        response = requests.Response()
        response.url = url
        if OID in url:
            response.status_code = 200
            response._content = json.dumps(payload).encode()
        else:
            response.status_code = 404
        return response

    monkeypatch.setattr(session, "get", get)
    pacer = RequestPacer(0)
    curve = fetch_lightcurve(OID, cache, session, pacer)
    assert curve.detections[0].mag == 17 and curve.non_detections[0].band == "g"
    assert fetch_lightcurve(OID, cache, session, pacer) == curve
    assert len(calls) == 1 and calls[0][1] == 10
    with pytest.raises(requests.HTTPError, match="404"):
        fetch_lightcurve("ZTF18bbbbbbb", cache, session, pacer)


def test_report_labels_unavailable_metrics_and_escapes_catalog_text():
    obj = replace(frozen_object(), iau_name="<external>", object_url="javascript:bad")
    manifest = FrozenManifest(MANIFEST_VERSION, FROZEN_AT, CONFIG, (obj,))
    html = render_report(manifest, {
        "evaluated_at_utc": FROZEN_AT, "summary": summarize_results(manifest, []),
    })
    assert "Unavailable" in html
    assert "not</strong> days before identification" in html
    assert "&lt;external&gt;" in html and "<external>" not in html and "javascript:" not in html
