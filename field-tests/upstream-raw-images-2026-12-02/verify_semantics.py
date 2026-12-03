"""Check real MCP static raw-import results against independent byte recipes.

This imports no REA+ modules and executes no target or provider. The recorder
separately authenticates current Evidence, named contracts and SDK schemas.
Only the selected static mapping/decode/lifecycle profile is qualified here.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import re

OUT = Path(__file__).resolve().parent
ROOT = OUT.parents[1]


def load(path: Path) -> object:
    return json.loads(path.read_text())


def sha(path: Path) -> str:
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def address(value: str) -> int:
    # Default-space provider spelling may carry a RAM prefix; other spaces
    # never satisfy this raw mapping oracle by dropping their namespace.
    if ":" in value:
        space, value = value.rsplit(":", 1)
        assert space in ["ram", "RAM"], space
    assert re.fullmatch(r"(?:0x)?[0-9a-fA-F]+", value), value
    return int(value.removeprefix("0x"), 16)


def binding(fixture: dict, selection: dict) -> dict:
    return {"architecture": fixture["architecture"],
            "loadAddress": hex(int(selection["load_address"], 16)),
            "loadAddressSource": selection["load_address"],
            "entryPoint": hex(int(selection["entry_point"], 16)),
            "entryPointSource": selection["entry_point"],
            "fileBytes": fixture["bytes"]}


def projected_error(reply: dict) -> dict:
    assert reply.get("isError") is True
    text = [part["text"] for part in reply["content"] if part["type"] == "text"]
    assert len(text) == 1
    return json.loads(text[0])["error"]


def check_evidence(evidence: dict, fixture: dict, selection: dict) -> None:
    wanted = binding(fixture, selection)
    assert evidence["subject"]["digest"]["sha256"] == fixture["sha256"]
    assert evidence["subject"]["format"] == "raw-binary"
    assert evidence["subject"]["architecture"] == fixture["architecture"]
    assert evidence["subject"]["raw_binary"] == wanted
    assert Path(evidence["subject"]["local_path"]).resolve() == Path(fixture["path"]).resolve()
    assert evidence["provider"]["id"] == "ghidra"
    profile = evidence["analysis_profile"]
    assert profile["parameters"]["raw_binary"] == wanted
    assert profile["parameters"]["loader"] == "BinaryLoader"
    assert profile["parameters"]["raw_import"] == "explicit-base-entry-v1"


def check_image(evidence: dict, fixture: dict, selected: dict, profiles: dict) -> None:
    wanted = binding(fixture, selected)
    result = evidence["normalized_result"]
    assert result["status"] == "verified" and result["format"] == "raw-binary"
    assert result["target_sha256"] == fixture["sha256"] and result["raw_binary"] == wanted
    assert len(result["checks"]) > 10 and all(item["matched"] for item in result["checks"])
    assert len(result["limitations"]) > 0
    observed = result["observations"]
    language = profiles[fixture["architecture"]]["expected"]
    assert observed["executable_format"] == "Raw Binary"
    assert observed["language_id"] == language["language_id"]
    assert observed["compiler_spec_id"] == language["compiler_spec_id"]
    assert observed["default_address_space"] == ("RAM" if fixture["architecture"] == "6502" else "ram")
    assert address(observed["image_base"]) == 0
    assert len(observed["source_files"]) == 1
    source = observed["source_files"][0]
    assert source["size"] == fixture["bytes"]
    assert source["original_sha256"] == source["modified_sha256"] == fixture["sha256"]
    mappings = [item for item in observed["mappings"] if item["source_file_index"] is not None]
    assert len(mappings) == 1
    assert not any(item["initialized"] and item["source_file_index"] is None for item in observed["mappings"])
    mapping = mappings[0]
    base = int(selected["load_address"], 16)
    assert address(mapping["start"]) == base
    assert address(mapping["end"]) == base + fixture["bytes"] - 1
    assert mapping["length"] == fixture["bytes"] and mapping["file_offset"] == 0
    assert mapping["source_file_index"] == 0 and mapping["sha256"] == fixture["sha256"]
    assert mapping["initialized"] is True and mapping["loaded"] is True and mapping["overlay"] is False
    assert mapping["address_space"] == observed["default_address_space"]
    assert observed["relocations"] == []
    entry = int(selected["entry_point"], 16)
    assert entry in [address(item) for item in observed["entry_points"]]
    if fixture["architecture"] == "arm":
        contexts = [item for item in observed["entry_context"] if address(item["address"]) == entry]
        assert len(contexts) == 1
        mode = [reg for reg in contexts[0]["registers"] if reg["name"] == "TMode"]
        assert len(mode) == 1 and mode[0]["value_hex"] is not None and address(mode[0]["value_hex"]) == 0


def instruction_count(fixture: dict, entry_offset: int, profiles: dict) -> int:
    code = fixture["expected"]["code_range"]
    remaining = code["hex"][(entry_offset - code["offset"]) * 2:]
    assert entry_offset >= code["offset"] and remaining
    count = 0
    for row in profiles[fixture["architecture"]]["expected"]["instructions"]:
        if remaining.startswith(row["hex"]):
            remaining = remaining[len(row["hex"]):]
            count += 1
    assert remaining == ""
    return count


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--plan", type=Path, default=OUT / "mcp-raw.plan.json")
    parser.add_argument("--manifest", type=Path, default=OUT / "runtime-manifest.json")
    parser.add_argument("--report", type=Path, default=OUT / "semantic-verification.json")
    args = parser.parse_args()
    plan = load(args.plan)
    assert plan["target_executed"] is False
    receipt = load(Path(plan["oracle_receipt"]))
    assert sha(Path(plan["oracle_receipt"])) == plan["oracle_receipt_sha256"]
    assert receipt["production_modules_imported"] is False and receipt["target_executed"] is False
    fixtures = {item["name"]: item for item in receipt["files"]}
    profiles = {item["architecture"]: item for item in receipt["files"]
                if item["name"] == item["architecture"] + ".bin" and "selections" in item["expected"]}
    assert len(fixtures) == 10 and len(profiles) == 6
    for row in fixtures.values():
        expected = bytes.fromhex(row["hex"])
        assert len(expected) == row["bytes"] and hashlib.sha256(expected).hexdigest() == row["sha256"]
        assert Path(row["path"]).read_bytes() == expected
    manifest = load(args.manifest)
    assert manifest["runtime_root"] == plan["runtime_root"]
    for row in manifest["files"]:
        file = Path(manifest["runtime_root"]) / row["path"]
        assert file.stat().st_size == row["bytes"] and sha(file) == row["sha256"]
    for row in manifest["source_files"]:
        file = ROOT / row["path"]
        assert not file.exists() if row.get("deleted") else sha(file) == row["sha256"]
    output = Path(plan["output_dir"])
    summary, calls = load(output / "summary.json"), load(output / "invocations.json")
    assert summary["status"] == "completed" and summary["calls"] == len(calls) == len(plan["steps"])
    assert summary["successful"] == sum(step["expect_success"] for step in plan["steps"])
    assert summary["errors"] == sum(not step["expect_success"] for step in plan["steps"])
    lineage = summary["verifier_run"]["process_lineage"]
    assert lineage["status"] == "verified" and lineage["descendants"] == []
    captured, results = {}, {}
    schema_refusals = []
    for step, call in zip(plan["steps"], calls):
        label, oracle = step["label"], step["oracle"]
        assert call["name"] == step["name"] and call["arguments"] == step["arguments"]
        assert call["input_schema_valid"] is step["expect_input_valid"]
        if not step["expect_input_valid"]:
            assert step["expect_success"] is False and call["input_schema_errors"]
            if call["thrown"] is not None:
                assert call["thrown"]["code"] == -32602
                assert re.search(r"invalid.*(argument|input|param)", call["thrown"]["message"], re.I)
                schema_refusals.append({"label": label, "layer": "mcp-protocol", "code": -32602,
                                        "message": call["thrown"]["message"]})
            else:
                reply = load(output / call["reply"])
                prefix = f"Input validation error: Invalid arguments for tool {step['name']}: "
                content = reply.get("content", [])
                if (reply.get("isError") is True and "structuredContent" not in reply
                    and len(content) == 1 and content[0].get("type") == "text"
                    and content[0]["text"].startswith(prefix) and len(content[0]["text"]) > len(prefix)):
                    schema_refusals.append({"label": label, "layer": "sdk-input-validation",
                                            "message": content[0]["text"]})
                else:
                    error = projected_error(reply)
                    assert error["code"] == "invalid_request"
                    schema_refusals.append({"label": label, "layer": "rea-analysis",
                                            "code": "invalid_request", "message": error["message"]})
            continue
        assert call["thrown"] is None
        reply = load(output / call["reply"])
        assert (reply.get("isError") is True) is (not step["expect_success"]), label
        if not step["expect_success"]:
            assert projected_error(reply)["code"] == oracle["error_code"], label
            continue
        value = reply["structuredContent"]
        text = [json.loads(part["text"]) for part in reply["content"] if part["type"] == "text"]
        assert text == [value]
        results[label] = value
        category = oracle["category"]
        if category in ["open", "session", "close", "closed-session", "bundle"]:
            assert set(value) == {"result"}, (label, list(value))
            value = value["result"]
            results[label] = value
        if category == "closed-session":
            assert value["open"] is False
            continue
        if category == "close":
            continue
        if category == "bundle":
            bundle = load(Path(step["arguments"]["path"]))
            wanted_id = captured[oracle["retained_evidence"]]["evidence_id"]
            assert any(row["evidence_id"] == wanted_id for row in bundle["records"])
            continue
        fixture, selected = fixtures[oracle["fixture"]], oracle["selection"]
        wanted = binding(fixture, selected)
        if category == "open":
            assert value["kind"] == "executable" and value["format"] == "raw-binary"
            assert value["sha256"] == fixture["sha256"] and value["architecture"] == fixture["architecture"]
            assert value["raw_binary"] == wanted
            continue
        if category == "session":
            assert value["open"] is True and value["sha256"] == fixture["sha256"]
            assert value["format"] == "raw-binary" and value["raw_binary"] == wanted
            assert value["analysis_provider_binding"]["provider"]["id"] == "ghidra"
            assert value["analysis_provider_binding"]["analysis_profile"]["parameters"]["raw_binary"] == wanted
            if "same_run_as" in oracle:
                before = results[oracle["same_run_as"]]["analysis_run"]
                assert value["analysis_run"] is not None and before is not None
                assert value["analysis_run"]["run_id"] == before["run_id"]
            continue
        evidence = load(output / (label + ".evidence.json"))
        assert evidence == value and evidence["operation"] == step["name"]
        captured[label] = evidence
        check_evidence(evidence, fixture, selected)
        result = evidence["normalized_result"]
        if category == "image":
            check_image(evidence, fixture, selected, profiles)
        elif category == "bytes":
            assert result["complete"] is True and result["bytes_hex"] == fixture["hex"]
            assert result["returned_bytes"] == result["requested_bytes"] == fixture["bytes"]
            assert address(result["address"]) == int(selected["load_address"], 16)
        elif category == "offset":
            assert result["file_offset"] == oracle["file_offset"]
            assert address(result["address"]) == int(step["arguments"]["address"], 16)
        elif category == "instructions":
            entry = int(selected["entry_point"], 16)
            offset = entry - int(selected["load_address"], 16)
            assert address(result["procedure"]["address"]) == entry
            assert len(result["instructions"]) == instruction_count(fixture, offset, profiles)
            if "equal_evidence_to" in oracle:
                assert evidence == captured[oracle["equal_evidence_to"]]
        elif category == "decoded":
            instruction = oracle["instruction"]
            assert result["status"] == "decoded"
            assert result["bytes"] == instruction["hex"] and result["length"] == instruction["bytes"]
            assert address(result["address"]) == int(selected["load_address"], 16) + instruction["file_offset"]
            assert result["mnemonic"].lower().split(".")[0] == instruction["mnemonic_family"]
        elif category == "pseudo":
            assert result is None or isinstance(result, str)
        else:
            raise AssertionError(category)
    original = captured["canonical-arm-instructions"]
    for label in ["arm-relocated-instructions", "arm-return-entry-instructions", "arm-alias-instructions"]:
        assert captured[label]["subject"]["digest"] == original["subject"]["digest"]
        assert captured[label]["evidence_id"] != original["evidence_id"]
        assert captured[label]["analysis_profile"]["digest"] != original["analysis_profile"]["digest"]
    assert captured["arm-alias-instructions"]["normalized_result"] == original["normalized_result"]
    snapshot = load(output / "arm.snapshot.json")
    original_binding = binding(fixtures["arm.bin"], fixtures["arm.bin"]["expected"]["selections"][0])
    assert snapshot["target"]["raw_binary"] == original_binding
    assert snapshot["binding"]["analysis_profile"]["parameters"]["raw_binary"] == original_binding
    saved_records = {item["evidence_id"]: item for item in snapshot["evidence_bundle"]["records"]}
    for label, evidence in captured.items():
        if label.startswith("canonical-arm-"):
            assert saved_records[evidence["evidence_id"]] == evidence
    for entry in snapshot["entries"]:
        if entry["execution"]["subject"] is not None:
            assert entry["execution"]["subject"]["rawBinary"] == original_binding
    report = {"status": "passed", "fixture_count": 10, "raw_profiles": list(profiles),
              "calls": len(calls), "evidence_records": len(captured),
              "expected_successes": summary["successful"], "expected_refusals": summary["errors"],
              "schema_refusals": sum(not step["expect_input_valid"] for step in plan["steps"]),
              "schema_refusal_observations": schema_refusals,
              "runtime_files": len(manifest["files"]), "source_commitments": len(manifest["source_files"]),
              "verifier_run": summary["verifier_run"], "target_executed": False,
              "snapshot": {"provider_cache_entries": len(snapshot["entries"]),
                           "provider_workflow_entries": len(snapshot["workflow_entries"]),
                           "evidence_records": len(saved_records),
                           "scope": "Exact saved target/profile binding and canonical Evidence bundle; a provider-cache hit is not established by this check."},
              "producer_coverage": [{"architecture": item["architecture"], "status": item["status"]}
                                    for item in receipt["producers"]],
              "limitations": ["Static source-owned import and instruction decoding, not actual runtime register/return behavior.",
                              "6502/m68k encodings have primary-manual recipes but no installed external assembler/disassembler.",
                              "No board/reset/vector/MMIO/interrupt/OS initialization, alternate ISA modes or Thumb qualification."]}
    with args.report.open("x") as file:
        json.dump(report, file, indent=2)
        file.write("\n")
    print(json.dumps({key: value for key, value in report.items() if key != "verifier_run"}))


if __name__ == "__main__":
    main()
