"""Replay survey observations at a fixed historical cutoff."""
from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
import math
from statistics import median

from argus.casefile.build import build_casefile_from_survey
from argus.config import MIN_REAL_BOGUS
from argus.sources.schema import SurveyLightCurve, SurveyObject
from argus.timemachine.manifest import FrozenManifest, FrozenObject, FrozenScoringConfig


def truncate_lightcurve(lightcurve: SurveyLightCurve, cutoff_mjd: float) -> SurveyLightCurve:
    if not math.isfinite(cutoff_mjd):
        raise ValueError("cutoff_mjd must be finite")
    detections = [point for point in lightcurve.detections if point.mjd <= cutoff_mjd]
    non_detections = [point for point in lightcurve.non_detections if point.mjd <= cutoff_mjd]
    times = [point.mjd for point in detections]
    obj = SurveyObject(
        oid=lightcurve.obj.oid, survey=lightcurve.obj.survey, ra=None, dec=None,
        n_detections=len(detections), first_mjd=min(times, default=None),
        last_mjd=max(times, default=None),
    )
    return SurveyLightCurve(obj, detections, non_detections)


def evaluate_simple_baseline(lightcurve: SurveyLightCurve, config: FrozenScoringConfig) -> dict:
    bands: dict[str, list[float]] = defaultdict(list)
    for point in lightcurve.detections:
        if not math.isfinite(point.mag):
            continue
        if lightcurve.obj.survey == "ztf" and point.quality_score is not None and not (
            point.quality_score >= MIN_REAL_BOGUS
        ):
            continue
        bands[point.band].append(point.mag)
    count = sum(map(len, bands.values()))
    amplitude = max((max(mags) - min(mags) for mags in bands.values()), default=None)
    excursion = max((median(mags) - min(mags) for mags in bands.values()), default=None)
    flagged = count >= config.baseline_min_detections and (
        (amplitude is not None and amplitude >= config.baseline_amplitude_mag_min)
        or (excursion is not None and excursion >= config.baseline_max_excursion_mag_min)
    )
    return {
        "flagged": flagged,
        "usable_detections": count,
        "max_amplitude_mag": amplitude,
        "max_excursion_mag": excursion,
    }


def _checkpoints(lightcurve: SurveyLightCurve, cutoff_mjd: float, limit: int) -> list[float]:
    times = sorted({cutoff_mjd, *(point.mjd for point in lightcurve.detections)})
    if len(times) <= limit:
        return times
    return [times[i * (len(times) - 1) // (limit - 1)] for i in range(limit)]


def evaluate_object_timemachine(
    obj: FrozenObject, lightcurve: SurveyLightCurve, config: FrozenScoringConfig,
) -> dict:
    if obj.oid != lightcurve.obj.oid:
        raise ValueError(f"Expected light curve for {obj.oid}, got {lightcurve.obj.oid}")
    truncated = truncate_lightcurve(lightcurve, obj.cutoff_mjd)
    checkpoints = _checkpoints(truncated, obj.cutoff_mjd, config.max_checkpoints)
    earliest: dict[str, float | None] = dict.fromkeys(("argus_high", "argus_medium_plus", "baseline"))

    for mjd in checkpoints:
        snapshot = truncated if mjd == obj.cutoff_mjd else truncate_lightcurve(truncated, mjd)
        snapshot_date = (date(1858, 11, 17) + timedelta(days=math.floor(mjd))).isoformat()
        case = build_casefile_from_survey(snapshot, snapshot_date, include_cross_survey_context=False)
        assessment = case.anomaly_assessment
        baseline = evaluate_simple_baseline(snapshot, config)
        flags = {
            "argus_high": assessment.score >= config.high_score_min,
            "argus_medium_plus": assessment.score >= config.medium_score_min,
            "baseline": baseline["flagged"],
        }
        for method, flag in flags.items():
            if flag and earliest[method] is None:
                earliest[method] = mjd

    return {
        "oid": obj.oid,
        "fetched": True,
        "pre_cutoff_usable_detections": case.detection_count,
        "cutoff_mjd": obj.cutoff_mjd,
        "checkpoint_count": len(checkpoints),
        "argus_score_at_cutoff": assessment.score,
        "argus_label_at_cutoff": assessment.label,
        "baseline_at_cutoff": baseline,
        "flags": {
            method: {
                "flagged_at_cutoff": flags[method],
                "first_flag_mjd": first_mjd,
                "days_before_cutoff": None if first_mjd is None else obj.cutoff_mjd - first_mjd,
            }
            for method, first_mjd in earliest.items()
        },
    }


def _ratio(numerator: int, denominator: int) -> float | None:
    return numerator / denominator if denominator else None


def summarize_results(manifest: FrozenManifest, object_results: list[dict]) -> dict:
    by_oid = {result["oid"]: result for result in object_results}
    if len(by_oid) != len(object_results) or by_oid.keys() - {obj.oid for obj in manifest.objects}:
        raise ValueError("Results must identify distinct objects in the frozen manifest")
    groups: dict[str, dict] = {}
    covered: dict[str, list[dict]] = {}
    for group in ("unusual", "ordinary"):
        objects = [obj for obj in manifest.objects if obj.group == group]
        fetched = [by_oid[obj.oid] for obj in objects if by_oid.get(obj.oid, {}).get("fetched")]
        covered[group] = [
            result for result in fetched
            if result["pre_cutoff_usable_detections"] >= manifest.scoring_config.argus_min_detections
        ]
        groups[group] = {
            "frozen": len(objects), "fetched": len(fetched), "covered": len(covered[group]),
            "coverage": _ratio(len(covered[group]), len(objects)),
        }
    totals = {key: sum(group[key] for group in groups.values()) for key in ("frozen", "fetched", "covered")}
    totals["coverage"] = _ratio(totals["covered"], totals["frozen"])

    methods = {}
    for method in ("argus_high", "argus_medium_plus", "baseline"):
        lead_times = [
            result["flags"][method]["days_before_cutoff"] for result in covered["unusual"]
            if result["flags"][method]["first_flag_mjd"] is not None
        ]
        tp = len(lead_times)
        fp = sum(result["flags"][method]["first_flag_mjd"] is not None for result in covered["ordinary"])
        methods[method] = {
            "true_positives": tp,
            "false_positives": fp,
            "recall": _ratio(tp, len(covered["unusual"])),
            "false_positive_rate": _ratio(fp, len(covered["ordinary"])),
            "precision": _ratio(tp, tp + fp),
            "median_days_before_cutoff": median(lead_times) if lead_times else None,
        }
    return {"counts": totals, "groups": groups, "methods": methods}
