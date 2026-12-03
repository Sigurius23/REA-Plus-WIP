"""Plan static public calls from independent LLVM RISC-V byte receipts."""
from pathlib import Path
import hashlib
import json
import re

OUT = Path(__file__).resolve().parent
ROOT = OUT.parents[1]
receipt_path = OUT / "fixture-oracles.json"
receipt = json.loads(receipt_path.read_text())
runtime = json.loads((OUT / "runtime-manifest.json").read_text())["runtime_root"]
output = OUT / "mcp-riscv"
steps = []


def add(label, name, arguments, category, fixture=None, success=True, **oracle):
    steps.append({"label": label, "name": name, "arguments": arguments,
                  "expect_success": success,
                  "oracle": {"category": category,
                             **({} if fixture is None else {"fixture": fixture["id"]}),
                             **oracle}})


def source(row):
    path = Path(receipt["binary_directory"]) / row["filename"]
    data = path.read_bytes()
    assert data.hex() == row["hex"]
    assert hashlib.sha256(data).hexdigest() == row["sha256"]
    return str(path)


positive = [row for row in receipt["fixtures"] if row["expected_baseline_admission"]]
assert len(positive) == 4
for row in positive:
    prefix = row["id"]
    add(prefix + "-open", "open_binary", {"path": source(row), "provider_id": "ghidra"}, "open", row)
    add(prefix + "-session", "binary_session", {}, "session", row)
    add(prefix + "-image", "inspect_native_load_image", {}, "image", row)
    add(prefix + "-bytes", "read_bytes", {"address": hex(row["text_address"]), "length": row["text_bytes"]}, "bytes", row)
    add(prefix + "-offset", "address_to_file_offset", {"address": hex(row["text_address"])}, "offset", row, file_offset=row["text_file_offset"])
    for function in row["functions"]:
        for operation, category in [("read_function_instructions", "instructions"), ("procedure_pseudo_code", "pseudo")]:
            add(prefix + "-" + function["name"] + "-" + category, operation,
                {"procedure": hex(function["address"])}, category, row, function=function["name"])
    # LLVM's no-alias instruction listing determines the selected addresses.
    function = ""
    roles = set()
    for line in row["disassembly"]["stdout"].splitlines():
        header = re.match(r"^\s*[0-9a-f]+ <([^>]+)>:", line)
        if header:
            function = header[1]
        decoded = re.match(r"^\s*([0-9a-f]+):\s+[0-9a-f]+\s+([^\s]+)", line)
        if not decoded:
            continue
        address, mnemonic = int(decoded[1], 16), decoded[2]
        role = None
        if address == row["direct_call"]["source_address"]:
            role = "call"
        elif address == row["conditional_branch"]["source_address"]:
            role = "branch"
        elif function == "add_double" and mnemonic == "fadd.d":
            role = "float-add"
        elif function == "memory_add7" and mnemonic in ["lw", "c.lw"]:
            role = "integer-load"
        elif function == "memory_add7" and mnemonic in ["sw", "c.sw"]:
            role = "integer-store"
        elif function == "store_double" and mnemonic in ["fld", "c.fld"]:
            role = "float-load"
        elif function == "store_double" and mnemonic in ["fsd", "c.fsd"]:
            role = "float-store"
        elif function == "return42" and mnemonic in ["jalr", "c.jr"]:
            role = "return"
        if role:
            assert role not in roles
            roles.add(role)
            add(prefix + "-decoded-" + role, "inspect_native_instruction", {"address": hex(address)},
                "decoded", row, role=role, instruction_address=address)
    assert len(roles) == 8, (prefix, roles)
    saved = output / "rv64-rvc.snapshot.json" if row is positive[-1] else None
    add(prefix + "-close", "close_binary", {} if saved is None else {"snapshot_path": str(saved)}, "close", row)

selected = positive[-1]
snapshot = output / "rv64-rvc.snapshot.json"
add("replay-open", "open_binary", {"path": source(selected), "provider_id": "ghidra", "snapshot_path": str(snapshot)}, "snapshot-open", selected)
floating = next(row for row in selected["functions"] if row["name"] == "add_double")
add("replay-instructions", "read_function_instructions", {"procedure": hex(floating["address"])},
    "instructions", selected, function="add_double", equal_evidence_to=selected["id"] + "-add_double-instructions")
add("snapshot-wrong-source", "open_binary", {"path": source(positive[0]), "provider_id": "ghidra", "snapshot_path": str(snapshot)},
    "snapshot-mismatch", positive[0], success=False, error_code="evidence_integrity_mismatch")
add("session-after-mismatch", "binary_session", {}, "session", selected)
add("bundle", "export_evidence_bundle", {"path": str(output / "complete.bundle.json")}, "bundle", selected,
    retained_evidence=selected["id"] + "-add_double-instructions")
add("replay-close", "close_binary", {}, "close", selected)
for row in receipt["fixtures"]:
    if not row["expected_baseline_admission"]:
        add("refusal-" + row["id"], "open_binary", {"path": source(row), "provider_id": "ghidra"}, "refusal", row,
            success=False)
for provider in ["hopper", "radare2"]:
    add("refusal-provider-" + provider, "open_binary", {"path": source(positive[0]), "provider_id": provider},
        "provider-refusal", positive[0], success=False)
add("closed-after-refusals", "binary_session", {}, "closed-session")
plan = {"runtime_root": runtime, "output_dir": str(output), "oracle_receipt": str(receipt_path),
        "oracle_receipt_sha256": hashlib.sha256(receipt_path.read_bytes()).hexdigest(),
        "target_executed": False, "timeout_ms": 390000,
        "environment": {"GHIDRA_INSTALL_DIR": "/opt/homebrew/Cellar/ghidra/12.1.4/libexec",
                        "JAVA_HOME": "/opt/homebrew/Cellar/openjdk/27/libexec/openjdk.jdk/Contents/Home",
                        "REA_GHIDRA_STARTUP_TIMEOUT_MS": "330000", "REA_MCP_MAX_RESPONSE_BYTES": "10485760"},
        "steps": steps}
with (OUT / "mcp-riscv.plan.json").open("x") as file:
    json.dump(plan, file, indent=2)
    file.write("\n")
print(json.dumps({"calls": len(steps), "fixtures": len(receipt["fixtures"])}))
