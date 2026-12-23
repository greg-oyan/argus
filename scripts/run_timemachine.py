"""Run the frozen BTS comparison and publish local static report artifacts."""
from __future__ import annotations

import argparse
from dataclasses import asdict
from datetime import datetime, timezone
from html import escape
from importlib.metadata import version
import json
from pathlib import Path
import re
from urllib.parse import urlsplit

import requests

from argus.sources._broker import RequestPacer, number
from argus.sources.schema import SurveyDetection, SurveyLightCurve, SurveyNonDetection, SurveyObject
from argus.timemachine.harness import evaluate_object_timemachine, summarize_results
from argus.timemachine.manifest import DEFAULT_MANIFEST_PATH, FrozenManifest, load_manifest


def _parse_lightcurve(oid: str, payload: dict) -> SurveyLightCurve:
    if not isinstance(payload, dict) or any(
        not isinstance(payload.get(key), list) or any(not isinstance(row, dict) for row in payload[key])
        for key in ("detections", "non_detections")
    ):
        raise ValueError("Expected ALeRCE detection and non-detection lists")
    bands = {"1": "g", "2": "r", "3": "i"}
    detections = []
    for row in payload["detections"]:
        band = bands.get(str(row.get("fid")))
        mjd, mag = number(row.get("mjd")), number(row.get("magpsf"))
        if band is not None and mjd is not None and mag is not None:
            detections.append(SurveyDetection(
                mjd, band, mag, number(row.get("sigmapsf")), number(row.get("rb")), row["fid"],
            ))
    non_detections = []
    for row in payload["non_detections"]:
        band = bands.get(str(row.get("fid")))
        mjd, limit = number(row.get("mjd")), number(row.get("diffmaglim"))
        if band is not None and mjd is not None and limit is not None:
            non_detections.append(SurveyNonDetection(mjd, band, limit, row["fid"]))
    return SurveyLightCurve(SurveyObject(oid, "ztf", None, None), detections, non_detections)


def _write_json(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2, allow_nan=False) + "\n", encoding="utf-8")


def fetch_lightcurve(oid: str, cache_dir: Path, session: requests.Session, pacer: RequestPacer) -> SurveyLightCurve:
    if not re.fullmatch(r"ZTF[0-9]{2}[a-z]{7}", oid):
        raise ValueError(f"Unexpected ZTF object ID: {oid}")
    path = cache_dir / f"{oid}.json"
    try:
        return _parse_lightcurve(oid, json.loads(path.read_text(encoding="utf-8")))
    except (FileNotFoundError, ValueError):
        pass

    url = f"https://api.alerce.online/ztf/v1/objects/{oid}/lightcurve"

    def request():
        response = session.get(url, timeout=10)
        response.raise_for_status()
        return response.json()

    payload = pacer.call(request)
    curve = _parse_lightcurve(oid, payload)
    _write_json(path, payload)
    return curve


def _percent(value: float | None) -> str:
    return "Unavailable" if value is None else f"{value:.1%}"


def _link(url: str | None, label: str) -> str:
    if url and urlsplit(url).scheme == "https":
        return f'<a href="{escape(url, quote=True)}">{escape(label)}</a>'
    return escape(label)


