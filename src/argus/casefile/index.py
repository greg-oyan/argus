"""Static case-file index generation.

The index is a review aid over existing case-file JSON artifacts. It uses a
transparent review-priority heuristic for sorting, but it does not recompute
metrics or infer physical identity.
"""
from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from html import escape
from pathlib import Path
from typing import Any

from argus.config import CASEFILES_DIR

INDEX_VERSION = "1.2"
REVIEW_PRIORITY_CAVEAT = (
    "Review priority is a queue sorting heuristic. It orders the review queue "
    "for inspection; it is not a model score or object-identity claim."
)
ANOMALY_ASSESSMENT_DEFINITION = (
    "anomaly_assessment is an evidence triage summary inside this case file. "
    "It summarizes available signals for review; it is not an object-identity claim."
)


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _as_dict(value: Any) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}


def _as_list(value: Any) -> list[Any]:
    if value is None:
        return []
    if isinstance(value, list):
        return value
    if isinstance(value, tuple):
        return list(value)
    return [value]


def _plain(value: Any) -> str:
    if value is None:
        return "Not available"
    if isinstance(value, float):
        return f"{value:.6g}"
    if isinstance(value, (int, bool)):
        return str(value)
    if isinstance(value, str):
        text = value.strip()
        return text if text else "Not available"
    if isinstance(value, (list, tuple, dict)):
        return json.dumps(value, sort_keys=True, default=str)
    return str(value)


def _h(value: Any) -> str:
    return escape(_plain(value), quote=True)


def _looks_like_casefile(data: Any) -> bool:
    if not isinstance(data, dict):
        return False
    return bool(data.get("oid") and data.get("source_date") and data.get("schema_version"))


def _flatten_text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, dict):
        return " ".join(_flatten_text(item) for item in value.values())
    if isinstance(value, (list, tuple, set)):
        return " ".join(_flatten_text(item) for item in value)
    return str(value)


def _as_float(value: Any) -> float | None:
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def find_casefile_json_paths(casefile_dir: Path) -> list[Path]:
    """Find likely Argus case-file JSON files under a directory."""
    root = Path(casefile_dir)
    if not root.exists():
        return []

    paths: list[Path] = []
    for path in sorted(root.rglob("*.json")):
        if path.name.lower() == "index.json":
            continue
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError, UnicodeDecodeError):
            continue
        if _looks_like_casefile(data):
            paths.append(path)
    return paths


def _model_comparison(case_data: dict[str, Any], model_type: str) -> dict[str, Any]:
    for comparison in _as_list(case_data.get("model_comparisons")):
        comparison = _as_dict(comparison)
        if comparison.get("model_type") == model_type:
            return comparison
    return {}


def _model_status(case_data: dict[str, Any], model_type: str) -> str:
    comparison = _model_comparison(case_data, model_type)
    return str(comparison.get("status") or "missing")


def _summary_field(case_data: dict[str, Any], name: str) -> str:
    narrative = _as_dict(case_data.get("evidence_narrative"))
    if narrative.get(name):
        return str(narrative[name])
    comparison_summary = _as_dict(case_data.get("comparison_summary"))
    if name == "headline" and comparison_summary.get("headline"):
        return str(comparison_summary["headline"])
    if name == "short_summary" and comparison_summary.get("summary"):
        return str(comparison_summary["summary"])
    return "Evidence summary is not available for this case file."


def _artifact_base(json_path: Path, oid: str) -> str:
    name = json_path.name
    if name.endswith(".casefile.json"):
        return name.removesuffix(".casefile.json")
    if name.endswith(".json"):
        return name.removesuffix(".json")
    return oid


def _relative_link(target: Path, base_dir: Path) -> str:
    return _posix_path(os.path.relpath(target.resolve(), start=base_dir.resolve()))


def _posix_path(path: Path | str) -> str:
    return str(path).replace("\\", "/")


def _artifact_links(json_path: Path, oid: str, base_dir: Path) -> dict[str, str]:
    stem = _artifact_base(json_path, oid)
    candidates = {
        "json": json_path,
        "markdown": json_path.with_name(f"{stem}.casefile.md"),
        "html": json_path.with_name(f"{stem}.casefile.html"),
        "light_curve_png": json_path.with_name(f"{stem}.lightcurve.png"),
        "residual_png": json_path.with_name(f"{stem}.residuals.png"),
    }
    links: dict[str, str] = {"json": _relative_link(json_path, base_dir)}
    for key, path in candidates.items():
        if key == "json":
            continue
        if path.exists():
            links[key] = _relative_link(path, base_dir)
    return links


