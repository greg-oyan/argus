"""Frozen benchmark inputs and scoring recipe."""
from __future__ import annotations

from dataclasses import asdict, dataclass, field
from datetime import datetime
import hashlib
import json
import math
from pathlib import Path
from typing import Literal


MANIFEST_VERSION = 1
DEFAULT_MANIFEST_PATH = Path("benchmarks/time_machine/frozen_manifest.json")


def scorer_source_sha256() -> str:
    modules = (
        "casefile/assessment.py", "casefile/build.py", "casefile/summarize.py", "config.py",
        "compare/simple_templates.py", "compare/variability.py", "features/light_curve_features.py",
    )
    root = Path(__file__).resolve().parents[1]
    digest = hashlib.sha256()
    for module in modules:
        digest.update(module.encode() + b"\0")
        digest.update((root / module).read_bytes().replace(b"\r\n", b"\n") + b"\0")
    return digest.hexdigest()


@dataclass(frozen=True)
class FrozenObject:
    oid: str
    iau_name: str
    group: Literal["unusual", "ordinary"]
    catalog_type: str
    cutoff_mjd: float
    cutoff_basis: str
    source_catalog: str
    source_url: str
    object_url: str | None = None

    def __post_init__(self):
        if self.group not in ("unusual", "ordinary"):
            raise ValueError(f"Invalid benchmark group: {self.group!r}")
        if not math.isfinite(self.cutoff_mjd):
            raise ValueError("cutoff_mjd must be finite")
        if not all((self.oid, self.iau_name, self.catalog_type, self.cutoff_basis,
                    self.source_catalog, self.source_url)):
            raise ValueError("Frozen objects require identifiers, cutoff basis, and catalog citation")


@dataclass(frozen=True)
class FrozenScoringConfig:
    argus_source_sha256: str = field(default_factory=scorer_source_sha256)
    argus_min_detections: int = 3
    argus_ztf_min_real_bogus: float = 0.55
    argus_gaussian_min_points: int = 5
    argus_variability_min_points: int = 5
    argus_feature_min_points: int = 5
    argus_material_scatter_to_error_ratio: float = 3.0
    argus_material_range_to_error_ratio: float = 6.0
    argus_repeated_extrema_threshold: int = 3
    argus_detection_count_one_point_min: int = 8
    argus_detection_count_two_points_min: int = 20
    argus_span_days_one_point_min: int = 30
    argus_span_days_two_points_min: int = 365
    argus_band_count_one_point_min: int = 2
    argus_range_mag_one_point_min: float = 0.4
    argus_range_mag_two_points_min: float = 1.0
    argus_gr_median_difference_mag_one_point_min: float = 0.5
    argus_brightest_to_median_mag_one_point_min: float = 0.5
    argus_features_computed_points: int = 1
    argus_twice_feature_amplitude_mag_one_point_min: float = 1.0
    argus_feature_std_mag_one_point_min: float = 0.20
    argus_reduced_chi2_one_point_min: float = 2.0
    argus_reduced_chi2_two_points_min: float = 10.0
    argus_largest_abs_residual_mag_one_point_min: float = 0.5
    argus_repeated_or_irregular_points: int = 2
    argus_materially_larger_than_errors_points: int = 1
    argus_full_confidence_checks: int = 3
    argus_full_confidence_score_cap: int = 10
    argus_partial_confidence_checks: int = 2
    argus_partial_confidence_score_cap: int = 5
    argus_partial_confidence_penalty: int = 1
    argus_limited_confidence_score_cap: int = 2
    high_score_min: int = 6
    medium_score_min: int = 3
    baseline_name: str = "simple_amplitude_threshold"
    baseline_min_detections: int = 5
    baseline_amplitude_mag_min: float = 1.0
    baseline_max_excursion_mag_min: float = 0.5
    max_checkpoints: int = 20

    def validate_scorer(self) -> None:
        recipe = {key: value for key, value in asdict(self).items() if key.startswith("argus_")}
        current = {key: value for key, value in asdict(FrozenScoringConfig()).items()
                   if key.startswith("argus_")}
        if recipe != current:
            raise ValueError("The frozen Argus recipe does not match this checkout's scorer")

    def __post_init__(self):
        if self.max_checkpoints < 2 or self.baseline_min_detections < 1:
            raise ValueError("Replay needs at least two checkpoints and one baseline detection")
        if not 1 <= self.medium_score_min <= self.high_score_min <= 10:
            raise ValueError("Flag thresholds must be ordered and between 1 and 10")
        if self.baseline_name != "simple_amplitude_threshold":
            raise ValueError(f"Unsupported baseline: {self.baseline_name!r}")


@dataclass(frozen=True)
class FrozenManifest:
    manifest_version: int
    frozen_at_utc: str
    scoring_config: FrozenScoringConfig
    objects: tuple[FrozenObject, ...]

    def __post_init__(self):
        if self.manifest_version != MANIFEST_VERSION:
            raise ValueError(f"Unsupported manifest version: {self.manifest_version}")
        stamp = datetime.fromisoformat(self.frozen_at_utc.replace("Z", "+00:00"))
        if stamp.utcoffset() is None or stamp.utcoffset().total_seconds() != 0:
            raise ValueError("frozen_at_utc must be a UTC timestamp")
        if len({obj.oid for obj in self.objects}) != len(self.objects):
            raise ValueError("A frozen manifest cannot contain duplicate object IDs")


def load_manifest(path: Path = DEFAULT_MANIFEST_PATH) -> FrozenManifest:
    payload = json.loads(path.read_text(encoding="utf-8"))
    recipe = payload["scoring_config"]
    if set(recipe) != set(FrozenScoringConfig.__dataclass_fields__):
        raise ValueError("Frozen scoring config must explicitly record every setting")
    return FrozenManifest(
        manifest_version=payload["manifest_version"],
        frozen_at_utc=payload["frozen_at_utc"],
        scoring_config=FrozenScoringConfig(**recipe),
        objects=tuple(FrozenObject(**obj) for obj in payload["objects"]),
    )


def save_manifest(manifest: FrozenManifest, path: Path = DEFAULT_MANIFEST_PATH) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("x", encoding="utf-8") as output:
        output.write(json.dumps(asdict(manifest), indent=2, allow_nan=False) + "\n")
