"""Generate a static Atom feed from a published case-file JSON."""

import argparse
import json
import re
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.parse import quote, urljoin
from xml.etree import ElementTree as ET

WORKSTATION_URL = "https://greg-oyan.github.io/argus/workstation/"


def build_atom_feed(casefile: dict) -> bytes:
    oid = casefile["oid"]
    version = None
    for key in ("generated_at", "source_date"):
        try:
            version = date.fromisoformat((casefile.get(key) or "")[:10]).isoformat()
            break
        except ValueError:
            continue
    if version is None:
        raise ValueError("A case version date is required to build an Atom feed.")
    updated = f"{version}T00:00:00Z"
    try:
        generated = datetime.fromisoformat(casefile.get("generated_at") or "")
        if generated.tzinfo is not None:
            updated = generated.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    except ValueError:
        pass
    canonical = urljoin(WORKSTATION_URL, f"#case/{quote(oid, safe='')}")
    dated = f"{canonical}?v={version}"
    title = f"Argus case file: {oid}"
    metadata = casefile.get("classification_metadata") or {}
    provenance = casefile.get("source_provenance") or {}
    survey = casefile.get("source_survey") or ""
    source = metadata.get("source") or provenance.get("broker")
    if not source:
        if survey.lower() == "ztf" or re.fullmatch(r"ZTF\d{2}[a-z]{7}", oid):
            source = "Zwicky Transient Facility (ZTF), via ALeRCE"
        else:
            source = survey or "Not recorded"

    feed = ET.Element("feed", xmlns="http://www.w3.org/2005/Atom")
    ET.SubElement(feed, "title").text = title
    ET.SubElement(feed, "id").text = canonical
    ET.SubElement(feed, "link", rel="alternate", href=canonical)
    ET.SubElement(feed, "updated").text = updated
    ET.SubElement(ET.SubElement(feed, "author"), "name").text = "Argus"
    entry = ET.SubElement(feed, "entry")
    ET.SubElement(entry, "title").text = f"{title} — {version}"
    ET.SubElement(entry, "id").text = dated
    ET.SubElement(entry, "link", rel="alternate", href=dated)
    ET.SubElement(entry, "updated").text = updated
    ET.SubElement(entry, "summary").text = f"External catalog or broker source: {source}. Evidence for human review."
    ET.indent(feed)
    return ET.tostring(feed, encoding="utf-8", xml_declaration=True) + b"\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("casefiles", type=Path, nargs="+")
    for path in parser.parse_args().casefiles:
        target = path.with_name("feed.xml")
        target.write_bytes(build_atom_feed(json.loads(path.read_text(encoding="utf-8"))))
        print(target)


if __name__ == "__main__":
    main()