def review_priority_level(score: int) -> str:
    """Map a review-priority score to a readable level."""
    if score <= 2:
        return "low"
    if score <= 5:
        return "medium"
    return "high"


def _gaussian_priority_reason(case_data: dict[str, Any]) -> str | None:
    comparison = _model_comparison(case_data, "gaussian_bump")
    status = str(comparison.get("status") or "")
    if not comparison or status == "insufficient_data":
        return None

    comparison_summary = _as_dict(case_data.get("comparison_summary"))
    text = _flatten_text([
        status,
        comparison.get("residual_summary"),
        comparison.get("interpretation"),
        comparison_summary.get("headline"),
        comparison_summary.get("summary"),
    ]).lower()
    markers = (
        "not well explained",
        "substantial residual",
        "captures only part",
        "poorly",
    )
    metrics = _as_dict(comparison.get("fit_metrics"))
    reduced_chi2 = _as_float(metrics.get("reduced_chi2"))

    if status == "fit_failed" or any(marker in text for marker in markers):
        return "Gaussian bump comparator indicates the single smooth bump is not a clean fit."
    if reduced_chi2 is not None and reduced_chi2 >= 2.0:
        return "Gaussian bump comparator has elevated residual structure relative to reported errors."
    return None


def _variability_priority_reason(case_data: dict[str, Any]) -> str | None:
    comparison = _model_comparison(case_data, "variability_texture")
    if str(comparison.get("status") or "") != "computed":
        return None

    metrics = _as_dict(comparison.get("fit_metrics"))
    behavior_hint = str(metrics.get("behavior_hint") or "").lower()
    sign_changes = _as_float(metrics.get("smoothed_sign_changes")) or 0
    materially_larger = bool(metrics.get("variability_materially_larger_than_errors"))
    text = _flatten_text([
        comparison.get("residual_summary"),
        comparison.get("interpretation"),
    ]).lower()

    if (
        behavior_hint == "repeated_or_irregular"
        or (materially_larger and sign_changes >= 2)
        or "repeated or irregular" in text
        or "multiple meaningful turns" in text
    ):
        return "Variability texture suggests repeated or irregular behavior."
    return None


def compute_review_priority(case_data: dict[str, Any]) -> dict[str, Any]:
    """Use the assessment for queue priority, or fall back for legacy cases."""
    feature_summary = _as_dict(case_data.get("feature_summary"))
    checks_available = sum((
        feature_summary.get("status") == "computed",
        _model_status(case_data, "gaussian_bump") == "fitted_baseline",
        _model_status(case_data, "variability_texture") == "computed",
    ))
    score_cap = 10 if checks_available == 3 else 5 if checks_available == 2 else 2
    assessment = _as_dict(case_data.get("anomaly_assessment"))
    label = assessment.get("label")
    if (
        assessment.get("status") != "missing"
        and isinstance(assessment.get("score"), int)
        and label in ("low", "medium", "high", "unknown")
    ):
        reasons = _as_list(assessment.get("drivers")).copy()
        cautions = _as_list(assessment.get("cautions"))
        inputs = _as_dict(assessment.get("input_summary"))
        score = min(assessment["score"], score_cap)
        original_level = "low" if label == "unknown" else label
        level = original_level
        capped_level = review_priority_level(score_cap)
        if (level == "high" and capped_level != "high") or (
            level == "medium" and capped_level == "low"
        ):
            level = capped_level
        if checks_available < 3 and (score != assessment["score"] or level != original_level):
            reasons.append(f"Only {checks_available} of 3 core evidence checks are available.")
        elif inputs.get("confidence_tier") in ("partial", "limited") and cautions:
            reasons.append(cautions[0])
        return {
            "score": score,
            "level": level,
            "reasons": reasons,
            "source": "anomaly_assessment",
            "caveat": REVIEW_PRIORITY_CAVEAT,
        }

    score = 0
    reasons: list[str] = []

    gaussian_reason = _gaussian_priority_reason(case_data)
    if gaussian_reason:
        score += 3
        reasons.append(gaussian_reason)

    variability_reason = _variability_priority_reason(case_data)
    if variability_reason:
        score += 2
        reasons.append(variability_reason)

    if str(feature_summary.get("status") or "") == "computed":
        score += 1
        reasons.append("Standard descriptive features were computed.")

    recommended = _as_list(case_data.get("recommended_next_checks"))
    if recommended:
        score += 1
        reasons.append("A recommended next check is recorded for human review.")

    uncapped_score = score
    score = max(0, min(score_cap, score - (checks_available == 2)))
    if score < uncapped_score:
        reasons.append(f"Only {checks_available} of 3 core evidence checks are available.")
    if not reasons:
        reasons.append("No review-priority signals were available from the indexable fields.")
    return {
        "score": score,
        "level": review_priority_level(score),
        "reasons": reasons,
        "caveat": REVIEW_PRIORITY_CAVEAT,
    }


