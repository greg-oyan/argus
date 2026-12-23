"""Survey-neutral input to the case-file builder."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Protocol


@dataclass
class SourceProvenance:
    broker: str
    survey: str
    query_url: str | None = None
    retrieved_at: str | None = None
    terms_note: str | None = None


@dataclass
class SurveyDetection:
    mjd: float
    band: str
    mag: float
    magerr: float | None = None
    quality_score: float | None = None
    raw_filter_id: int | str | None = None


@dataclass
class SurveyNonDetection:
    mjd: float
    band: str
    diffmaglim: float
    raw_filter_id: int | str | None = None


@dataclass
class SurveyObject:
    oid: str
    survey: str
    ra: float | None
    dec: float | None
    n_detections: int = 0
    first_mjd: float | None = None
    last_mjd: float | None = None
    classification_metadata: dict | None = None
    provenance: SourceProvenance | None = None

    def __post_init__(self):
        self.oid = str(self.oid)


@dataclass
class SurveyLightCurve:
    obj: SurveyObject
    detections: list[SurveyDetection]
    non_detections: list[SurveyNonDetection]
    forced_photometry: list[dict] = field(default_factory=list)
    provenance: SourceProvenance | None = None


class SurveyAdapter(Protocol):
    survey_name: str
    broker_name: str

    def query_recent_objects(
        self, days_back: int, min_detections: int, max_objects: int,
    ) -> list[SurveyObject]: ...

    def fetch_lightcurve(self, oid: str) -> SurveyLightCurve: ...
