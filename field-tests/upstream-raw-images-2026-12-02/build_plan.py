"""Build static Ghidra MCP qualification from independent raw-byte receipts.

No production modules are imported and no provider or target is run here. The
separate recorder checks advertised schemas, exact contracts and process cleanup.
The paired verifier checks byte/source identity, mapping/entry separation and
the planned lifecycle outcomes. Existing plans are never silently overwritten.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

OUT = Path(__file__).resolve().parent
ROOT = OUT.parents[1]
DEFAULT_RUNTIME = ROOT / "rea-local/.cache/upstream-raw-images-runtime-2026-12-03-final"


def sha(path: Path) -> str:
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--receipt", type=Path, default=OUT / "fixture-receipt.json")
    parser.add_argument("--runtime-root", type=Path, default=DEFAULT_RUNTIME)
    parser.add_argument("--plan", type=Path, default=OUT / "mcp-raw.plan.json")
    parser.add_argument("--output-dir", type=Path, default=OUT / "mcp-raw")
    args = parser.parse_args()
    receipt = json.loads(args.receipt.read_text())
    assert receipt["production_modules_imported"] is False
    assert receipt["target_executed"] is False
    fixtures = {item["name"]: item for item in receipt["files"]}
    assert len(fixtures) == len(receipt["files"]) == 10
    for row in fixtures.values():
        content = bytes.fromhex(row["hex"])
        assert len(content) == row["bytes"]
        assert hashlib.sha256(content).hexdigest() == row["sha256"]
        assert Path(row["path"]).read_bytes() == content, row["name"]
    output = args.output_dir.resolve()
    steps: list[dict] = []

    def add(label: str, name: str, arguments: dict, category: str,
            *, success: bool = True, input_valid: bool = True,
            error_code: str | None = None, **oracle: object) -> None:
        row = {"label": label, "name": name, "arguments": arguments,
               "expect_success": success, "expect_input_valid": input_valid,
               "oracle": {"category": category, **oracle}}
        if error_code is not None:
            row["oracle"]["error_code"] = error_code
        steps.append(row)

    def selection(file: str, index: int = 0) -> dict:
        expected = fixtures[file]["expected"]
        source = expected["selections"][index] if "selections" in expected else expected
        return {key: source[key] for key in ["load_address", "entry_point"]}

    def open_raw(label: str, file: str, selected: dict, *, snapshot: Path | None = None,
                 success: bool = True, input_valid: bool = True,
                 error_code: str | None = None, **oracle: object) -> None:
        add(label, "open_binary", {"path": fixtures[file]["path"],
            "format": "raw-binary", "provider_id": "ghidra",
            "architecture": fixtures[file]["architecture"], **selected,
            **({} if snapshot is None else {"snapshot_path": str(snapshot)})},
            "open", success=success, input_valid=input_valid, error_code=error_code,
            fixture=file, selection=selected, **oracle)

    def inspect(prefix: str, file: str, selected: dict, *, rich: bool = True,
                reference: str | None = None) -> None:
        fixture = fixtures[file]
        entry = hex(int(selected["entry_point"], 16))
        base = hex(int(selected["load_address"], 16))
        offset = int(entry, 16) - int(base, 16)
        common = {"fixture": file, "selection": selected}
        add(prefix + "-instructions", "read_function_instructions", {"procedure": entry},
            "instructions", **common, **({} if reference is None else {"equal_evidence_to": reference}))
        add(prefix + "-image", "inspect_native_load_image", {}, "image", **common)
        add(prefix + "-bytes", "read_bytes", {"address": base, "length": fixture["bytes"]},
            "bytes", **common)
        add(prefix + "-entry-offset", "address_to_file_offset", {"address": entry},
            "offset", **common, file_offset=offset)
        add(prefix + "-session", "binary_session", {}, "session", **common)
        if not rich:
            return
        code = fixture["expected"]["code_range"]
        add(prefix + "-first-offset", "address_to_file_offset", {"address": base},
            "offset", **common, file_offset=0)
        last = hex(int(base, 16) + fixture["bytes"] - 1)
        add(prefix + "-last-offset", "address_to_file_offset", {"address": last},
            "offset", **common, file_offset=fixture["bytes"] - 1)
        add(prefix + "-pseudo", "procedure_pseudo_code", {"procedure": entry},
            "pseudo", **common)
        canonical = fixtures[fixture["architecture"] + ".bin"]["expected"]["instructions"]
        remaining = code["hex"]
        at = code["offset"]
        # The top-address 6502 control consists only of the final RTS recipe.
        for instruction in canonical:
            if not remaining.startswith(instruction["hex"]):
                continue
            instruction_bytes = instruction["bytes"]
            address = hex(int(base, 16) + at)
            add(prefix + f"-decoded-{at}", "inspect_native_instruction", {"address": address},
                "decoded", **common, instruction={**instruction, "file_offset": at})
            remaining = remaining[instruction_bytes * 2:]
            at += instruction_bytes
        assert remaining == "", (file, remaining)

    # ARM is last so its binding and Evidence bundle can be saved, reopened and rebound.
    for architecture in ["x86", "x86_64", "arm64", "6502", "m68k", "arm"]:
        file, prefix = architecture + ".bin", "canonical-" + architecture
        selected = selection(file)
        open_raw(prefix + "-open", file, selected)
        inspect(prefix, file, selected)
        snapshot = output / "arm.snapshot.json" if architecture == "arm" else None
        add(prefix + "-close", "close_binary", {} if snapshot is None else
            {"snapshot_path": str(snapshot)}, "close", saved_snapshot=snapshot is not None)

    arm = "arm.bin"
    initial, relocated, alternate = selection(arm), selection(arm, 1), selection(arm, 2)
    snapshot = output / "arm.snapshot.json"
    open_raw("arm-replay-open", arm, initial, snapshot=snapshot)
    inspect("arm-replay", arm, initial, rich=False,
            reference="canonical-arm-instructions")
    open_raw("arm-snapshot-mismatch", arm, relocated, snapshot=snapshot,
             success=False, error_code="evidence_integrity_mismatch")
    add("arm-after-snapshot-mismatch", "binary_session", {}, "session",
        fixture=arm, selection=initial)
    # Same physical file changes load mapping while an old program is active.
    open_raw("arm-relocated-open", arm, relocated, differs_from="canonical-arm-instructions")
    inspect("arm-relocated", arm, relocated, rich=False)
    open_raw("arm-same-map-open", arm, relocated)
    add("arm-same-map-instructions", "read_function_instructions",
        {"procedure": hex(int(relocated["entry_point"], 16))}, "instructions",
        fixture=arm, selection=relocated, equal_evidence_to="arm-relocated-instructions")
    add("arm-same-map-session", "binary_session", {}, "session",
        fixture=arm, selection=relocated, same_run_as="arm-relocated-session")
    # Entry changes independently, retaining the original map and source bytes.
    open_raw("arm-return-entry-open", arm, alternate,
             differs_from="canonical-arm-instructions")
    inspect("arm-return-entry", arm, alternate, rich=False)
    alias = {key: receipt["hex_alias_selection"][key] for key in ["load_address", "entry_point"]}
    open_raw("arm-alias-open", arm, alias)
    inspect("arm-alias", arm, alias, rich=False)
    add("arm-alias-close", "close_binary", {}, "close")

    for file in ["header-looking-x86.bin", "arm-unaligned-load.bin", "6502-top-byte.bin"]:
        prefix, selected = file.removesuffix(".bin"), selection(file)
        open_raw(prefix + "-open", file, selected)
        inspect(prefix, file, selected)
        if file == "6502-top-byte.bin":
            add("bundle", "export_evidence_bundle", {"path": str(output / "complete.bundle.json")},
                "bundle", retained_evidence="6502-top-byte-image")
        add(prefix + "-close", "close_binary", {}, "close")

    # Missing declarations/unsupported enum are schema negatives, not loader outcomes.
    for negative in receipt["negative_selections"]:
        file = negative["fixture"]
        selected = {key: negative[key] for key in ["load_address", "entry_point"] if key in negative}
        schema_invalid = negative["label"] in ["missing-load", "missing-entry", "unsupported-raw-riscv"]
        if negative["label"] == "unsupported-raw-riscv":
            selected["architecture"] = negative["architecture"]
        open_raw("refusal-" + negative["label"], file, selected, success=False,
                 input_valid=not schema_invalid,
                 error_code="invalid_request" if schema_invalid else "target_unavailable",
                 refusal_reason=negative["reason"])
    add("closed-after-refusals", "binary_session", {}, "closed-session")
    assert len({step["label"] for step in steps}) == len(steps)
    plan = {"output_dir": str(output), "runtime_root": str(args.runtime_root.resolve()),
            "oracle_receipt": str(args.receipt.resolve()), "oracle_receipt_sha256": sha(args.receipt),
            "target_executed": False,
            "scope": "Independent source-owned raw import, static byte/decode/map/lifecycle qualification",
            "environment": {
                "GHIDRA_INSTALL_DIR": "/opt/homebrew/Cellar/ghidra/12.1.4/libexec",
                "JAVA_HOME": "/opt/homebrew/Cellar/openjdk/27/libexec/openjdk.jdk/Contents/Home",
                "REA_GHIDRA_STARTUP_TIMEOUT_MS": "330000",
                "REA_MCP_MAX_RESPONSE_BYTES": "10485760",
            }, "timeout_ms": 390000, "steps": steps}
    with args.plan.open("x") as file:
        json.dump(plan, file, indent=2)
        file.write("\n")
    print(json.dumps({"plan": str(args.plan), "calls": len(steps),
                      "expected_successes": sum(step["expect_success"] for step in steps),
                      "expected_refusals": sum(not step["expect_success"] for step in steps),
                      "schema_refusals": sum(not step["expect_input_valid"] for step in steps)}))


if __name__ == "__main__":
    main()