def _indexable_anomaly_assessment(case_data: dict[str, Any]) -> dict[str, Any]:
    assessment = _as_dict(case_data.get("anomaly_assessment"))
    if not assessment:
        return {
            "status": "missing",
            "score": None,
            "label": "unknown",
            "drivers": [],
            "cautions": ["No anomaly_assessment block is present in this case file."],
            "caveat": "Assessment is unavailable for this index entry.",
        }
    return {
        "status": str(assessment.get("status") or "missing"),
        "score": assessment.get("score"),
        "label": str(assessment.get("label") or "unknown"),
        "drivers": _as_list(assessment.get("drivers"))[:4],
        "cautions": _as_list(assessment.get("cautions"))[:3],
        "caveat": assessment.get("caveat"),
    }


def extract_index_entry(
    case_data: dict[str, Any],
    json_path: Path,
    *,
    base_dir: Path,
) -> dict[str, Any]:
    """Extract one feed-shaped index entry from an existing case file."""
    oid = str(case_data.get("oid") or json_path.stem)
    feature_summary = _as_dict(case_data.get("feature_summary"))
    cross_survey_context = _as_dict(case_data.get("cross_survey_context"))
    recommended = _as_list(case_data.get("recommended_next_checks"))
    classification_metadata = case_data.get("classification_metadata")
    cross_status = str(cross_survey_context.get("status") or "missing")
    context_enriched = bool(case_data.get("context_enriched")) or cross_status == "queried"

    return {
        "oid": oid,
        "source_date": case_data.get("source_date"),
        "generated_at": case_data.get("generated_at"),
        "schema_version": case_data.get("schema_version"),
        "headline": _summary_field(case_data, "headline"),
        "short_summary": _summary_field(case_data, "short_summary"),
        "detection_count": case_data.get("detection_count"),
        "non_detection_count": case_data.get("non_detection_count"),
        "filters_observed": _as_list(case_data.get("filters_observed")),
        "time_span_days": case_data.get("time_span_days"),
        "classification_metadata": {
            "kind": "external_metadata",
            "value": classification_metadata,
        },
        "gaussian_comparator_status": _model_status(case_data, "gaussian_bump"),
        "variability_texture_status": _model_status(case_data, "variability_texture"),
        "feature_summary_status": str(feature_summary.get("status") or "missing"),
        "sncosmo_template_probe_status": _model_status(
            case_data, "sncosmo_template_probe"
        ),
        "cross_survey_context_status": cross_status,
        "context_enriched": context_enriched,
        "anomaly_assessment": _indexable_anomaly_assessment(case_data),
        "review_priority": compute_review_priority(case_data),
        "top_recommended_next_check": (
            str(recommended[0]) if recommended else "No next check recorded."
        ),
        "links": _artifact_links(json_path, oid, base_dir),
    }


