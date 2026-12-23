"""Local, per-object archive for the ZTF history used by Argus case files."""
from dataclasses import asdict
import json
from pathlib import Path
import re
from tempfile import NamedTemporaryFile

from argus.sources.alerce_adapter import ZTF_TERMS_NOTE
from argus.sources.schema import SurveyLightCurve


def _write_json(path: Path, data: dict) -> None:
    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as temporary:
        try:
            json.dump(data, temporary, indent=2, allow_nan=False)
            temporary.close()
            Path(temporary.name).replace(path)
        finally:
            Path(temporary.name).unlink(missing_ok=True)


class ZtfHistoryArchiver:
    def __init__(self, archive_dir: Path = Path("data/archive/ztf")):
        self.archive_dir = archive_dir

    def archive(self, lightcurve: SurveyLightCurve, *, force: bool = False) -> Path:
        if lightcurve.obj.survey != "ztf":
            raise ValueError("The ZTF archive accepts only ZTF light curves")
        oid = lightcurve.obj.oid
        if re.fullmatch(r"ZTF[A-Za-z0-9]+", oid) is None:
            raise ValueError("Invalid ZTF object ID")
        self.archive_dir.mkdir(parents=True, exist_ok=True)
        path = self.archive_dir / f"{oid}.json"
        manifest_path = self.archive_dir / "manifest.json"
        manifest = (
            json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else
            {"survey": "ztf", "terms_note": ZTF_TERMS_NOTE, "objects": {}}
        )
        if force or not path.exists():
            _write_json(path, asdict(lightcurve))
            provenance = lightcurve.provenance or lightcurve.obj.provenance
            manifest["objects"][oid] = {
                "file": path.name,
                "provenance": asdict(provenance) if provenance is not None else None,
            }
            _write_json(manifest_path, manifest)
        elif oid not in manifest["objects"]:
            stored = json.loads(path.read_text(encoding="utf-8"))
            manifest["objects"][oid] = {
                "file": path.name,
                "provenance": stored.get("provenance") or stored["obj"].get("provenance"),
            }
            _write_json(manifest_path, manifest)
        return path
