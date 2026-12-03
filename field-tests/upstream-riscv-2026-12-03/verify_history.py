"""Authenticate the immediate prior qualification without rewriting its captures."""
from pathlib import Path
import hashlib
import json
import subprocess

OUT = Path(__file__).resolve().parent
ROOT = OUT.parents[1]
PRIOR = ROOT / "field-tests/upstream-raw-images-2026-12-02"
COMMIT = "7d6b43e0783a68fe77d3eb931732764b261f09b1"
sha = lambda data: hashlib.sha256(data).hexdigest()
manifest_path = PRIOR / "snapshot-manifest.json"
manifest = json.loads(manifest_path.read_text())
allowed = set(subprocess.check_output(["git", "diff", "--name-only"], cwd=ROOT, text=True).splitlines())
unchanged = []
historical = []
for row in manifest["files"]:
    path = ROOT / row["path"]
    data = path.read_bytes() if path.exists() else b""
    if len(data) == row["bytes"] and sha(data) == row["sha256"]:
        unchanged.append(row["path"])
        continue
    assert row["path"] in allowed, row["path"]
    original = subprocess.check_output(["git", "show", COMMIT + ":" + row["path"]], cwd=ROOT)
    assert len(original) == row["bytes"] and sha(original) == row["sha256"], row["path"]
    historical.append(row["path"])
runtime_manifest = json.loads((PRIOR / "runtime-manifest.json").read_text())
runtime = Path(runtime_manifest["runtime_root"])
for row in runtime_manifest["files"]:
    data = (runtime / row["path"]).read_bytes()
    assert len(data) == row["bytes"] and sha(data) == row["sha256"], row["path"]
current = Path(json.loads((OUT / "runtime-manifest.json").read_text())["runtime_root"])
bridge = []
for path in sorted((runtime / "bridge/ghidra").glob("*.java")):
    assert path.read_bytes() == (current / "bridge/ghidra" / path.name).read_bytes()
    bridge.append(path.name)
receipt = {"status": "passed", "prior_commit": COMMIT,
           "prior_manifest_sha256": sha(manifest_path.read_bytes()),
           "unchanged_capture_files": len(unchanged),
           "changed_living_files_authenticated_at_prior_commit": historical,
           "prior_runtime_files_unchanged": len(runtime_manifest["files"]),
           "native_bridge_files_unchanged": bridge,
           "scope": "Immediate prior raw CPU qualification and native bridge; earlier study snapshots were not rerun"}
(OUT / "history-verification.json").write_text(json.dumps(receipt, indent=2) + "\n")
print(json.dumps(receipt))