def build_casefile_index(
    casefile_dir: Path | str = CASEFILES_DIR,
    *,
    output_dir: Path | str | None = None,
    generated_at: str | None = None,
    pipeline_funnel: dict[str, Any] | None = None,
    last_successful_run: str | None = None,
) -> dict[str, Any]:
    """Build a static index document from existing case-file JSON files."""
    root = Path(casefile_dir)
    base_dir = Path(output_dir) if output_dir is not None else root
    entries: list[dict[str, Any]] = []

    for path in find_casefile_json_paths(root):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError, UnicodeDecodeError):
            continue
        entries.append(extract_index_entry(data, path, base_dir=base_dir))

    entries.sort(
        key=lambda entry: (
            -int(_as_dict(entry.get("review_priority")).get("score") or 0),
            str(entry.get("oid") or ""),
        )
    )
    timestamp = generated_at or _utc_now()
    funnel = pipeline_funnel or {}
    return {
        "index_version": INDEX_VERSION,
        "generated_at": timestamp,
        "last_successful_run": last_successful_run,
        "pipeline_funnel": {
            "alerts_seen": funnel.get("alerts_seen"),
            "objects_examined": funnel.get("objects_examined"),
            "cases_built": funnel.get("cases_built", len(entries)),
            "cases_worth_a_look": funnel.get("cases_worth_a_look", sum(
                entry["review_priority"]["level"] in ("medium", "high") for entry in entries
            )),
            "source_survey": funnel.get("source_survey"),
        },
        "casefile_dir": _posix_path(root),
        "case_count": len(entries),
        "sort_order": "review_priority_desc_then_oid",
        "description": (
            "Static case-file review index built from existing Argus case-file JSON. "
            "Entries are sorted by a transparent review-priority heuristic for inspection. "
            f"{ANOMALY_ASSESSMENT_DEFINITION}"
        ),
        "entries": entries,
    }


def write_index_json(index: dict[str, Any], output_path: Path | str) -> Path:
    """Write index JSON."""
    path = Path(output_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(index, indent=2, default=str), encoding="utf-8")
    return path


def _status_list(entry: dict[str, Any]) -> str:
    statuses = [
        ("Gaussian", entry.get("gaussian_comparator_status")),
        ("Variability", entry.get("variability_texture_status")),
        ("Features", entry.get("feature_summary_status")),
        ("sncosmo", entry.get("sncosmo_template_probe_status")),
        ("Catalog context", entry.get("cross_survey_context_status")),
    ]
    return "\n".join(
        f'<span class="status"><strong>{_h(label)}:</strong> {_h(status)}</span>'
        for label, status in statuses
    )


def _assessment_block(entry: dict[str, Any]) -> str:
    assessment = _as_dict(entry.get("anomaly_assessment"))
    score = assessment.get("score")
    score_text = "n/a" if score is None else f"{_plain(score)}/10"
    drivers = _as_list(assessment.get("drivers"))
    driver_items = "\n".join(f"<li>{_h(driver)}</li>" for driver in drivers[:3])
    return "\n".join([
        '<div class="assessment">',
        "<p><strong>Evidence triage:</strong> "
        f'<span class="assessment-label">{_h(assessment.get("label") or "unknown")}</span> '
        f'<span class="assessment-score">{_h(score_text)}</span> '
        f'<span class="muted">({_h(assessment.get("status") or "missing")})</span></p>',
        f'<p class="priority-caveat">{_h(ANOMALY_ASSESSMENT_DEFINITION)}</p>',
        f"<ul>{driver_items}</ul>" if drivers else '<p class="muted">No assessment drivers recorded.</p>',
        f'<p class="priority-caveat">{_h(assessment.get("caveat") or "Assessment supports review only.")}</p>',
        "</div>",
    ])


def _artifact_link_list(entry: dict[str, Any]) -> str:
    labels = {
        "html": "HTML",
        "markdown": "Markdown",
        "json": "JSON",
        "light_curve_png": "Light curve",
        "residual_png": "Residuals",
    }
    links = _as_dict(entry.get("links"))
    items = []
    for key, label in labels.items():
        href = links.get(key)
        if href:
            items.append(f'<a href="{escape(str(href), quote=True)}">{_h(label)}</a>')
    if not items:
        return '<span class="muted">No linked artifacts found.</span>'
    return " ".join(items)


def _context_badge(entry: dict[str, Any]) -> str:
    if not entry.get("context_enriched"):
        return ""
    return '<span class="context-badge">Context-enriched</span>'


