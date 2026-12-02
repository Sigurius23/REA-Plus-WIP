"""Verify expected MCP successes/refusals against independent DTB byte receipts.

This never imports production code or calls REA+. The separate public recorder
validates advertised schemas and Evidence digests. This verifier checks every
planned outcome, source identity/offset/value, selected semantic oracle, retained
page and frozen-runtime commitment. It reports no physical-device conformance.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import struct


OUT = Path(__file__).resolve().parent
ROOT = OUT.parents[1]
DEFAULTS = {"max_file_bytes": 4194304, "max_nodes": 8192,
            "max_properties": 32768, "max_depth": 64,
            "max_reservations": 65536, "max_decoded_bytes": 33554432}


def load(path: Path) -> object:
    return json.loads(path.read_text(encoding="utf-8"))


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def file_digest(path: Path) -> str:
    value = hashlib.sha256()
    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            value.update(chunk)
    return value.hexdigest()


def expand(value: object) -> object:
    if isinstance(value, list):
        return [expand(item) for item in value]
    if isinstance(value, dict):
        if "$json_file" in value:
            selected = load(Path(value["$json_file"]))
            for key in value.get("select", []):
                selected = selected[key]
            return selected
        return {key: expand(item) for key, item in value.items()}
    return value


def error_of(reply: dict) -> dict:
    assert reply.get("isError") is True, "Expected a protocol error reply"
    texts = [json.loads(block["text"]) for block in reply["content"] if block["type"] == "text"]
    errors = [value["error"] for value in texts if isinstance(value, dict) and "error" in value]
    assert len(errors) == 1, "Expected one typed error payload"
    return errors[0]


def field(report: dict, path: str, name: str) -> dict:
    nodes = [node for node in report["nodes"] if node["path"] == path]
    assert len(nodes) == 1, (path, name)
    properties = [prop for prop in nodes[0]["properties"] if prop["name"] == name]
    assert len(properties) == 1, (path, name)
    return properties[0]


def verify_report(evidence: dict, fixture: dict, supplied: dict) -> None:
    report, expected = evidence["normalized_result"], fixture["expected"]
    assert evidence["operation"] == "inspect_devicetree"
    assert evidence["provider"] == {"id": "devicetree-reader", "name": "REA+ devicetree reader", "version": "1"}
    assert evidence["confidence"] == "observed" and evidence["raw_result"] is None
    assert evidence["authority"] == "shipped-artifact"
    assert evidence["subject"]["local_path"] == fixture["path"]
    assert evidence["subject"]["digest"]["sha256"] == fixture["sha256"]
    assert evidence["subject"]["format"] == "file"
    assert {"kind": "artifact-path", "path": fixture["path"]} in evidence["locations"]
    assert evidence["parameters"] == {"path": fixture["path"], **DEFAULTS,
                                      **{key: value for key, value in supplied.items() if key != "detail"}}
    assert report["artifact"] == {"path": fixture["path"], "bytes": fixture["bytes"], "sha256": fixture["sha256"]}
    raw = bytes.fromhex(fixture["hex"])
    header_fields = ["magic", "totalsize", "off_dt_struct", "off_dt_strings", "off_mem_rsvmap",
                     "version", "last_comp_version", "boot_cpuid_phys", "size_dt_strings"]
    values = struct.unpack_from(">9I", raw)
    for key, value in zip(header_fields, values):
        assert report["header"][key] == value, (fixture["name"], key)
    assert report["header"]["size_dt_struct"] == (struct.unpack_from(">I", raw, 36)[0]
            if expected["header"]["version"] == 17 else None)
    counts = expected["counts"]
    assert report["coverage"] == {"status": "complete", "examined_nodes": counts["nodes"],
                                 "examined_properties": counts["properties"],
                                 "examined_reservations": counts["reservations"]}
    assert [(node["path"], node["parent"], node["offset"]) for node in report["nodes"]] == [
        (node["path"], node["parent_path"], node["token_offset"]) for node in expected["nodes"]]
    actual_properties = [(node["path"], prop) for node in report["nodes"] for prop in node["properties"]]
    assert len(actual_properties) == len(expected["properties"])
    for (path, actual), want in zip(actual_properties, expected["properties"]):
        assert (path, actual["name"], actual["offset"], actual["bytes"], actual["hex"], actual["truncated"]) == (
            want["path"], want["name"], want["value_offset"], want["length"], want["raw_hex"], False), (fixture["name"], path, want["name"])
        assert raw[actual["offset"]:actual["offset"] + actual["bytes"]].hex() == actual["hex"]
        assert actual["derived"]["confidence"] == "derived"
    assert report["reservations"] == [{"offset": row["offset"], "address": row["address_hex"],
                                       "size": row["size_hex"]} for row in expected["reservations"]]
    assert report["carrier_trailing"] == ({"offset": expected["header"]["totalsize"],
            "bytes": expected["trailing_bytes"]} if expected["trailing_bytes"] else None)
    qualifications = " ".join(report["limitations"])
    assert "hardware" in qualifications and "not applied" in qualifications
    assert "parent bus" in qualifications and "libfdt" in qualifications
    assert "Alias" in qualifications and "declarations" in qualifications
    assert evidence["limitations"] == report["limitations"]
    semantics = expected.get("semantics", {})
    for item in semantics.get("reg", []):
        assert field(report, item["path"], "reg")["derived"]["reg"] == [
            {"address": row["address_hex"], "size": row["size_hex"]} for row in item["tuples"]]
    for item in semantics.get("unknown_reg", []):
        assert field(report, item["path"], "reg")["derived"]["reg"] is None
    for item in semantics.get("strings", []) + semantics.get("string_candidates", []):
        assert field(report, item["path"], item["property"])["derived"]["strings"] == item["values"]
    for item in semantics.get("references", []):
        matches = [ref for ref in report["references"] if ref["source"] == item["path"] and ref["property"] == item["property"]]
        assert len(matches) == 1
        actual = matches[0]
        assert actual["phandle"] == item["phandle"] and actual["target"] == item["target_path"]
    for reference in report["references"]:
        assert reference["confidence"] == "derived"
        if reference["status"] == "resolved":
            assert reference["candidates"] == [reference["target"]] and reference["target"] is not None
        elif reference["status"] == "invalid":
            assert reference["target"] is None and reference["phandle"] in [0, 0xffffffff]
        elif reference["status"] == "unresolved":
            assert reference["target"] is None and reference["candidates"] == []
        else:
            assert reference["status"] == "ambiguous" and reference["target"] is None and reference["candidates"]
    for item in semantics.get("aliases", []):
        # `path` is the declared candidate, not an asserted resolved target.
        actual = [alias for alias in report["summary"]["aliases"] if alias["name"] == item["name"]]
        assert actual == [{"name": item["name"], "path": item["declared_path"]}]
    for item in semantics.get("do_not_derive", []):
        assert not any(ref["source"] == item["path"] and ref["property"] == item["property"] for ref in report["references"])
        if item["property"] in ["invalid-utf8", "unterminated-text"]:
            assert field(report, item["path"], item["property"])["derived"]["strings"] is None
    if fixture["name"] == "phandle-identities.dtb":
        by_handle = {ref["phandle"]: ref for ref in report["references"]}
        assert by_handle[7]["status"] == by_handle[9]["status"] == "ambiguous"
        assert by_handle[8]["status"] == "unresolved"  # conflicting legacy value is not a fallback
        assert by_handle[10]["status"] == "unresolved"  # malformed canonical value forbids fallback


def page_coverage(offset: int, examined: int, total: int) -> dict:
    exhausted = offset >= total or offset + examined >= total
    return {"status": "empty" if examined == 0 else "page", "examined": examined,
            "total": total, "next_offset": None if exhausted else offset + examined,
            "exhausted": exhausted}


def verify_context(context: dict, parent: dict) -> None:
    report = parent["normalized_result"]
    for key in ["artifact", "header", "carrier_trailing"]:
        assert context[key] == report[key]
    assert context["tree_coverage"] == report["coverage"]
    assert context["node_count"] == len(report["nodes"])
    assert context["property_count"] == sum(len(node["properties"]) for node in report["nodes"])
    assert context["reservation_count"] == len(report["reservations"])
    assert context["reference_count"] == len(report["references"])
    assert context["alias_count"] == len(report["summary"]["aliases"])
    assert context["reference_status_counts"] == {status: sum(ref["status"] == status for ref in report["references"])
            for status in ["resolved", "unresolved", "ambiguous", "invalid"]}
    assert context["evidence_limitation_count"] == len(parent["limitations"])
    assert context["report_limitation_count"] == len(report["limitations"])
    assert context["hardware_state"] == "unobserved"
    assert context["binding_specific_semantics"] == "unknown"
    assert context["address_translation"] == context["overlay_application"] == "not-applied"


def verify_view(evidence: dict, parent: dict, request: dict) -> None:
    result, report = evidence["normalized_result"], parent["normalized_result"]
    assert evidence["operation"] == "inspect_analysis_view" and evidence["confidence"] == "derived"
    assert result["parent_evidence_id"] == parent["evidence_id"]
    assert result["parent_digest"] == parent["evidence_id"][3:]
    assert result["parent_operation"] == parent["operation"] == "inspect_devicetree"
    assert result["artifact"] == {"path": report["artifact"]["path"], "sha256": report["artifact"]["sha256"]}
    assert result["source_provider"] == parent["provider"]
    assert result["source_parameters"] == parent["parameters"]
    assert result["view"] == request
    if request["kind"] == "summary":
        verify_context(result["summary"], parent)
        assert result["kind"] == "summary" and "items" not in result
        assert not {"nodes", "properties", "reservations", "references", "aliases", "model", "compatible", "bootargs", "stdout_path", "limitations"}.intersection(result["summary"])
        assert result["coverage"]["status"] == "complete-within-view"
        assert result["coverage"]["exhausted"] is True
        return
    verify_context(result["devicetree"], parent)
    collection, offset, limit = request["collection"], request["offset"], request["limit"]
    node_index = property_index = None
    if collection in ["nodes", "reservations", "references", "aliases"]:
        rows = report["summary"]["aliases"] if collection == "aliases" else report[collection]
        indices = list(range(len(rows)))[offset:offset + limit]
        total = len(rows)
        if collection == "nodes" and "path" in request:
            matches = [i for i, row in enumerate(rows) if row["path"] == request["path"]]
            node_index = matches[0] if matches else None
            total = len(matches)
            indices = matches if offset == 0 else []
        wanted = []
        for index in indices:
            value = dict(rows[index])
            if collection == "nodes":
                value["property_count"] = len(value.pop("properties"))
            wanted.append({**value, "source_index": index})
        coverage = page_coverage(offset, len(wanted), total)
    elif collection == "limitations":
        rows = [("evidence", i, value) for i, value in enumerate(parent["limitations"])]
        rows += [("report", i, value) for i, value in enumerate(report["limitations"])]
        wanted = [{"source": source, "source_index": index, "collection_index": global_index,
                   "message": message} for global_index, (source, index, message) in
                  list(enumerate(rows))[offset:offset + limit]]
        coverage = page_coverage(offset, len(wanted), len(rows))
    else:
        node_index = next(i for i, node in enumerate(report["nodes"]) if node["path"] == request["path"])
        node = report["nodes"][node_index]
        if collection == "properties":
            wanted = [{key: value for key, value in prop.items() if key not in ["hex", "derived"]} |
                      {"source_index": index, "derived": {"confidence": "derived", **{
                          {"strings": "string_count", "cells": "cell_count", "reg": "reg_count"}[facet]:
                          None if prop["derived"][facet] is None else len(prop["derived"][facet])
                          for facet in ["strings", "cells", "reg"]}}}
                      for index, prop in list(enumerate(node["properties"]))[offset:offset + limit]]
            coverage = page_coverage(offset, len(wanted), len(node["properties"]))
        else:
            property_index = next(i for i, prop in enumerate(node["properties"]) if prop["name"] == request["property"])
            prop = node["properties"][property_index]
            if collection == "property-bytes":
                start = min(offset, prop["bytes"])
                length = min(limit, prop["bytes"] - start)
                wanted = [{"source_index": start, "node_source_index": node_index,
                    "property_source_index": property_index, "property_offset": start,
                    "file_offset": prop["offset"] + start, "bytes": length,
                    "hex": prop["hex"][start * 2:(start + length) * 2]}] if length else []
                coverage = page_coverage(offset, length, prop["bytes"])
            else:
                facet = request["facet"]
                values = prop["derived"][facet]
                wanted = [] if values is None else [{"facet": facet, "source_index": index,
                    "value": value} for index, value in list(enumerate(values))[offset:offset + limit]]
                coverage = ({"status": "unavailable", "examined": 0, "total": None,
                             "next_offset": None, "exhausted": False} if values is None else
                            page_coverage(offset, len(wanted), len(values)))
    assert result["items"] == wanted, (collection, request)
    assert result["coverage"] == coverage, (collection, request)
    assert result["devicetree"]["selected_node_source_index"] == node_index
    assert result["devicetree"]["selected_property_source_index"] == property_index


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--plan", type=Path, default=OUT / "mcp-semantics.plan.json")
    parser.add_argument("--report", type=Path, default=OUT / "semantic-verification.json")
    args = parser.parse_args()
    plan = load(args.plan)
    receipt_path = Path(plan["oracle_receipt"])
    assert file_digest(receipt_path) == plan["oracle_receipt_sha256"]
    receipt = load(receipt_path)
    assert receipt["production_modules_imported"] is False and receipt["target_executed"] is False
    fixtures = {row["name"]: row for row in receipt["files"]}
    assert len(fixtures) == len(receipt["files"]) == 31
    for fixture in fixtures.values():
        raw = bytes.fromhex(fixture["hex"])
        assert len(raw) == fixture["bytes"] and digest(raw) == fixture["sha256"]
        assert Path(fixture["path"]).read_bytes() == raw, fixture["name"]
    manifest = load(OUT / "runtime-manifest.json")
    assert manifest["runtime_root"] == plan["runtime_root"]
    for row in manifest["files"]:
        path = Path(manifest["runtime_root"]) / row["path"]
        assert path.stat().st_size == row["bytes"] and file_digest(path) == row["sha256"], str(path)
    for row in manifest["source_files"]:
        path = ROOT / row["path"]
        if row.get("deleted"):
            assert not path.exists(), str(path)
        else:
            assert file_digest(path) == row["sha256"], str(path)
    output = Path(plan["output_dir"])
    summary, invocations = load(output / "summary.json"), load(output / "invocations.json")
    assert summary["status"] == "completed" and summary["calls"] == len(plan["steps"]) == len(invocations)
    assert summary["successful"] == sum(step["expect_success"] for step in plan["steps"])
    assert summary["errors"] == sum(not step["expect_success"] for step in plan["steps"])
    lineage = summary["verifier_run"]["process_lineage"]
    assert lineage["status"] == "verified" and lineage["descendants"] == []
    evidence = {}
    for step, invocation in zip(plan["steps"], invocations):
        assert invocation["name"] == step["name"] and invocation["arguments"] == expand(step["arguments"])
        assert invocation["thrown"] is None
        assert step["expect_success"] is (not invocation["is_error"]), step["label"]
        reply = load(output / invocation["reply"])
        assert (reply.get("isError") is True) is (not step["expect_success"]), step["label"]
        oracle = step["oracle"]
        if not step["expect_success"]:
            error = error_of(reply)
            assert error["code"] == oracle["error_code"], (step["label"], error)
            assert error["details"]["operation"] == step["name"]
            if oracle["error_code"] == "resource_constraint":
                assert error["details"]["reported_limits"] == {oracle["limit"]: oracle["maximum"]}
                assert error["details"]["resource"] == ("file-size" if oracle["limit"] == "max_file_bytes" else "memory")
                assert oracle["limit"] in error["remediation"]["action"]
                assert "unchanged" in error["remediation"]["action"].lower()
                assert error["retryable"] is False
            continue
        captured = load(output / (step["label"] + ".evidence.json"))
        assert captured == reply["structuredContent"]
        text_values = [json.loads(block["text"]) for block in reply["content"] if block["type"] == "text"]
        assert text_values == [captured]
        evidence[step["label"]] = captured
        if oracle["category"] == "fixture":
            verify_report(captured, fixtures[oracle["fixture"]], step["arguments"])
    # Resolve summaries/pages only after every complete fixture has passed its oracle.
    for step in plan["steps"]:
        if not step["expect_success"]:
            continue
        oracle = step["oracle"]
        if oracle["category"] == "summary":
            parent = evidence[oracle["fixture"].removesuffix(".dtb")]
            verify_view(evidence[step["label"]], parent, {"kind": "summary"})
        elif oracle["category"] == "view":
            parent_label = oracle["parent_label"]
            if oracle["source_is_summary"]:
                summary_step = next(candidate for candidate in plan["steps"] if candidate["label"] == parent_label)
                parent_label = summary_step["oracle"]["fixture"].removesuffix(".dtb")
            verify_view(evidence[step["label"]], evidence[parent_label], step["arguments"]["view"])
    report = {"status": "passed", "scope": "Independent inert FDT bytes, static semantics and retained public MCP views",
              "fixture_count": len(fixtures), "calls": len(plan["steps"]),
              "expected_successes": summary["successful"], "expected_refusals": summary["errors"],
              "runtime_files": len(manifest["files"]), "source_commitments": len(manifest["source_files"]),
              "verifier_run": summary["verifier_run"], "target_executed": False,
              "external_producer": load(OUT / "producer-receipt.json"),
              "limitations": ["Physical hardware, binding-specific arrays, overlays and address translation remain unverified.",
                              "Aliases and stdout-path retain declarations; target-existence and alias expansion are not asserted."]}
    with args.report.open("x", encoding="utf-8") as file:
        json.dump(report, file, indent=2, ensure_ascii=False)
        file.write("\n")
    print(json.dumps({key: value for key, value in report.items() if key not in ["verifier_run", "external_producer"]}))


if __name__ == "__main__":
    main()
