"""Build and publish a bounded batch of survey case files."""
from __future__ import annotations

import argparse
from dataclasses import replace
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import shutil
from tempfile import TemporaryDirectory

from alerce.exceptions import APIError
from requests import RequestException

from argus.casefile.build import build_casefile_from_survey
from argus.casefile.html import write_casefile_html
from argus.casefile.index import (
    build_casefile_index, compute_review_priority, write_index_html, write_index_json,
)
from argus.casefile.markdown import write_casefile_markdown
from argus.config import DATA_DIR
from argus.sources.alerce_adapter import AlerceLsstAdapter, AlerceZtfAdapter
from argus.sources.archive import ZtfHistoryArchiver
from argus.sources.schema import (
    SourceProvenance, SurveyAdapter, SurveyDetection, SurveyLightCurve, SurveyNonDetection,
    SurveyObject,
)

DEFAULT_OUTPUT = Path("docs/examples")


class BrokerUnavailable(Exception):
    """A transient failure from a broker request, not a local build failure."""


def _broker_call(request, *args):
    try:
        return request(*args)
    except (RequestException, ConnectionError, TimeoutError) as exc:
        raise BrokerUnavailable(str(exc)) from exc
    except APIError as exc:
        if exc.code == 429 or exc.code >= 500:
            raise BrokerUnavailable(str(exc)) from exc
        raise


def _read_json(path: Path) -> dict:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def _archive_hit(archive: ZtfHistoryArchiver, obj: SurveyObject) -> SurveyLightCurve | None:
    try:
        data = _read_json(archive.archive_dir / f"{obj.oid}.json")
        stored = data["obj"]
        if (
            obj.last_mjd is None or stored["last_mjd"] != obj.last_mjd
            or stored["n_detections"] != obj.n_detections
            or stored["oid"] != obj.oid or stored["survey"] != obj.survey
        ):
            return None
        return SurveyLightCurve(
            obj,
            [SurveyDetection(**point) for point in data["detections"]],
            [SurveyNonDetection(**point) for point in data["non_detections"]],
            data["forced_photometry"],
            SourceProvenance(**data["provenance"]) if data.get("provenance") else None,
        )
    except (KeyError, TypeError):
        return None


def _same_case(previous: dict, current: dict) -> bool:
    def comparable(case):
        context = case.get("cross_survey_context") or {}
        return {
            **case, "generated_at": None,
            "source_provenance": {**(case.get("source_provenance") or {}), "retrieved_at": None},
            "cross_survey_context": {
                **context, "sources": [{**source, "cached": None} for source in context.get("sources", [])],
            },
        }

    return comparable(previous) == comparable(current)


def _build_batch(
    stage: Path, broker: SurveyAdapter, date: str, days_back: int, min_detections: int,
    max_objects: int, archive: ZtfHistoryArchiver, cache_dir: Path, removed: set[Path],
) -> dict:
    objects = _broker_call(broker.query_recent_objects, days_back, min_detections, max_objects)
    examined: set[str] = set()
    built = worth_a_look = 0
    for obj in objects:
        if obj.oid in examined:
            continue
        examined.add(obj.oid)
        if obj.survey != broker.survey_name or re.fullmatch(r"[A-Za-z0-9_-]+", obj.oid) is None:
            raise ValueError("Broker returned an unexpected survey or invalid object ID")
        if obj.n_detections < min_detections:
            continue
        curve = _archive_hit(archive, obj) if obj.survey == "ztf" else None
        if curve is None:
            curve = _broker_call(broker.fetch_lightcurve, obj.oid)
            if curve.obj.oid != obj.oid or curve.obj.survey != obj.survey:
                raise ValueError("Broker returned a light curve for a different object")
            curve = replace(curve, obj=obj)
            if obj.survey == "ztf":
                archive.archive(curve, force=True)
        case = build_casefile_from_survey(
            curve, date, include_cross_survey_context=True, cache_dir=cache_dir,
        )
        if case.detection_count < min_detections:
            continue
        data = case.to_dict()
        folder = stage / obj.oid
        path = folder / f"{obj.oid}.casefile.json"
        for suffix in (".json", ".md", ".html"):
            artifact = stage / path.with_suffix(suffix).name
            if artifact.is_file():
                artifact.unlink()
                removed.add(artifact.relative_to(stage))
        previous = _read_json(path)
        if not _same_case(previous, data) or not all(
            path.with_suffix(suffix).is_file() for suffix in (".html", ".md")
        ):
            folder.mkdir(parents=True, exist_ok=True)
            for suffix in ("lightcurve", "residuals"):
                artifact = folder / f"{obj.oid}.{suffix}.png"
                if artifact.is_file():
                    artifact.unlink()
                    removed.add(artifact.relative_to(stage))
            path.write_text(json.dumps(data, indent=2, allow_nan=False), encoding="utf-8")
            write_casefile_html(case, json_path=path)
            write_casefile_markdown(case, json_path=path)
        built += 1
        worth_a_look += compute_review_priority(data)["level"] in ("medium", "high")
    return {
        "alerts_seen": None,
        "objects_examined": len(examined),
        "cases_built": built,
        "cases_worth_a_look": worth_a_look,
        "source_survey": broker.survey_name,
    }


