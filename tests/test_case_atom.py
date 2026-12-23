import json
from pathlib import Path
from xml.etree import ElementTree as ET

import pytest

from scripts.export_case_atom import build_atom_feed

ATOM = {"atom": "http://www.w3.org/2005/Atom"}


def test_feed_version_and_external_source_are_xml_safe():
    xml = build_atom_feed({
        "oid": "OID & 1",
        "generated_at": "2026-05-20T09:00:00+02:00",
        "classification_metadata": {"source": "A & B"},
    })
    feed = ET.fromstring(xml)
    assert feed.findtext("atom:author/atom:name", namespaces=ATOM) == "Argus"
    assert feed.findtext("atom:updated", namespaces=ATOM) == "2026-05-20T07:00:00Z"
    entries = feed.findall("atom:entry", ATOM)
    assert len(entries) == 1
    assert entries[0].find("atom:link", ATOM).attrib["href"].endswith("#case/OID%20%26%201?v=2026-05-20")
    assert "A & B" in entries[0].findtext("atom:summary", namespaces=ATOM)


def test_feed_rejects_undated_case():
    with pytest.raises(ValueError, match="version date"):
        build_atom_feed({"oid": "OID"})


def test_published_example_feeds_match_their_casefiles():
    root = Path(__file__).resolve().parents[1]
    for parent in ("examples", "docs/examples"):
        folder = root / parent / "ZTF18abujsbq"
        casefile = json.loads((folder / "ZTF18abujsbq.casefile.json").read_text())
        assert (folder / "feed.xml").read_bytes() == build_atom_feed(casefile)
