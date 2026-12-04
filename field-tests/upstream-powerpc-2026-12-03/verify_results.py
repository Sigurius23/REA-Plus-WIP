"""Join the PowerPC qualification without discarding failed attempts or unknowns."""
from pathlib import Path
import hashlib
import json
import re

OUT = Path(__file__).resolve().parent
ROOT = OUT.parents[1]
read = lambda path: json.loads(path.read_text())
sha = lambda data: hashlib.sha256(data).hexdigest()


def lineage(value):
    result = value["verifier_run"]["process_lineage"]
    assert result["status"] == "verified" and result["descendants"] == []
    return value["verifier_run"]


manifest = read(OUT / "runtime-manifest.json")
runtime = Path(manifest["runtime_root"])
for row in manifest["files"]:
    data = (runtime / row["path"]).read_bytes()
    assert len(data) == row["bytes"] and sha(data) == row["sha256"], row["path"]
for row in manifest["source_files"]:
    assert sha((ROOT / row["path"]).read_bytes()) == row["sha256"], row["path"]
semantic = read(OUT / "semantic-verification.json")
assert semantic["status"] == "passed" and semantic["errors"] == []
assert semantic["fixture_count"] == 12 and semantic["evidence_records"] == 51
summary = read(OUT / "mcp-powerpc/summary.json")
assert (summary["status"], summary["calls"], summary["successful"], summary["errors"]) == ("completed", 75, 62, 13)
snapshot = read(OUT / "mcp-powerpc/powerpc.snapshot.json")
assert len(snapshot["evidence_bundle"]["records"]) == 25
assert snapshot["entries"] == snapshot["workflow_entries"] == []
cli = read(OUT / "cli/verification.json")
assert cli["status"] == "passed" and cli["calls"] == 22
assert sum(bool(row.get("whole_evidence_equal")) for row in cli["records"]) == 10
assert sum(bool(row.get("typed_refusal_equal")) for row in cli["records"]) == 12
for row in cli["records"]:
    if row.get("whole_evidence_equal"):
        assert read(OUT / "cli" / (row["label"] + ".json")) == read(OUT / "mcp-powerpc" / (row["label"] + ".evidence.json"))
for row in cli["readbacks"]:
    assert row["before_sha256"] == row["after_sha256"]
assert "No space left on device" in (OUT / "tests.log").read_text()
tests = (OUT / "tests-qualified.log").read_text()
assert re.search(r"Test Files\s+30 passed \(30\)", tests)
assert "524 passed | 1 skipped (525)" in tests
for name in ["check-after-verifier.log", "docs.log"]:
    log = (OUT / name).read_text()
    assert "successful" in log and "Failed:" not in log, name
assert "All matched files use the correct format" in (OUT / "format.log").read_text()
assert "1016" in (OUT / "discovery.log").read_text()
controls = read(OUT / "package-failure-controls.json")
assert controls["status"] == "passed" and len(controls["records"]) == 6
assert controls["source_sha256"] == sha((ROOT / "rea-local/scripts/verify-package.mjs").read_bytes())
package = next(json.loads(line) for line in (OUT / "package-qualified.log").read_text().splitlines()
               if line.startswith('{"verifier_run":'))
assert package.get("status") != "failed" and package["mcpTools"] == 209 and package["mcpPrompts"] == 6
assert package["cli"] and package["evidenceMcp"] and package["targetLifecycle"]
riscv = read(OUT / "riscv-regression-verification.json")
assert riscv["status"] == "passed" and riscv["whole_historical_evidence_matches"] == 8
assert riscv["prior_snapshot_unchanged"] and riscv["qualified_final_close"]
arc = read(OUT / "arc-verification.json")
assert arc["status"] == "passed" and arc["complete_evidence_equal"] and arc["instruction_count"] == 2518
assert read(OUT / "history-verification.json")["status"] == "passed"
signature = read(OUT / "signature-inference-boundary.json")
assert signature["target_executed"] is False and signature["oracle_or_semantic_checks_weakened"] is False
lineages = [lineage(summary), lineage(cli), lineage(read(OUT / "mcp-arc/summary.json")), lineage(package)]
for item in riscv["verifier_runs"]:
    assert item["process_lineage"]["status"] == "verified" and item["process_lineage"]["descendants"] == []
    lineages.append(item)
receipt = {"status": "passed", "source_tests_passed": 524, "source_tests_skipped": 1,
           "source_test_files": 30, "powerpc_mcp_calls": 75, "powerpc_evidence_records": 51,
           "whole_cli_mcp_evidence_pairs": 10, "qualified_cli_refusals": 12,
           "saved_snapshot_evidence_records": 25, "saved_snapshot_provider_cache_entries": 0,
           "saved_snapshot_workflow_cache_entries": 0, "riscv_public_calls": 19,
           "whole_riscv_historical_evidence_matches": 8, "arc_complete_evidence_equal": True,
           "arc_instructions": 2518, "package_verifier_failure_controls": 6,
           "initial_failed_package_lineage": "Not recorded by the old driver; repaired for subsequent runs",
           "post_capture_repository_verifier_sha256": controls["source_sha256"],
           "packaged_tools": 209, "packaged_prompts": 6,
           "runtime_files": len(manifest["files"]), "runtime_source_commitments": len(manifest["source_files"]),
           "verified_empty_lineages": lineages, "target_executed": False,
           "scope": "macOS Ghidra12.1.4 wrapped ELF controls; original ABI/caller signature, complete ISA and other hosts remain unqualified"}
(OUT / "verification.json").write_text(json.dumps(receipt, indent=2) + "\n")
print(json.dumps(receipt))
