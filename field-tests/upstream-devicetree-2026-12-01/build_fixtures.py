"""Independent, inert FDT producer and byte/semantic field-test oracle.

No REA+ modules or test helpers are imported. Binary artifacts are written only
to a fresh owned temporary directory; the repository retains this producer and
UTF-8 hex/hash/offset receipts. Reg addresses remain in their parent bus domain.
Run with Python 3; optionally pass --scratch-root to reuse an explicitly owned
empty directory. An already installed dtc is used, never installed or upgraded.
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass, field
import hashlib
import json
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile


OUT = Path(__file__).resolve().parent
MAGIC = 0xD00DFEED
BEGIN, END_NODE, PROP, NOP, END = 1, 2, 3, 4, 9
SPEC = "https://raw.githubusercontent.com/devicetree-org/devicetree-specification/v0.4/source/"


def cells(*values: int) -> bytes:
    return b"".join(struct.pack(">I", value) for value in values)


def strings(*values: str) -> bytes:
    return b"".join(value.encode("utf-8") + b"\0" for value in values)


@dataclass
class Node:
    name: str
    properties: list[tuple[str, bytes]] = field(default_factory=list)
    children: list["Node"] = field(default_factory=list)


def fdt(root: Node, *, version: int = 17,
        reservations: tuple[tuple[int, int], ...] = (),
        order: tuple[str, ...] = ("reservations", "structure", "strings"),
        slack: bytes = b"", trailing: bytes = b"") -> tuple[bytes, dict]:
    """Encode from first principles, recording offsets while emitting bytes."""
    names: dict[str, int] = {}
    names_data = bytearray()
    structure = bytearray()
    node_rows, property_rows = [], []

    def intern(name: str) -> int:
        if name not in names:
            names[name] = len(names_data)
            names_data.extend(name.encode("ascii") + b"\0")
        return names[name]

    def emit(node: Node, parent: str | None, depth: int) -> None:
        path = "/" if parent is None else (parent.rstrip("/") + "/" + node.name)
        start = len(structure)
        structure.extend(cells(BEGIN) + node.name.encode("ascii") + b"\0")
        structure.extend(b"\0" * (-len(structure) % 4))
        row = {"path": path, "parent_path": parent, "depth": depth,
               "name": node.name, "token_offset": start}
        node_rows.append(row)
        for name, value in node.properties:
            prop_at = len(structure)
            string_offset = intern(name)
            structure.extend(cells(PROP, len(value), string_offset))
            structure.extend(value)
            structure.extend(b"\0" * (-len(structure) % 4))
            property_rows.append({"path": path, "name": name,
                                  "token_offset": prop_at,
                                  "value_offset": prop_at + 12,
                                  "strings_relative_offset": string_offset,
                                  "length": len(value), "raw_hex": value.hex()})
        for child in node.children:
            emit(child, path, depth + 1)
        row["end_token_offset"] = len(structure)
        structure.extend(cells(END_NODE))

    emit(root, None, 0)
    structure.extend(cells(END))
    reserve_data = b"".join(struct.pack(">QQ", a, s) for a, s in reservations)
    reserve_data += struct.pack(">QQ", 0, 0)
    blocks = {"structure": bytes(structure), "strings": bytes(names_data),
              "reservations": reserve_data}
    header_bytes = 40 if version >= 17 else 36
    data = bytearray(header_bytes)
    offsets = {}
    for name in order:
        alignment = 8 if name == "reservations" else (4 if name == "structure" else 1)
        data.extend(b"\0" * (-len(data) % alignment))
        offsets[name] = len(data)
        data.extend(blocks[name])
        if name == "structure":
            data.extend(slack)
    total = len(data)
    header = [MAGIC, total, offsets["structure"], offsets["strings"],
              offsets["reservations"], version, 16, 0, len(names_data)]
    if version >= 17:
        header.append(len(structure))
    struct.pack_into(">" + "I" * len(header), data, 0, *header)
    data.extend(trailing)
    for row in node_rows:
        row["token_offset"] += offsets["structure"]
        row["end_token_offset"] += offsets["structure"]
    for row in property_rows:
        row["token_offset"] += offsets["structure"]
        row["value_offset"] += offsets["structure"]
        row["name_offset"] = offsets["strings"] + row.pop("strings_relative_offset")
    expectation = {
        "kind": "parsed",
        "header": {"version": version, "last_comp_version": 16,
                   "totalsize": total, "header_bytes": header_bytes,
                   "structure_offset": offsets["structure"],
                   "strings_offset": offsets["strings"],
                   "reservations_offset": offsets["reservations"],
                   "structure_bytes": len(structure), "strings_bytes": len(names_data)},
        "counts": {"nodes": len(node_rows), "properties": len(property_rows),
                   "max_depth": max(row["depth"] for row in node_rows),
                   "reservations": len(reservations)},
        "nodes": node_rows,
        "properties": property_rows,
        "reservations": [{"index": i, "offset": offsets["reservations"] + i * 16,
                          "address_hex": hex(a), "size_hex": hex(s)}
                         for i, (a, s) in enumerate(reservations)],
        "reservation_terminator_offset": offsets["reservations"] + 16 * len(reservations),
        "trailing_bytes": len(trailing), "trailing_hex": trailing.hex(),
        "semantics": {},
    }
    return bytes(data), expectation


def property_at(expectation: dict, path: str, name: str) -> dict:
    return next(row for row in expectation["properties"]
                if row["path"] == path and row["name"] == name)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scratch-root", type=Path)
    args = parser.parse_args()
    if args.scratch_root is None:
        scratch = Path(tempfile.mkdtemp(prefix="rea-devicetree-oracles-"))
    else:
        scratch = args.scratch_root.resolve()
        scratch.mkdir(parents=True, exist_ok=True)
        if any(scratch.iterdir()):
            raise SystemExit("--scratch-root must be empty; existing artifacts are not overwritten")
    files = []

    def add(name: str, produced: tuple[bytes, dict], *, purpose: str,
            semantics: dict | None = None, overrides: dict | None = None) -> None:
        blob, expected = produced
        if semantics is not None:
            expected["semantics"] = semantics
        path = scratch / name
        path.write_bytes(blob)
        if expected["kind"] == "parsed":
            # Independent offset/identity check: do not invoke the target parser.
            for prop in expected["properties"]:
                start = prop["value_offset"]
                assert blob[start:start + prop["length"]].hex() == prop["raw_hex"]
                assert struct.unpack_from(">III", blob, prop["token_offset"])[0:2] == (PROP, prop["length"])
                n = prop["name"].encode("ascii") + b"\0"
                assert blob[prop["name_offset"]:prop["name_offset"] + len(n)] == n
            for reservation in expected["reservations"]:
                a, s = struct.unpack_from(">QQ", blob, reservation["offset"])
                assert hex(a) == reservation["address_hex"] and hex(s) == reservation["size_hex"]
            assert blob[expected["reservation_terminator_offset"]:][:16] == bytes(16)
        files.append({"name": name, "path": str(path), "bytes": len(blob),
                      "sha256": hashlib.sha256(blob).hexdigest(), "hex": blob.hex(),
                      "purpose": purpose, "input_overrides": overrides or {}, "expected": expected})

    board = Node("", [("model", strings("Independent inert FDT board")),
                      ("compatible", strings("rea,oracle-v1", "simple-bus")),
                      ("#address-cells", cells(2)), ("#size-cells", cells(2))], [
        Node("aliases", [("serial0", strings("/soc/serial@1000"))]),
        Node("chosen", [("stdout-path", strings("serial0:115200n8"))]),
        Node("soc", [("#address-cells", cells(1)), ("#size-cells", cells(1)),
                      ("ranges", cells(0, 1, 0, 0x10000))], [
            Node("interrupt-controller", [("phandle", cells(1)),
                                          ("interrupt-controller", b""),
                                          ("#interrupt-cells", cells(1))]),
            Node("serial@1000", [("compatible", strings("ns16550a")),
                                 ("reg", cells(0x1000, 0x100)),
                                 ("interrupt-parent", cells(1)),
                                 ("interrupts", cells(3)), ("status", strings("disabled"))]),
        ]),
    ])
    board_semantics = {
        "reg": [{"path": "/soc/serial@1000", "address_cells": 1, "size_cells": 1,
                 "tuples": [{"address_hex": "0x1000", "size_hex": "0x100"}],
                 "address_domain": "parent-bus", "translation": "not-performed"}],
        "strings": [{"path": "/", "property": "compatible", "values": ["rea,oracle-v1", "simple-bus"]}],
        "aliases": [{"name": "serial0", "declared_path": "/soc/serial@1000", "target_path": "/soc/serial@1000"}],
        "references": [{"path": "/soc/serial@1000", "property": "interrupt-parent", "phandle": 1,
                        "target_path": "/soc/interrupt-controller"}],
        "do_not_derive": [{"path": "/soc/serial@1000", "property": "interrupts",
                           "reason": "Binding-specific interrupt specifiers are not generic phandle references."},
                          {"path": "/soc/serial@1000", "property": "status",
                           "reason": "A declaration is not evidence that hardware was observed or exercised."}],
    }
    add("board-v17.dtb", fdt(board), purpose="Baseline standard strings, aliases, registers and unambiguous single-cell phandle.", semantics=board_semantics)
    add("board-v16.dtb", fdt(board, version=16), purpose="FDT v16 compatibility with 36-byte header; independent same semantic tree.", semantics=board_semantics)
    add("reordered-v17.dtb", fdt(board, order=("strings", "reservations", "structure")),
        purpose="Compatible noncanonical block order; offsets, alignment and nonoverlap establish ownership.", semantics=board_semantics)
    add("slack-v16.dtb", fdt(board, version=16, slack=b"\xa5\x5a\xa5\x5a" * 5),
        purpose="FDT v16 has no size_dt_struct; do not treat free space after FDT_END as extra structure tokens.", semantics=board_semantics)
    add("trailing-artifact.dtb", fdt(board, trailing=b"REA-UNCLASSIFIED\0\xff"),
        purpose="File bytes after declared totalsize remain explicit unclassified artifact bytes.", semantics=board_semantics)

    trap = Node("", [("#address-cells", cells(1)), ("#size-cells", cells(0))], [
        Node("bus", [], [Node("device@100001234", [("reg", cells(1, 0x1234, 0x80))])])])
    add("noninherited-defaults.dtb", fdt(trap),
        purpose="Parent bus omits cells; root 1/0 must not leak into grandchild; defaults 2/1 yield one tuple.",
        semantics={"reg": [{"path": "/bus/device@100001234", "address_cells": 2, "size_cells": 1,
                             "tuples": [{"address_hex": "0x100001234", "size_hex": "0x80"}]}]})
    wide = Node("", [("#address-cells", cells(2)), ("#size-cells", cells(2))], [
        Node("memory@fedcba9876543210", [("device_type", strings("memory")),
                                         ("reg", cells(0xFEDCBA98, 0x76543210, 0x12345678, 0x9ABCDEF0))])])
    add("u64-reservations.dtb", fdt(wide, reservations=((0x1234567800000000, 0x1020304050607000),
                                                        (0x123456789ABC, 0))),
        purpose="Lossless 64-bit reg and reservation values; nonzero-address zero-size reservation is not terminator.",
        semantics={"reg": [{"path": "/memory@fedcba9876543210", "address_cells": 2, "size_cells": 2,
                             "tuples": [{"address_hex": "0xfedcba9876543210", "size_hex": "0x123456789abcdef0"}]}]})
    zero = Node("", [], [
        Node("address-only", [("#address-cells", cells(1)), ("#size-cells", cells(0))], [Node("cpu@3", [("reg", cells(3, 7))])]),
        Node("size-only", [("#address-cells", cells(0)), ("#size-cells", cells(1))], [Node("item", [("reg", cells(0x80))])]),
        Node("neither", [("#address-cells", cells(0)), ("#size-cells", cells(0))], [Node("item", [("reg", b"")])]),
    ])
    add("zero-cells.dtb", fdt(zero), purpose="Zero-width components are absent, distinct from numeric zero; zero+zero cannot define tuple cardinality.",
        semantics={"reg": [
            {"path": "/address-only/cpu@3", "address_cells": 1, "size_cells": 0,
             "tuples": [{"address_hex": "0x3", "size_hex": None}, {"address_hex": "0x7", "size_hex": None}]},
            {"path": "/size-only/item", "address_cells": 0, "size_cells": 1,
             "tuples": [{"address_hex": None, "size_hex": "0x80"}]}],
            "unknown_reg": [{"path": "/neither/item", "reason": "zero-cell tuple has no inferable cardinality"}]})
    add("five-address-cells.dtb", fdt(Node("", [("#address-cells", cells(5)), ("#size-cells", cells(1))], [
        Node("wide@100000002000000030000000400000005", [("reg", cells(1, 2, 3, 4, 5, 6))])])),
        purpose="No arbitrary four-cell address cap; generic unsigned concatenation remains exact.",
        semantics={"reg": [{"path": "/wide@100000002000000030000000400000005", "address_cells": 5, "size_cells": 1,
                             "tuples": [{"address_hex": "0x100000002000000030000000400000005", "size_hex": "0x6"}]}]})
    malformed_regs = Node("", [], [
        Node("bad-count", [("#address-cells", b"\x01"), ("#size-cells", cells(1))], [Node("item", [("reg", cells(0, 8, 16))])]),
        Node("bad-stride", [("#address-cells", cells(1)), ("#size-cells", cells(1))], [Node("item", [("reg", cells(8))])]),
        Node("byte-remainder", [("#address-cells", cells(1)), ("#size-cells", cells(1))], [Node("item", [("reg", b"\x01\x02\x03")])]),
    ])
    add("malformed-reg-preserves-raw.dtb", fdt(malformed_regs),
        purpose="Semantically malformed cell counts/strides retain raw properties and explicit unknown register derivations.",
        semantics={"unknown_reg": [{"path": "/bad-count/item", "reason": "parent address count has wrong width"},
                                   {"path": "/bad-stride/item", "reason": "incomplete tuple"},
                                   {"path": "/byte-remainder/item", "reason": "not a whole u32 cell array"}]})

    handles = Node("", [], [
        Node("canonical", [("phandle", cells(1))]),
        Node("legacy", [("linux,phandle", cells(2))]),
        Node("agree", [("phandle", cells(3)), ("linux,phandle", cells(3))]),
        Node("conflict", [("phandle", cells(7)), ("linux,phandle", cells(8))]),
        Node("duplicate-a", [("phandle", cells(9))]), Node("duplicate-b", [("phandle", cells(9))]),
        Node("zero", [("phandle", cells(0))]), Node("reserved", [("phandle", cells(0xFFFFFFFF))]),
        Node("malformed-standard", [("phandle", b"\x0a"), ("linux,phandle", cells(10))]),
    ] + [Node("ref-" + str(value), [("interrupt-parent", cells(value))])
         for value in (1, 2, 3, 7, 8, 9, 0, 0xFFFFFFFF, 10, 11)])
    add("phandle-identities.dtb", fdt(handles), purpose="Canonical/legacy precedence, malformed canonical, conflicts, duplicates and reserved libfdt IDs cannot become first-wins links.",
        semantics={"references": [{"path": "/ref-" + str(value), "property": "interrupt-parent", "phandle": value,
                                    "target_path": {1: "/canonical", 2: "/legacy", 3: "/agree"}.get(value)}
                                   for value in (1, 2, 3, 7, 8, 9, 0, 0xFFFFFFFF, 10, 11)],
                   "invalid_phandle_profile": "libfdt compatibility: valid IDs 1..0xfffffffe; DTSpec v0.4 does not itself clearly reserve endpoints"})
    opaque = bytes(range(256)) * 4 + b"\xff"
    raw_tree = Node("", [("model", strings("\ufeffBOM preserved")),
                          ("compatible", strings("vendor,first", "vendor,second")),
                          ("text-non-ascii", strings("Grüße")), ("empty", b""),
                          ("unterminated-text", b"looks textual"),
                          ("invalid-utf8", b"\xff\xfe\0"), ("big-opaque", opaque),
                          ("clocks", cells(1, 100, 2)), ("arbitrary-u32", cells(7))])
    add("lossless-properties.dtb", fdt(raw_tree), purpose="Full >256-byte raw evidence, empty values, UTF8 BOM identity, invalid/unterminated strings and binding-specific arrays.",
        semantics={"string_candidates": [{"path": "/", "property": "model", "values": ["\ufeffBOM preserved"]},
                                          {"path": "/", "property": "text-non-ascii", "values": ["Grüße"]}],
                   "strings": [{"path": "/", "property": "compatible", "values": ["vendor,first", "vendor,second"]}],
                   "do_not_derive": [{"path": "/", "property": "clocks", "reason": "No binding-cell schema supplied; do not identify every cell as a phandle."},
                                      {"path": "/", "property": "arbitrary-u32", "reason": "Unknown property type cannot become a reference from byte width alone."},
                                      {"path": "/", "property": "invalid-utf8", "reason": "No replacement-character string decoding."},
                                      {"path": "/", "property": "unterminated-text", "reason": "No terminal NUL; not a DTSpec string."}]})
    aliases = Node("", [], [Node("target"), Node("aliases", [
        ("good0", strings("/target")), ("missing0", strings("/missing")),
        ("relative0", strings("target")), ("multiple0", strings("/target", "/missing")),
        ("unterminated0", b"/target")])])
    add("alias-unknowns.dtb", fdt(aliases), purpose="Aliases are exactly one full path string and must resolve existing nodes; malformed declarations retain raw facts.",
        semantics={"aliases": [{"name": "good0", "declared_path": "/target", "target_path": "/target"},
                               {"name": "missing0", "declared_path": "/missing", "target_path": None}],
                   "unresolved_aliases": ["relative0", "multiple0", "unterminated0"]})

    deep = Node("leaf", [("model", strings("deep bottom"))])
    for i in reversed(range(96)):
        deep = Node("n" + str(i), [], [deep])
    add("deep-97.dtb", fdt(Node("", [], [deep])), purpose="Depth97 exceeds previous hidden64 boundary with explicit caller budget.", overrides={"max_depth": 100, "max_nodes": 128})
    add("many-nodes-8201.dtb", fdt(Node("", [], [Node("n" + str(i)) for i in range(8200)])),
        purpose="8201 nodes exceed previous hidden8192 boundary with explicit caller admission.", overrides={"max_nodes": 8300})
    add("many-properties-4100.dtb", fdt(Node("", [("property-" + str(i), cells(i)) for i in range(4100)])),
        purpose="4100 properties establish caller budget, rather than a hidden per-node property cap.", overrides={"max_properties": 4200})
    many_reservations = tuple((0x100000000 + i * 0x1000, 0x100) for i in range(257))
    add("many-reservations-257.dtb", fdt(Node(""), reservations=many_reservations),
        purpose="257 reservation facts are admitted by caller limit; no fixed256-entry summary cap.", overrides={"max_reservations": 300})

    def damaged(name: str, blob: bytes, reason: str) -> None:
        add(name, (blob, {"kind": "malformed", "reason": reason}), purpose=reason)

    seed, seed_expected = fdt(Node("", [("model", strings("negative seed"))], [Node("child")]))
    offset = seed_expected["header"]["structure_offset"]
    bad = bytearray(seed); struct.pack_into(">I", bad, offset, 0xDEADBEEF)
    damaged("bad-token.dtb", bytes(bad), "Unknown structure token must fail, not produce complete evidence.")
    bad = bytearray(seed); struct.pack_into(">I", bad, 12, offset)
    damaged("overlapping-blocks.dtb", bytes(bad), "Declared strings and structure ranges overlap.")
    duplicate, _ = fdt(Node("", [("model", strings("one")), ("model", strings("two"))]))
    damaged("duplicate-property.dtb", duplicate, "Duplicate property names within one node cannot be silently first/last-wins.")
    prop = property_at(seed_expected, "/", "model")
    bad = bytearray(seed); struct.pack_into(">I", bad, prop["token_offset"] + 4, 0xFFFFFFFF)
    damaged("property-overrun.dtb", bytes(bad), "Property declares bytes beyond its owning structure block.")
    bad = bytearray(seed); struct.pack_into(">I", bad, prop["token_offset"] + 8, 0xFFFFFFFF)
    damaged("property-name-offset.dtb", bytes(bad), "Property name offset escapes the strings block.")
    bad = bytearray(seed); struct.pack_into(">I", bad, 4, len(seed) + 1)
    damaged("totalsize-overrun.dtb", bytes(bad), "Declared totalsize exceeds actual file bytes.")
    bad = bytearray(seed); struct.pack_into(">I", bad, 8, offset + 1)
    damaged("structure-misaligned.dtb", bytes(bad), "Structure block offset violates four-byte alignment.")
    bad = bytearray(seed); struct.pack_into(">I", bad, 16, seed_expected["header"]["reservations_offset"] + 4)
    damaged("reservations-misaligned.dtb", bytes(bad), "Reservation map offset violates eight-byte alignment.")
    bad = bytearray(seed); struct.pack_into(">I", bad, offset + seed_expected["header"]["structure_bytes"] - 4, NOP)
    damaged("missing-fdt-end.dtb", bytes(bad), "Structure range ends without FDT_END.")
    bad = bytearray(seed); struct.pack_into(">I", bad, 36, seed_expected["header"]["structure_bytes"] - 4)
    damaged("short-structure-size.dtb", bytes(bad), "Declared v17 structure size excludes final FDT_END.")
    bad = bytearray(seed); terminator = seed_expected["reservation_terminator_offset"]
    struct.pack_into(">QQ", bad, terminator, 1, 1)
    damaged("missing-reservation-terminator.dtb", bytes(bad), "Reservation map reaches the next owned block before (0,0) terminator.")
    bad = bytearray(seed); struct.pack_into(">I", bad, 24, 18)
    damaged("incompatible-version.dtb", bytes(bad), "Header claims unsupported later minimum compatibility.")
    bad = bytearray(seed); struct.pack_into(">I", bad, 20, 15)
    damaged("unsupported-v15.dtb", bytes(bad), "Unsupported v15 wire layout cannot be treated as v16/v17.")

    # Make a post-child property by moving the already encoded root property.
    pstart, pend = prop["token_offset"], prop["value_offset"] + prop["length"]
    pend += -pend % 4
    root_end = seed_expected["nodes"][0]["end_token_offset"]
    bad = seed[:pstart] + seed[pend:root_end] + seed[pstart:pend] + seed[root_end:]
    damaged("property-after-child.dtb", bad, "A node property follows a child node, contrary to FDT structural ordering.")

    # A real producer golden is conditional only on a pre-existing tool.
    dtc = shutil.which("dtc")
    if dtc is None:
        dtc = next((str(p) for p in (Path("/opt/homebrew/bin/dtc"), Path("/usr/local/bin/dtc"), Path("/usr/bin/dtc"))
                    if p.is_file() and p.stat().st_mode & 0o111), None)
    producer = {"tool": "dtc", "status": "skipped", "reason": "not installed on PATH or standard executable paths",
                "installed_or_upgraded": False, "source": "producer.dts", "target_executed": False}
    if dtc is not None:
        version = subprocess.run([dtc, "--version"], capture_output=True, text=True, check=True)
        artifact = scratch / "dtc-produced-v17.dtb"
        result = subprocess.run([dtc, "-I", "dts", "-O", "dtb", "-V", "17", "-o", str(artifact), str(OUT / "producer.dts")],
                                capture_output=True, text=True, check=True)
        blob = artifact.read_bytes()
        producer.update({"status": "passed", "reason": None, "executable": dtc,
                         "version": version.stdout.strip(), "stderr": result.stderr,
                         "path": str(artifact), "bytes": len(blob), "sha256": hashlib.sha256(blob).hexdigest(),
                         "hex": blob.hex(),
                         "expected": {"nodes": 6, "properties": 16, "reservation_count": 1,
                                      "serial_reg_address_hex": "0x1000", "serial_reg_size_hex": "0x100",
                                      "serial_interrupt_parent_path": "/soc/interrupt-controller"}})
    (OUT / "producer-receipt.json").write_text(json.dumps(producer, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    receipt = {"builder": "build_fixtures.py", "schema_version": 1, "scratch_root": str(scratch),
               "target_executed": False, "production_modules_imported": False,
               "external_producer": "producer-receipt.json",
               "sources": [
                   {"id": "DTSpec-v0.4-ch2", "url": SPEC + "chapter2-devicetree-basics.rst",
                    "summary": "Immediate-parent cell counts default to 2/1 and are noninherited. Size count zero omits reg length. Reg addresses belong to the parent bus. Phandles are unique; legacy fallback applies when canonical property is absent. Strings are printable and NUL terminated."},
                   {"id": "DTSpec-v0.4-ch3", "url": SPEC + "chapter3-devicenodes.rst",
                    "summary": "Aliases are root alias properties holding full node paths; stdout-path may name an alias with colon-delimited options."},
                   {"id": "DTSpec-v0.4-ch5", "url": SPEC + "chapter5-flattened-format.rst",
                    "summary": "Reservations use aligned BE uint64 address/size pairs terminated by (0,0). Header offsets delimit blocks, totalsize includes free space, and v17 FDT_END ends exactly at size_dt_struct. Recommended block order is not a mandatory order."},
                   {"id": "dtc-v1.7.2-libfdt-compatibility-profile", "url": "https://raw.githubusercontent.com/dgibson/dtc/v1.7.2/libfdt/libfdt.h",
                    "summary": "FDT_MAX_PHANDLE is 0xfffffffe; this study excludes 0 and 0xffffffff as compatibility profile, separately from normative DTSpec v0.4 claims."},
                   {"id": "DTSpec-open-issue-18", "url": "https://github.com/devicetree-org/devicetree-specification/issues/18",
                    "summary": "Tracks that reserved phandle endpoint values were not explicitly specified."}],
               "coverage_limits": ["Independent encoder does not establish dtc conformance when dtc is unavailable.",
                                   "Synthetic inert files establish static decoding, never physical hardware behavior.",
                                   "Binding arrays, bus translation, overlays and live-device state remain out of scope.",
                                   "UTF8 string candidates are a derived display interpretation; bytes remain authoritative."],
               "files": files}
    (OUT / "fixture-receipt.json").write_text(json.dumps(receipt, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({"scratch_root": str(scratch), "files": len(files),
                      "parsed": sum(row["expected"]["kind"] == "parsed" for row in files),
                      "malformed": sum(row["expected"]["kind"] == "malformed" for row in files),
                      "binary_bytes": sum(row["bytes"] for row in files), "dtc": producer["status"]}))


if __name__ == "__main__":
    main()
