"""Join qualified outcomes while preserving failed attempts and scope limits."""
from pathlib import Path
import hashlib
import json
import re

OUT = Path(__file__).resolve().parent
ROOT = OUT.parents[1]
read = lambda path: json.loads(path.read_text())
sha = lambda data: hashlib.sha256(data).hexdigest()


def lineage(value):
    observed = value["verifier_run"]["process_lineage"]
    assert observed["status"] == "verified" and observed["descendants"] == []
    return value["verifier_run"]


manifest = read(OUT / "runtime-manifest.json")
runtime = Path(manifest["runtime_root"])
for row in manifest["files"]:
    data = (runtime / row["path"]).read_bytes()
    assert len(data) == row["bytes"] and sha(data) == row["sha256"], row["path"]
for row in manifest["source_files"]:
    assert sha((ROOT / row["path"]).read_bytes()) == row["sha256"], row["path"]

plan = read(OUT / "mcp-riscv.plan.json")
assert plan["runtime_root"] == str(runtime)
assert sha(Path(plan["oracle_receipt"]).read_bytes()) == plan["oracle_receipt_sha256"]
semantic = read(OUT / "semantic-verification.json")
assert semantic["status"] == "passed" and semantic["errors"] == []
summary = read(OUT / "mcp-riscv/summary.json")
assert (summary["status"], summary["calls"], summary["successful"], summary["errors"]) == ("completed", 139, 118, 21)
assert semantic["evidence_records"] == 101
snapshot = read(OUT / "mcp-riscv/rv64-rvc.snapshot.json")
assert len(snapshot["evidence_bundle"]["records"]) == 25
assert snapshot["entries"] == snapshot["workflow_entries"] == []

# The first CLI run completed every positive pair, then used a nonexistent
# verifier-only command for its first negative. Only the negatives were rerun.
initial = read(OUT / "cli/verification.json")
assert initial["status"] == "failed" and initial["calls"] == 14
assert "COMMAND_NOT_FOUND" in initial["failure"]["message"]
assert all(row["whole_evidence_equal"] for row in initial["records"])
for row in initial["records"]:
    actual = read(OUT / "cli" / (row["label"] + ".json"))
    expected = read(OUT / "mcp-riscv" / (row["label"] + ".evidence.json"))
    assert actual == expected and actual["evidence_id"] == row["evidence_id"]
qualified = read(OUT / "cli-refusals-qualified/verification.json")
assert qualified["status"] == "passed" and qualified["calls"] == 20
assert all(row["typed_refusal_equal"] and row["error_code"] == row["mcp_error_code"] for row in qualified["records"])
for row in qualified["readbacks"]:
    assert row["before_sha256"] == row["after_sha256"]

first = (OUT / "tests.log").read_text()
repeat = (OUT / "tests-boundaries-qualified.log").read_text()
assert "31 failed | 450 passed | 1 skipped (482)" in first
assert "listen EPERM" in first
assert re.search(r"Tests\s+46 passed \(46\)", repeat)
assert re.search(r"Test Files\s+2 passed \(2\)", repeat)
failed_files = set(re.findall(r"^ FAIL\s+\|[^|]+\| (tests/[^ ]+\.test\.ts)", first, re.M))
assert failed_files == {"tests/boundary/providers/ghidra/ghidraClient.test.ts",
                        "tests/composition/analysis-sessions/binarySessionCleanupRetry.test.ts"}
assert all(path in repeat for path in failed_files)
assert len(read(OUT / "test-selection.json")) == 27
for name in ["check-final.log", "docs.log"]:
    log = (OUT / name).read_text()
    assert "successful" in log and "Failed:" not in log, name
assert "All matched files use the correct format" in (OUT / "format.log").read_text()
assert "1013" in (OUT / "discovery.log").read_text()
package = next(json.loads(line) for line in (OUT / "package.log").read_text().splitlines()
               if line.startswith('{"verifier_run":'))
assert package["mcpTools"] == 209 and package["mcpPrompts"] == 6
assert package["cli"] and package["evidenceMcp"] and package["targetLifecycle"]
arc = read(OUT / "arc-verification.json")
assert arc["status"] == "passed" and arc["complete_evidence_equal"]
assert arc["instruction_count"] == 2518
history = read(OUT / "history-verification.json")
assert history["status"] == "passed"
lineages = [lineage(summary), lineage(initial), lineage(qualified),
            lineage(read(OUT / "mcp-arc/summary.json")), lineage(package)]
receipt = {"status": "passed", "source_tests_passed": 481,
           "source_tests_skipped": 1, "source_test_files": 27,
           "riscv_mcp_calls": 139, "riscv_evidence_records": 101,
           "whole_cli_mcp_evidence_pairs": 14, "qualified_cli_refusals": 20,
           "earlier_cli_harness_failure_retained": True,
           "saved_snapshot_evidence_records": 25,
           "saved_snapshot_provider_cache_entries": 0,
           "saved_snapshot_workflow_cache_entries": 0,
           "arc_complete_evidence_equal": True, "arc_instructions": 2518,
           "packaged_tools": 209, "packaged_prompts": 6,
           "runtime_files": len(manifest["files"]),
           "runtime_source_commitments": len(manifest["source_files"]),
           "verified_empty_lineages": lineages, "target_executed": False,
           "scope": "macOS Ghidra12.1.4 independent wrapped ELF controls; complete ISA, linkage, other hosts and real boards remain unqualified"}
(OUT / "verification.json").write_text(json.dumps(receipt, indent=2) + "\n")
print(json.dumps(receipt))