def _publish(stage: Path, output_dir: Path, removed: set[Path]) -> None:
    index_paths = {stage / "index.json", stage / "index.html"}
    paths = sorted(path for path in stage.rglob("*") if path.is_file() and path not in index_paths)
    paths.extend((stage / "index.html", stage / "index.json"))
    for path in paths:
        if path == stage / "index.html":
            for relative_path in sorted(removed):
                (output_dir / relative_path).unlink(missing_ok=True)
        target = output_dir / path.relative_to(stage)
        if target.is_file() and path.read_bytes() == target.read_bytes():
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        path.replace(target)


def run_nightly_pipeline(
    *,
    output_dir: Path = DEFAULT_OUTPUT,
    archive_dir: Path = DATA_DIR / "archive" / "ztf",
    cache_dir: Path = DATA_DIR / "cache" / "catalog",
    survey: str = "ztf",
    days_back: int = 2,
    max_objects: int = 10,
    min_detections: int = 8,
    offline_only: bool = False,
    fallback_existing: bool = False,
    adapter: SurveyAdapter | None = None,
    now: datetime | None = None,
) -> dict:
    if survey not in ("ztf", "lsst") or min(days_back, max_objects, min_detections) <= 0:
        raise ValueError("Select ztf or lsst and provide positive limits")
    for private in (cache_dir, archive_dir):
        if (private.resolve().is_relative_to(output_dir.resolve())
                or output_dir.resolve().is_relative_to(private.resolve())):
            raise ValueError("The private archive and catalog cache must be outside the public output directory")
    current = (now or datetime.now(timezone.utc)).astimezone(timezone.utc)
    timestamp = current.isoformat(timespec="seconds")
    index_before = _read_json(output_dir / "index.json")
    output_dir.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix=".argus-nightly-", dir=output_dir.parent) as working:
        stage = Path(working) / "examples"
        stage.mkdir()
        if output_dir.exists():
            shutil.copytree(output_dir, stage, dirs_exist_ok=True)
        funnel = None
        removed: set[Path] = set()
        if not offline_only:
            try:
                broker = adapter or (AlerceZtfAdapter() if survey == "ztf" else AlerceLsstAdapter())
                funnel = _build_batch(
                    stage, broker, current.date().isoformat(), days_back, min_detections, max_objects,
                    ZtfHistoryArchiver(archive_dir), cache_dir, removed,
                )
            except BrokerUnavailable as exc:
                if not fallback_existing:
                    raise
                print(f"Broker unavailable; preserving existing cases: {exc}")
                removed.clear()
                shutil.rmtree(stage)
                stage.mkdir()
                if output_dir.exists():
                    shutil.copytree(output_dir, stage, dirs_exist_ok=True)
        prior_success = index_before.get("last_successful_run")
        index = build_casefile_index(
            stage, generated_at=index_before.get("generated_at") or timestamp,
            pipeline_funnel=funnel if funnel is not None else index_before.get("pipeline_funnel"),
        )
        index["casefile_dir"] = output_dir.as_posix()
        if funnel is None:
            index["last_successful_run"] = prior_success
            if index_before.get("sample_data") is True:
                index["sample_data"] = True
            if not index_before.get("generated_at"):
                index["generated_at"] = max(
                    (entry["generated_at"] for entry in index["entries"] if entry.get("generated_at")),
                    default=None,
                )
        else:
            index["last_successful_run"] = prior_success
            if not (isinstance(prior_success, str) and prior_success[:10] == timestamp[:10]
                    and index == index_before):
                index["generated_at"] = index["last_successful_run"] = timestamp
        write_index_json(index, stage / "index.json")
        write_index_html(index, stage / "index.html")
        _publish(stage, output_dir, removed)
    return index


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--survey", choices=("ztf", "lsst"), default="ztf")
    parser.add_argument("--days-back", type=int, default=2)
    parser.add_argument("--max-objects", type=int, default=10)
    parser.add_argument("--min-detections", type=int, default=8)
    parser.add_argument("--archive-dir", type=Path, default=DATA_DIR / "archive" / "ztf")
    parser.add_argument("--cache-dir", type=Path, default=DATA_DIR / "cache" / "catalog")
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--offline-only", action="store_true")
    parser.add_argument("--fallback-existing", action="store_true")
    index = run_nightly_pipeline(**vars(parser.parse_args()))
    print(json.dumps({"last_successful_run": index["last_successful_run"], **index["pipeline_funnel"]}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