def _priority_block(entry: dict[str, Any]) -> str:
    priority = _as_dict(entry.get("review_priority"))
    score = int(priority.get("score") or 0)
    level = str(priority.get("level") or review_priority_level(score))
    reasons = _as_list(priority.get("reasons"))
    reason_items = "\n".join(f"<li>{_h(reason)}</li>" for reason in reasons)
    return "\n".join([
        '<div class="priority">',
        "<p><strong>Review priority:</strong> "
        f'<span class="priority-level level-{escape(level, quote=True)}">{_h(level)}</span> '
        f'<span class="priority-score">{score}/10</span></p>',
        '<p class="priority-caveat">Review priority is a queue sorting heuristic; '
        'it orders entries for inspection and is not a model result.</p>',
        f"<ul>{reason_items}</ul>",
        f'<p class="priority-caveat">{_h(priority.get("caveat") or REVIEW_PRIORITY_CAVEAT)}</p>',
        "</div>",
    ])


def _render_funnel(index: dict[str, Any]) -> str:
    counts = _as_dict(index.get("pipeline_funnel"))
    stages = (
        ("alerts_seen", "Alerts seen"), ("objects_examined", "Objects examined"),
        ("cases_built", "Cases built"), ("cases_worth_a_look", "Cases worth a look"),
    )
    fields = []
    for key, label in stages:
        value = counts.get(key)
        display = f"{value:,}" if type(value) is int and value >= 0 else "—"
        fields.append(f"<div><dt>{label}</dt><dd>{display}</dd></div>")
    timestamp = index.get("last_successful_run")
    last_run = "Not yet recorded"
    if isinstance(timestamp, str):
        try:
            parsed = datetime.fromisoformat(timestamp.replace("Z", "+00:00"))
            if parsed.tzinfo is not None:
                utc = parsed.astimezone(timezone.utc)
                last_run = f'<time datetime="{_h(timestamp)}">{utc:%d %b %Y, %H:%M} UTC</time>'
        except ValueError:
            pass
    return "\n".join([
        '<section class="funnel" aria-labelledby="pipeline-funnel">',
        '<h2 id="pipeline-funnel">Pipeline Funnel</h2>',
        *(['<p>Sample case files</p>'] if index.get("sample_data") is True else []),
        "<dl>" + "".join(fields) + "</dl>",
        f"<p>Last successful run: {last_run}</p>",
        "</section>",
    ])


