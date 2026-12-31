"""Build a portable release only from tracked sources and the single-file app."""

import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import zipfile

root = Path(__file__).resolve().parents[1]
version = json.loads((root / "package.json").read_text())["version"]
name = f"PerovPilot-v{version}"
release = root / "release"
release.mkdir(exist_ok=True)
html = root / "dist/index.html"
if f"v{version}" not in html.read_text("utf-8"):
    raise SystemExit("Build the current version with npm run build first.")
single = release / (name + ".html")
shutil.copyfile(html, single)
bundle = release / (name + ".zip")
tracked = subprocess.check_output(["git", "ls-files", "-z"], cwd=root).decode().split("\0")
with zipfile.ZipFile(bundle, "w", compression=zipfile.ZIP_DEFLATED) as archive:
    for filename in sorted(f for f in tracked if f):
        if filename.startswith((".github/", "release/")):
            continue
        if Path(filename).name.startswith((".env", "POTCAR")) or (root / filename).is_symlink():
            raise SystemExit("Unexpected file: " + filename)
        data = (root / filename).read_bytes()
        if filename.endswith(".cmd"):
            data = data.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
        archive.writestr(name + "/" + filename, data)
    archive.write(html, name + "/dist/index.html")
checksums = [f"{hashlib.sha256(f.read_bytes()).hexdigest()}  {f.name}\n" for f in [single, bundle]]
(release / "SHA256SUMS.txt").write_text("".join(checksums), encoding="utf-8")
print("".join(checksums), end="")