def render_report(manifest: FrozenManifest, results: dict) -> str:
    config = manifest.scoring_config
    summary = results["summary"]
    names = {
        "argus_high": f"Argus high (≥{config.high_score_min})",
        "argus_medium_plus": f"Argus medium or high (≥{config.medium_score_min})",
        "baseline": "Simple amplitude baseline",
    }
    comparison = []
    for method, label in names.items():
        scores = summary["methods"][method]
        days = scores["median_days_before_cutoff"]
        lead = "Unavailable" if days is None else f"{days:.2f}"
        comparison.append(
            f'<tr><th scope="row">{label}</th><td>{_percent(scores["recall"])}</td>'
            f'<td>{_percent(scores["false_positive_rate"])}</td><td>{_percent(scores["precision"])}</td>'
            f'<td>{lead}</td></tr>'
        )
    coverage = [
        f'<tr><th scope="row">{name}</th><td>{counts["frozen"]}</td><td>{counts["fetched"]}</td>'
        f'<td>{counts["covered"]}</td><td>{_percent(counts["coverage"])}</td></tr>'
        for name, counts in {**summary["groups"], "total": summary["counts"]}.items()
    ]
    cohort = [
        f'<tr><th scope="row">{_link(obj.object_url, obj.oid)}</th><td>{escape(obj.iau_name)}</td>'
        f'<td>{escape(obj.group)}</td><td>{escape(obj.catalog_type)}</td><td>{obj.cutoff_mjd}</td>'
        f'<td>{_link(obj.source_url, "BTS CSV for " + obj.oid)}</td></tr>'
        for obj in manifest.objects
    ]
    source = manifest.objects[0] if manifest.objects else None
    citation = _link(source.source_url, source.source_catalog) if source else "No sources recorded"
    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Argus time machine: BTS peak-time replay</title>
  <style>
    body {{ margin: 0; background: #f7f9fc; color: #17243b; font: 1rem/1.55 system-ui, sans-serif; }}
    main {{ max-width: 66rem; margin: auto; padding: clamp(1rem,5vw,3rem); }}
    h1, h2 {{ line-height: 1.2; }} a {{ color: #124dad; }}
    :focus-visible {{ outline: 3px solid #124dad; outline-offset: 3px; }}
    .table {{ overflow-x: auto; background: white; border: 1px solid #9caac0; }}
    table {{ border-collapse: collapse; width: 100%; }}
    th, td {{ padding: .55rem .8rem; text-align: left; border-bottom: 1px solid #c6d0de; }}
    thead {{ background: #e5edf8; }} caption {{ text-align: left; padding: .65rem .8rem; }}
    details {{ margin: 2rem 0; }} summary {{ cursor: pointer; }}
    @media (max-width: 600px) {{
      h1 {{ font-size: 1.75rem; }} h2 {{ font-size: 1.375rem; }}
      .summary-table table {{ font-size: .8125rem; }}
      .summary-table th, .summary-table td {{ padding: .4rem .25rem; }}
      .summary-table caption {{ padding: .5rem .625rem; }}
    }}
  </style>
</head>
<body>
<main>
  <nav aria-label="Argus"><a href="../">About Argus</a> · <a href="results.json">Download results JSON</a></nav>
  <h1>Argus time machine</h1>
  <p>A retrospective comparison using only observations dated at or before each object's
  recorded BTS peak. These are review flags, not statements about physical identity.</p>
  <p>Frozen at <time>{escape(manifest.frozen_at_utc)}</time>. Evaluated at
  <time>{escape(results["evaluated_at_utc"])}</time>. Catalog source: {citation}.</p>
  <h2>Cohort coverage</h2>
  <div class="table summary-table" tabindex="0" role="region" aria-label="Cohort coverage table">
  <table>
    <caption>Coverage requires a fetched light curve and at least {config.argus_min_detections} usable detections by the cutoff.</caption>
    <thead><tr><th scope="col">Cohort</th><th scope="col">Frozen</th><th scope="col">Fetched</th>
      <th scope="col">Covered</th><th scope="col">Coverage</th></tr></thead>
    <tbody>{"".join(coverage)}</tbody>
  </table></div>
  <h2>Comparison</h2>
  <div class="table summary-table" tabindex="0" role="region" aria-label="Replay comparison table">
  <table>
    <caption>Flags count at any replay checkpoint for covered objects. Recall is for unusual objects;
    false-positive rate is for ordinary controls. Lead time is median days before peak for flagged unusual objects.</caption>
    <thead><tr><th scope="col">Method</th><th scope="col">Recall</th>
      <th scope="col">False-positive rate</th><th scope="col">Precision</th>
      <th scope="col">Lead time (days)</th></tr></thead>
    <tbody>{"".join(comparison)}</tbody>
  </table></div>
  <h2>Method and limitations</h2>
  <ul>
    <li>The frozen cohort uses seven BTS-reported unusual types and BTS-reported SN Ia controls.
    This case-control sample is not the full alert stream; its precision does not estimate live precision.</li>
    <li>Peak time is JD − 2,458,000 in the BTS export, converted to MJD by adding 57,999.5.
    Dated TNS classification reports were not accessible in the probes. Peak can fall before or after
    identification, so days before peak are <strong>not</strong> days before identification.</li>
    <li>Replays use at most {config.max_checkpoints} chronological checkpoints, including the first detection
    (when present) and cutoff. Sampling may miss a flag or detect it later than a full replay.</li>
    <li>The baseline requires {config.baseline_min_detections} usable detections and a
    within-band range ≥{config.baseline_amplitude_mag_min:g} mag or a brightest-to-median excursion
    ≥{config.baseline_max_excursion_mag_min:g} mag. It does not use upper limits or catalog labels.</li>
    <li>The ALeRCE archive is queried today and filtered by observation time. It does not establish
    when each measurement was first accessible or whether archived values were later revised.
    Current object classifications, positions, and forced photometry are excluded from replay.</li>
    <li>Missing light curves and objects with too few detections are excluded from the comparison,
    not counted as negatives. Unavailable ratios have a zero denominator.</li>
  </ul>
  <details><summary>Frozen cohort and per-object sources ({len(cohort)} objects)</summary>
    <div class="table" tabindex="0" role="region" aria-label="Frozen cohort table">
    <table><caption>BTS-reported metadata and observation cutoffs</caption>
    <thead><tr><th scope="col">ALeRCE object</th><th scope="col">IAU name</th><th scope="col">Cohort</th>
      <th scope="col">BTS type</th><th scope="col">Cutoff MJD</th><th scope="col">Source</th></tr></thead>
    <tbody>{"".join(cohort)}</tbody>
    </table></div>
  </details>
</main>
</body>
</html>
"""


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST_PATH)
    parser.add_argument("--cache-dir", type=Path, default=Path("data/timemachine_cache"))
    parser.add_argument("--results", type=Path, default=Path("benchmarks/time_machine/results.json"))
    parser.add_argument("--report-dir", type=Path, default=Path("docs/timemachine"))
    args = parser.parse_args(argv)

    manifest = load_manifest(args.manifest)
    manifest.scoring_config.validate_scorer()
    pacer = RequestPacer(min_interval_seconds=1)
    object_results = []
    with requests.Session() as session:
        session.headers["User-Agent"] = "Argus time-machine (github.com/greg-oyan/argus)"
        for obj in manifest.objects:
            try:
                lightcurve = fetch_lightcurve(obj.oid, args.cache_dir, session, pacer)
            except requests.HTTPError as exc:
                error = f"ALeRCE HTTP {exc.response.status_code}"
            except (requests.Timeout, ValueError) as exc:
                error = type(exc).__name__
            else:
                object_results.append(evaluate_object_timemachine(obj, lightcurve, manifest.scoring_config))
                continue
            object_results.append({"oid": obj.oid, "fetched": False, "error": error})
            print(f"{obj.oid}: {error}")

    results = {
        "evaluated_at_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "dependencies": {name: version(name) for name in ("light-curve", "numpy", "pandas", "scipy")},
        "manifest": asdict(manifest),
        "summary": summarize_results(manifest, object_results),
        "objects": object_results,
    }
    _write_json(args.results, results)
    _write_json(args.report_dir / "results.json", results)
    (args.report_dir / "index.html").write_text(render_report(manifest, results), encoding="utf-8")
    counts = results["summary"]["counts"]
    print(f"Fetched {counts['fetched']}/{counts['frozen']}; covered {counts['covered']}/{counts['frozen']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