def render_index_html(index: dict[str, Any]) -> str:
    """Render a static HTML mini-feed for a case-file index."""
    entries = _as_list(index.get("entries"))
    count = int(index.get("case_count") or len(entries))
    cards: list[str] = []
    for entry in entries:
        entry = _as_dict(entry)
        filters = ", ".join(str(item) for item in _as_list(entry.get("filters_observed")))
        data_summary = (
            f"{_plain(entry.get('detection_count'))} detections, "
            f"{_plain(entry.get('non_detection_count'))} non-detections"
        )
        if filters:
            data_summary += f" in {filters}"
        if entry.get("time_span_days") is not None:
            data_summary += f"; span {_plain(entry.get('time_span_days'))} days"
        cards.append(
            '<article class="case-card">'
            f'<h2>{_h(entry.get("oid"))} {_context_badge(entry)}</h2>'
            f'<p class="headline">{_h(entry.get("headline"))}</p>'
            f'<p>{_h(entry.get("short_summary"))}</p>'
            f'<p class="muted">{_h(data_summary)}</p>'
            f'{_assessment_block(entry)}'
            f'{_priority_block(entry)}'
            '<div class="statuses">'
            f'{_status_list(entry)}'
            '</div>'
            '<p><strong>Top next check:</strong> '
            f'{_h(entry.get("top_recommended_next_check"))}</p>'
            f'<p class="links">{_artifact_link_list(entry)}</p>'
            "</article>"
        )

    if not cards:
        cards.append(
            '<article class="case-card empty">'
            "<h2>No case files available</h2>"
            "<p>No Argus case-file JSON files were found in this directory.</p>"
            "</article>"
        )

    style = """
:root { color-scheme: light; }
body {
  margin: 0;
  background: #f6f8fb;
  color: #1b2430;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  line-height: 1.55;
}
main { max-width: 1120px; margin: 0 auto; padding: 42px 20px 56px; }
header { border-bottom: 1px solid #d8dee8; padding-bottom: 24px; margin-bottom: 24px; }
.funnel { border: 1px solid #d8dee8; border-radius: 8px; padding: 16px; margin-bottom: 24px; background: white; }
.funnel dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 12px; margin: 12px 0; }
.funnel dt { color: #475569; }
.funnel dd { margin: 0; font-size: 1.4rem; font-weight: 700; }
.funnel p { margin: 0; }
h1 { margin: 0 0 10px; font-size: clamp(2rem, 5vw, 4rem); letter-spacing: 0; }
h2 { margin: 0 0 10px; font-size: 1.35rem; letter-spacing: 0; }
p { margin: 0 0 12px; }
a { color: #174ea6; text-underline-offset: 0.18em; }
.lede { max-width: 780px; color: #5e6a78; font-size: 1.12rem; }
.count { display: inline-block; margin-top: 8px; color: #24476f; font-weight: 700; }
.case-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 16px; }
.case-card {
  background: #ffffff;
  border: 1px solid #d8dee8;
  border-radius: 8px;
  padding: 18px;
}
.headline { font-weight: 700; }
.muted { color: #5e6a78; }
.priority {
  background: #f8fbff;
  border: 1px solid #d8dee8;
  border-radius: 8px;
  margin: 14px 0;
  padding: 12px;
}
.assessment {
  background: #fbfcff;
  border: 1px solid #d8dee8;
  border-radius: 8px;
  margin: 14px 0;
  padding: 12px;
}
.assessment ul { margin: 8px 0; padding-left: 20px; }
.assessment li { margin: 4px 0; }
.assessment-label { color: #24476f; font-weight: 700; margin-left: 4px; }
.assessment-score { color: #24476f; font-weight: 700; margin-left: 6px; }
.context-badge {
  border: 1px solid #4f8f63;
  border-radius: 999px;
  color: #386641;
  display: inline-block;
  font-size: 0.78rem;
  margin-left: 8px;
  padding: 2px 7px;
  vertical-align: middle;
}
.priority ul { margin: 8px 0; padding-left: 20px; }
.priority li { margin: 4px 0; }
.priority-level {
  display: inline-block;
  border-radius: 999px;
  color: #ffffff;
  font-size: 0.84rem;
  font-weight: 700;
  margin-left: 4px;
  padding: 3px 8px;
}
.level-high { background: #9f3a38; }
.level-medium { background: #9a6a00; }
.level-low { background: #386641; }
.priority-score { color: #24476f; font-weight: 700; margin-left: 6px; }
.priority-caveat { color: #5e6a78; font-size: 0.9rem; margin-bottom: 0; }
.statuses { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0; }
.status { background: #eef4ff; border-radius: 999px; color: #24476f; padding: 5px 9px; font-size: 0.9rem; }
.links { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 0; }
.links a { font-weight: 700; }
footer { color: #5e6a78; font-size: 0.9rem; margin-top: 28px; }
"""
    return "\n".join([
        "<!doctype html>",
        '<html lang="en">',
        "<head>",
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        "<title>Argus Case-File Index</title>",
        f"<style>{style}</style>",
        "</head>",
        "<body>",
        "<main>",
        "<header>",
        "<h1>Argus Case-File Index</h1>",
        '<p class="lede">A static review queue of generated case files. '
        "This mini-feed sorts existing evidence packages by a transparent "
        "review-priority heuristic and links to their artifacts. The "
        "<code>anomaly_assessment</code> field is shown as evidence triage, "
        "not an object-identity claim.</p>",
        f'<span class="count">{count} case file{"s" if count != 1 else ""} available.</span>',
        "</header>",
        _render_funnel(index),
        '<section class="case-grid">',
        "\n".join(cards),
        "</section>",
        "<footer>",
        "Built from existing case-file JSON. Review priority supports inspection "
        "only; it does not decide object identity or assert a final finding.",
        f" Generated {_h(index.get('generated_at'))}.",
        "</footer>",
        "</main>",
        "</body>",
        "</html>",
        "",
    ])


def write_index_html(index: dict[str, Any], output_path: Path | str) -> Path:
    """Write index HTML."""
    path = Path(output_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(render_index_html(index), encoding="utf-8")
    return path
