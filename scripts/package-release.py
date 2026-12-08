"""Package the production build and check manifest references in the final ZIP."""

import json
import re
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

prepare = sys.argv[1:2] == ["--prepare"]
arguments = sys.argv[2:] if prepare else sys.argv[1:]
if len(arguments) != 1 or not re.fullmatch(r"v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)", arguments[0]):
    sys.exit("Expected release tag vMAJOR.MINOR.PATCH, for example v0.0.2")
version = arguments[0][1:]
parts = [int(part) for part in version.split(".")]
if any(part > 65535 for part in parts) or not any(parts):
    sys.exit("Chrome version components must be between 0 and 65535, with at least one nonzero component")

if prepare:
    manifest_path = Path("manifest.json")
    manifest = json.loads(manifest_path.read_text())
    manifest["version"] = version
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
    print(f"Prepared manifest.json for release {version}")
    sys.exit(0)

dist = Path("dist")
if json.loads((dist / "manifest.json").read_text())["version"] != version:
    sys.exit(f"Build version does not match {arguments[0]}. Run --prepare with the tag before building.")

output = Path("release") / f"context-notes-{version}.zip"
output.parent.mkdir(exist_ok=True)
with ZipFile(output, "w", ZIP_DEFLATED) as archive:
    for path in sorted(dist.rglob("*")):
        relative = path.relative_to(dist)
        if path.is_file() and not any(part.startswith(".") for part in relative.parts):
            archive.write(path, relative)

with ZipFile(output) as archive:
    manifest = json.loads(archive.read("manifest.json"))
    if manifest["version"] != version or archive.testzip() is not None:
        sys.exit("Invalid build version or corrupt ZIP")
    required = [
        manifest["action"]["default_popup"],
        manifest["options_ui"]["page"],
        manifest["background"]["service_worker"],
        *manifest["icons"].values(),
        *manifest["action"]["default_icon"].values(),
    ]
    for script in manifest["content_scripts"]:
        required.extend(script["js"])
        required.extend(script.get("css", []))
    for group in manifest["web_accessible_resources"]:
        required.extend(group["resources"])
    missing = set(required).difference(archive.namelist())
    if missing:
        sys.exit(f"Files missing from ZIP: {sorted(missing)}")
print(output)
