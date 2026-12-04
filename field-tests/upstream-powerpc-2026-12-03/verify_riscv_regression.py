"""Compare complete RISC-V Evidence after common ELF pinning composition changes."""
from pathlib import Path
import json

OUT = Path(__file__).resolve().parent
PRIOR = OUT.parent / "upstream-riscv-2026-12-03"
read = lambda path: json.loads(path.read_text())
plan = read(OUT / "mcp-riscv-regression.plan.json")
output = Path(plan["output_dir"])
summary = read(output / "summary.json")
assert summary["status"] == "failed" and summary["calls"] == 16 and summary["errors"] == 1
# The copied final close accidentally retained the prior study's snapshot path.
# Its existing-file refusal protected that capture; only the affected lifecycle
# is repeated with a fresh plan, keeping all eight successful comparisons.
rejected = read(output / "rv64-double-rvc-close.reply.json")
assert rejected["isError"] is True
error = json.loads(rejected["content"][0]["text"])["error"]
assert error["code"] == "invalid_request" and error["details"]["reason"] == "exists"
assert error["details"]["path"] == str(PRIOR / "mcp-riscv/rv64-rvc.snapshot.json")
prior_manifest = read(PRIOR / "snapshot-manifest.json")
prior_path = "field-tests/upstream-riscv-2026-12-03/mcp-riscv/rv64-rvc.snapshot.json"
prior_record = next(row for row in prior_manifest["files"] if row["path"] == prior_path)
import hashlib
assert hashlib.sha256(Path(error["details"]["path"]).read_bytes()).hexdigest() == prior_record["sha256"]
records = []
for step in plan["steps"]:
    if step["name"] not in ("read_function_instructions", "procedure_pseudo_code"):
        continue
    name = step["label"] + ".evidence.json"
    before = read(PRIOR / "mcp-riscv" / name)
    after = read(output / name)
    assert before == after, step["label"]
    records.append({"label": step["label"], "evidence_id": after["evidence_id"],
                    "complete_evidence_equal": True})
assert len(records) == 8
lineage = summary["verifier_run"]["process_lineage"]
assert lineage["status"] == "verified" and lineage["descendants"] == []
repeat = OUT / "mcp-riscv-close-qualified"
qualified = read(repeat / "summary.json")
assert qualified["status"] == "completed" and qualified["calls"] == 3 and qualified["errors"] == 0
name = "rv64-double-rvc-return42-instructions.evidence.json"
assert read(repeat / name) == read(PRIOR / "mcp-riscv" / name)
lineage = qualified["verifier_run"]["process_lineage"]
assert lineage["status"] == "verified" and lineage["descendants"] == []
receipt = {"status": "passed", "public_calls": 19, "profiles": 4,
           "whole_historical_evidence_matches": 8, "records": records,
           "earlier_existing_snapshot_refusal_retained": True,
           "prior_snapshot_unchanged": True, "qualified_final_close": True,
           "target_executed": False,
           "verifier_runs": [summary["verifier_run"], qualified["verifier_run"]]}
(OUT / "riscv-regression-verification.json").write_text(json.dumps(receipt, indent=2) + "\n")
print(json.dumps(receipt))
