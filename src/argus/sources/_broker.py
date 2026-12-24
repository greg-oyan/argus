"""Shared request pacing and broker value normalization."""
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
import math
import time
from urllib.error import HTTPError


class RequestPacer:
    def __init__(self, min_interval_seconds: float):
        self.min_interval_seconds = max(0.0, min_interval_seconds)
        self._last_request: float | None = None

    def call(self, request, *args, **kwargs):
        for attempt in range(3):
            if self._last_request is not None:
                delay = self.min_interval_seconds - (time.monotonic() - self._last_request)
                if delay > 0:
                    time.sleep(delay)
            self._last_request = time.monotonic()
            try:
                return request(*args, **kwargs)
            except Exception as exc:
                response = exc if isinstance(exc, HTTPError) else getattr(exc, "response", None)
                status = getattr(response, "status_code", getattr(exc, "code", None))
                if status != 429 or attempt == 2:
                    raise
                headers = getattr(response, "headers", None) or {}
                time.sleep(_retry_delay(headers.get("Retry-After"), 2 ** attempt))


def _retry_delay(header: str | None, fallback: float) -> float:
    if header:
        try:
            delay = float(header)
            if math.isfinite(delay):
                return max(0.0, delay)
        except ValueError:
            try:
                retry_at = parsedate_to_datetime(header)
                if retry_at.tzinfo is None:
                    retry_at = retry_at.replace(tzinfo=timezone.utc)
                return max(0.0, (retry_at - datetime.now(timezone.utc)).total_seconds())
            except (ValueError, TypeError, OverflowError):
                pass
    return fallback


def value(row, *keys):
    return next((row[key] for key in keys if row.get(key) is not None), None)


def number(raw) -> float | None:
    try:
        result = float(raw)
    except (TypeError, ValueError, OverflowError):
        return None
    return result if math.isfinite(result) else None


def psf_flux_magnitudes(flux_njy, error_njy) -> tuple[float | None, float | None]:
    flux = number(flux_njy)
    error = number(error_njy)
    if flux is None or flux <= 0:
        return None, None
    magerr = 2.5 / math.log(10) * (error / flux) if error is not None and error > 0 else None
    return 31.4 - 2.5 * math.log10(flux), number(magerr)


def stringify_ids(rows: list[dict], *keys: str) -> list[dict]:
    return [
        {**row, **{key: str(row[key]) for key in keys if row.get(key) is not None}}
        for row in rows
    ]
