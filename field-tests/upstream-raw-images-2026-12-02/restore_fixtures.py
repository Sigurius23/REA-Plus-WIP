"""Restore absent owned raw inputs from their unchanged UTF-8 byte receipts."""
import hashlib
import json
from pathlib import Path

OUT = Path(__file__).resolve().parent
receipt_path = OUT / "fixture-receipt.json"
receipt = json.loads(receipt_path.read_text())
scratch = Path(receipt["scratch_root"])
assert scratch.is_absolute() and scratch.name.startswith("rea-raw-images-oracles-")
assert not scratch.is_symlink()
assert str(scratch).startswith(("/private/tmp/", "/var/folders/", "/private/var/folders/"))
scratch.mkdir(exist_ok=True)
records = []
for row in receipt["files"]:
    selected = Path(row["path"])
    assert selected.parent == scratch and selected.name == row["name"]
    assert selected.suffix == ".bin" and not selected.is_symlink()
    content = bytes.fromhex(row["hex"])
    assert len(content) == row["bytes"]
    assert hashlib.sha256(content).hexdigest() == row["sha256"]
    restored = not selected.exists()
    if restored:
        with selected.open("xb") as file:
            file.write(content)
    assert selected.read_bytes() == content
    records.append({"path": str(selected), "bytes": row["bytes"],
                    "sha256": row["sha256"], "restored": restored})
result = {"target_executed": False, "producer_rerun": False,
          "receipt_sha256": hashlib.sha256(receipt_path.read_bytes()).hexdigest(),
          "records": records}
with (OUT / "fixture-restoration.json").open("x") as file:
    json.dump(result, file, indent=2)
    file.write("\n")
print(json.dumps({"fixtures": len(records), "bytes": sum(r["bytes"] for r in records),
                  "restored": sum(r["restored"] for r in records)}))
