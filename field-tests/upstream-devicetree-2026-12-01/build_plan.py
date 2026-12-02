"""Build public MCP calls from the independent, inert FDT fixture receipt.

This only writes a new recorder plan. It never imports production code, starts
REA+, mutates fixtures, or executes a target. Run mcp.mjs separately, then
verify_semantics.py; the recorder alone does not enforce expected refusals.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path


OUT = Path(__file__).resolve().parent
RUNTIME = OUT.parents[1] / "rea-local/.cache/upstream-devicetree-runtime-2026-12-01"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--receipt", type=Path, default=OUT / "fixture-receipt.json")
    parser.add_argument("--plan", type=Path, default=OUT / "mcp-semantics.plan.json")
    parser.add_argument("--output-dir", type=Path, default=OUT / "mcp-semantics")
    args = parser.parse_args()
    receipt_bytes = args.receipt.read_bytes()
    receipt = json.loads(receipt_bytes)
    assert receipt["production_modules_imported"] is False
    assert receipt["target_executed"] is False
    fixtures = {row["name"]: row for row in receipt["files"]}
    assert len(fixtures) == len(receipt["files"]) == 31
    steps: list[dict] = []
    output = args.output_dir.resolve()

    def add(label: str, name: str, arguments: dict, success: bool, **oracle: object) -> None:
        steps.append({"label": label, "name": name, "arguments": arguments,
                      "expect_success": success, "oracle": oracle})

    def inspect(label: str, file: str, *, overrides: dict | None = None,
                success: bool = True, **oracle: object) -> None:
        add(label, "inspect_devicetree", {"path": fixtures[file]["path"],
            **(overrides or {})}, success, fixture=file, **oracle)

    def reference(label: str, *, summary: bool = False) -> dict:
        select = ["normalized_result", "parent_evidence_id"] if summary else ["evidence_id"]
        return {"kind": "retained-evidence", "evidence_id": {
            "$json_file": str(output / f"{label}.evidence.json"), "select": select}}

    # Summary is deliberately the first inspection of this artifact in session.
    # Its following pages therefore establish that summary retained its full parent.
    inspect("lossless-summary", "lossless-properties.dtb", overrides={"detail": "summary"},
            category="summary")

    def page(label: str, source: str, collection: str, *, summary: bool = False,
             success: bool = True, **selection: object) -> None:
        add(label, "inspect_analysis_view", {
            "source": reference(source, summary=summary),
            "view": {"kind": "devicetree", "collection": collection, **selection}},
            success, category="view", parent_label=source, source_is_summary=summary,
            **({} if success else {"error_code": "invalid_request"}))

    page("retained-lossless-properties", "lossless-summary", "properties", summary=True,
         path="/", offset=1, limit=3)
    page("retained-lossless-bytes-cross-256", "lossless-summary", "property-bytes", summary=True,
         path="/", property="big-opaque", offset=250, limit=300)
    page("retained-lossless-bytes-tail", "lossless-summary", "property-bytes", summary=True,
         path="/", property="big-opaque", offset=1000, limit=100)
    page("retained-lossless-bytes-past-end", "lossless-summary", "property-bytes", summary=True,
         path="/", property="big-opaque", offset=2000, limit=100)
    page("retained-empty-bytes", "lossless-summary", "property-bytes", summary=True,
         path="/", property="empty", offset=0, limit=10)
    page("retained-bom-string", "lossless-summary", "property-values", summary=True,
         path="/", property="model", facet="strings", offset=0, limit=1)
    page("retained-compatible-string-page", "lossless-summary", "property-values", summary=True,
         path="/", property="compatible", facet="strings", offset=1, limit=1)
    page("retained-unknown-cells", "lossless-summary", "property-values", summary=True,
         path="/", property="arbitrary-u32", facet="cells", offset=0, limit=10)
    page("retained-limitations", "lossless-summary", "limitations", summary=True,
         offset=0, limit=2)
    page("retained-missing-property", "lossless-summary", "property-bytes", summary=True,
         success=False, path="/", property="absent", offset=0, limit=1)
    page("retained-missing-node", "lossless-summary", "properties", summary=True,
         success=False, path="/absent", offset=0, limit=1)

    for fixture in receipt["files"]:
        success = fixture["expected"]["kind"] == "parsed"
        inspect(fixture["name"].removesuffix(".dtb"), fixture["name"],
                overrides=fixture["input_overrides"], success=success, category="fixture",
                **({} if success else {"error_code": "unsupported_target" if
                    fixture["name"] == "unsupported-v15.dtb" else "invalid_request"}))

    for label, file, knob in [
        ("default-depth-refusal", "deep-97.dtb", "max_depth"),
        ("default-nodes-refusal", "many-nodes-8201.dtb", "max_nodes"),
    ]:
        inspect(label, file, success=False, category="default-budget", error_code="resource_constraint",
                limit=knob, maximum={"max_depth": 64, "max_nodes": 8192}[knob])
    for knob in ["max_file_bytes", "max_nodes", "max_properties", "max_depth",
                 "max_reservations", "max_decoded_bytes"]:
        file = "u64-reservations.dtb" if knob == "max_reservations" else "board-v17.dtb"
        inspect(f"budget-{knob}", file, overrides={knob: 1}, success=False,
                category="budget", error_code="resource_constraint", limit=knob, maximum=1)

    page("retained-board-nodes", "board-v17", "nodes", offset=2, limit=2)
    page("retained-board-exact-node", "board-v17", "nodes", path="/soc/serial@1000", offset=0, limit=1)
    page("retained-board-properties", "board-v17", "properties", path="/soc/serial@1000", offset=1, limit=2)
    page("retained-u64-reservation", "u64-reservations", "reservations", offset=1, limit=1)
    page("retained-ambiguous-references", "phandle-identities", "references", offset=3, limit=4)
    page("retained-alias-declarations", "alias-unknowns", "aliases", offset=1, limit=3)
    page("retained-parent-bus-reg", "noninherited-defaults", "property-values",
         path="/bus/device@100001234", property="reg", facet="reg", offset=0, limit=1)
    page("retained-zero-width-reg-unknown", "zero-cells", "property-values",
         path="/neither/item", property="reg", facet="reg", offset=0, limit=1)

    assert len({step["label"] for step in steps}) == len(steps)
    plan = {"output_dir": str(output), "runtime_root": str(RUNTIME),
            "oracle_receipt": str(args.receipt.resolve()),
            "oracle_receipt_sha256": hashlib.sha256(receipt_bytes).hexdigest(),
            "target_executed": False,
            "environment": {"REA_MCP_MAX_RESPONSE_BYTES": "33554432"},
            "timeout_ms": 60000, "steps": steps}
    # Never overwrite a historical qualification plan silently.
    with args.plan.open("x", encoding="utf-8") as file:
        json.dump(plan, file, indent=2, ensure_ascii=False)
        file.write("\n")
    print(json.dumps({"plan": str(args.plan), "calls": len(steps),
                      "expected_successes": sum(step["expect_success"] for step in steps),
                      "expected_refusals": sum(not step["expect_success"] for step in steps)}))


if __name__ == "__main__":
    main()
