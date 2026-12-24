"""Create a new frozen BTS peak-time replay manifest without running Argus."""
from __future__ import annotations

import argparse
from collections import Counter
import csv
from datetime import datetime, timezone
import hashlib
import io
import math
from pathlib import Path
import re
from urllib.request import Request, urlopen

from argus.timemachine.manifest import (
    DEFAULT_MANIFEST_PATH, MANIFEST_VERSION, FrozenManifest, FrozenObject,
    FrozenScoringConfig, save_manifest,
)


BTS_URL = "https://sites.astro.caltech.edu/ztf/bts/explorer.php?format=csv&f=s"
SOURCE_CATALOG = "ZTF Bright Transient Survey (BTS) Explorer (Perley et al. 2020)"
CUTOFF_BASIS = (
    "ZTF BTS peak time (peakt -> MJD); proxy for identification time because "
    "dated TNS classification reports were not accessible (HTTP 403)"
)
BTS_PEAK_MJD_OFFSET = 57999.5
UNUSUAL_TYPES = ("SLSN-I", "SLSN-II", "TDE", "SN Ia-pec", "SN Ibn", "SN Ic-BL", "LRN")
ZTF_ID = re.compile(r"ZTF[0-9]{2}[a-z]{7}")
IAU_ID = re.compile(r"(?:SN|AT|TDE)?[0-9]{4}[A-Za-z]+")


def select_cohort(csv_text: str) -> tuple[FrozenObject, ...]:
    reader = csv.DictReader(line for line in io.StringIO(csv_text) if line.strip())
    if not {"ZTFID", "IAUID", "type", "peakt"}.issubset(reader.fieldnames or ()):
        raise ValueError("BTS CSV is missing required cohort fields")

    buckets: dict[str, list[FrozenObject]] = {kind: [] for kind in (*UNUSUAL_TYPES, "SN Ia")}
    seen = set()
    for row in reader:
        oid, name, kind = (row[key].strip() for key in ("ZTFID", "IAUID", "type"))
        if kind not in buckets or not ZTF_ID.fullmatch(oid) or not IAU_ID.fullmatch(name):
            continue
        try:
            peak = float(row["peakt"])
        except ValueError:
            continue
        if not math.isfinite(peak):
            continue
        if oid in seen:
            raise ValueError(f"Duplicate eligible BTS object: {oid}")
        seen.add(oid)
        buckets[kind].append(FrozenObject(
            oid=oid, iau_name=name, group="ordinary" if kind == "SN Ia" else "unusual",
            catalog_type=kind, cutoff_mjd=round(peak + BTS_PEAK_MJD_OFFSET, 8),
            cutoff_basis=CUTOFF_BASIS, source_catalog=SOURCE_CATALOG, source_url=BTS_URL,
            object_url=f"https://api.alerce.online/ztf/v1/objects/{oid}/lightcurve",
        ))

    for bucket in buckets.values():
        bucket.sort(key=lambda obj: hashlib.sha256(obj.oid.encode()).digest())
    if not all(buckets[kind] for kind in UNUSUAL_TYPES):
        raise ValueError("BTS CSV does not cover every frozen unusual stratum")
    unusual = []
    for rank in range(max(len(buckets[kind]) for kind in UNUSUAL_TYPES)):
        unusual.extend(buckets[kind][rank] for kind in UNUSUAL_TYPES if rank < len(buckets[kind]))
        if len(unusual) >= 60:
            break
    ordinary = buckets["SN Ia"][:520]
    if len(unusual) < 60 or len(ordinary) < 520:
        raise ValueError("BTS CSV lacks the required 60 unusual and 520 ordinary objects")
    return (*unusual[:60], *ordinary)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=DEFAULT_MANIFEST_PATH)
    args = parser.parse_args(argv)
    if args.output.exists():
        parser.error(f"Frozen manifest already exists: {args.output}")
    request = Request(BTS_URL, headers={"User-Agent": "Argus time-machine (github.com/greg-oyan/argus)"})
    with urlopen(request, timeout=10) as response:
        objects = select_cohort(response.read().decode("utf-8-sig"))
    manifest = FrozenManifest(
        MANIFEST_VERSION, datetime.now(timezone.utc).isoformat(timespec="seconds"),
        FrozenScoringConfig(), objects,
    )
    save_manifest(manifest, args.output)
    counts = Counter(obj.group for obj in objects)
    print(f"{args.output}: {counts['unusual']} unusual, {counts['ordinary']} ordinary")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
