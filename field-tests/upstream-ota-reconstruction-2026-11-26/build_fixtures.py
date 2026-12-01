"""Independent OTA-v2 byte fixtures and hand-specified partition image oracles.

No production TypeScript parser/reconstructor is imported. Inputs remain inert
files in owned scratch; only UTF-8 source/hex/hash receipts belong in Git.
"""
from pathlib import Path
import hashlib
import json
import struct
import tempfile

OUT = Path(__file__).resolve().parent
SCRATCH = Path(tempfile.mkdtemp(prefix="rea-ota-reconstruction-fixtures-"))
BLOCK = 4096
NAME = "\ufeff../same-name".encode("utf8")
ROWS = []


def sha(data):
    return hashlib.sha256(data).hexdigest()


def varint(value):
    assert 0 <= value < 1 << 64
    result = bytearray()
    while value >= 128:
        result.append((value & 127) | 128)
        value >>= 7
    result.append(value)
    return bytes(result)


def scalar(field, value):
    return varint(field << 3) + varint(value)


def message(field, data):
    return varint((field << 3) | 2) + varint(len(data)) + data


def extent(start, count):
    return (b"" if start is None else scalar(1, start)) + scalar(2, count)


def replace(data, extents, **extra):
    return {"type": 0, "data": data, "dst": extents, **extra}


def zero(extents, **extra):
    return {"type": 6, "dst": extents, **extra}


def part(size, operations, expected=None, **extra):
    return {"size": size, "operations": operations, "expected": expected, "name": NAME, **extra}


def build_payload(partitions, minor=9):
    blob = bytearray()
    partition_fields = []
    parsed_ops = []
    for pindex, partition in enumerate(partitions):
        raw_ops = []
        plans = []
        for index, operation in enumerate(partition["operations"]):
            wire = scalar(1, operation["type"])
            data = operation.get("data")
            offset = operation.get("data_offset", len(blob) if data is not None else None)
            length = operation.get("data_length", len(data) if data is not None else None)
            if data is not None:
                blob.extend(data)
            if offset is not None:
                wire += scalar(2, offset)
            if length is not None:
                wire += scalar(3, length)
            for start, count in operation.get("src", []):
                wire += message(4, extent(start, count))
            if "src_length" in operation:
                wire += scalar(5, operation["src_length"])
            for start, count in operation.get("dst", []):
                wire += message(6, extent(start, count))
            if "dst_length" in operation:
                wire += scalar(7, operation["dst_length"])
            data_hash = operation.get("data_hash", hashlib.sha256(data).digest() if data is not None else None)
            if data_hash is not None:
                wire += message(8, data_hash)
            if "src_hash" in operation:
                wire += message(9, operation["src_hash"])
            raw_ops.append(message(8, wire))
            plans.append({"operation_index": index, "type_code": operation["type"],
                          "data_offset": offset, "data_length": length, "dst": operation.get("dst", [])})
        info = b""
        if partition["size"] is not None:
            info += scalar(1, partition["size"])
        declared_hash = partition.get("partition_hash")
        if declared_hash is None and partition["expected"] is not None:
            declared_hash = hashlib.sha256(partition["expected"]).digest()
        if declared_hash is not None:
            info += message(2, declared_hash)
        # Old-image declarations make the header genuinely delta-like; REPLACE/
        # ZERO selected operations do not read those source bytes or hashes.
        old = scalar(1, max(1, partition["size"] or BLOCK)) + message(2, bytes(32))
        raw = message(1, partition["name"]) + scalar(2, 0) + message(6, old)
        if info:
            raw += message(7, info)
        raw += b"".join(raw_ops)
        partition_fields.append(message(13, raw))
        parsed_ops.append(plans)
    manifest = scalar(3, BLOCK) + scalar(12, minor) + b"".join(partition_fields)
    header = struct.pack(">4sQQI", b"CrAU", 2, len(manifest), 0)
    blob_offset = len(header) + len(manifest)
    carrier = header + manifest + bytes(blob)
    regions = {
        "header.bin": {"offset": 0, "hex": header.hex()},
        "manifest.pb": {"offset": len(header), "hex": manifest.hex()},
        "metadata-signatures.pb": {"offset": None, "hex": ""},
    }
    for pindex, plans in enumerate(parsed_ops):
        for op in plans:
            path = f"partitions/{pindex:04}/operation-{op['operation_index']:06}.bin"
            start = blob_offset + (op["data_offset"] or 0)
            length = op["data_length"] or 0
            observed = carrier[start:min(len(carrier), start + length)] if start < len(carrier) else b""
            regions[path] = {"offset": start if observed else None, "hex": observed.hex()}
    return carrier, regions, blob_offset, parsed_ops


def expected_write_map(partition, plans, blob_offset):
    """Map actual supplied writes; no padding or gap bytes are manufactured."""
    result = []
    size = partition["size"]
    for op in plans:
        cursor = 0
        for extent_index, (start, count) in enumerate(op["dst"]):
            if count == 0:
                continue
            offset = start * BLOCK
            logical = min(count * BLOCK, size - offset)
            result.append({"operation_index": op["operation_index"], "extent_index": extent_index,
                           "type_code": op["type_code"], "destination_offset": offset,
                           "length": logical,
                           "carrier_offset": None if op["type_code"] == 6 else blob_offset + (op["data_offset"] or 0) + cursor,
                           "declared_extent_bytes": count * BLOCK})
            cursor += count * BLOCK
    return result


def save(name, partitions, selected=0, refusal=None, integrity_failure=None, notes=None):
    carrier, regions, blob_offset, plans = build_payload(partitions)
    selected_part = partitions[selected]
    expected = selected_part["expected"]
    image = None
    writes = []
    if refusal is None:
        assert expected is not None
        assert len(expected) == selected_part["size"]
        image = {"path": f"reconstructed/partition-{selected:04}.img", "offset": None,
                 "bytes": len(expected), "sha256": sha(expected), "hex": expected.hex()}
        writes = expected_write_map(selected_part, plans[selected], blob_offset)
        # Independent cross-check of the hand-authored expected final bytes.
        observed = bytearray(len(expected))
        coverage = bytearray(len(expected))
        for write in writes:
            at, length = write["destination_offset"], write["length"]
            source = write["carrier_offset"]
            value = bytes(length) if source is None else carrier[source:source + length]
            assert len(value) == length
            observed[at:at + length] = value
            coverage[at:at + length] = bytes([1]) * length
        assert bytes(observed) == expected
        assert all(coverage)
    path = SCRATCH / name
    path.write_bytes(carrier)
    expectation = {"format": "android-ota-payload", "partition_index": selected,
                   "selection": {"android_ota_partition_index": selected},
                   "partition_count": len(partitions), "selected_name_utf8": selected_part["name"].decode("utf8"),
                   "selected_name_hex": selected_part["name"].hex(),
                   "regions": regions, "reconstructed_region": image, "expected_writes": writes,
                   "blob_offset": blob_offset, "implicit_padding_allowed": False,
                   "device_or_producer_acceptance_established": False}
    if refusal is not None:
        expectation["refusal"] = refusal
    if integrity_failure is not None:
        expectation["integrity_failure"] = integrity_failure
    if notes:
        expectation["notes"] = notes
    ROWS.append({"name": name, "path": str(path), "bytes": len(carrier), "sha256": sha(carrier),
                 "hex": carrier.hex(), "expect": expectation})


A = b"A" * BLOCK
B = b"B" * BLOCK
C = b"C" * BLOCK
Z = bytes(BLOCK)
# Data follows extent order, not ascending physical partition addresses. The
# duplicate odd names deliberately cannot select or name filesystem outputs.
main = [part(3 * BLOCK, [replace(A + B, [(2, 1), (0, 1)], src=[(99, 1)], src_hash=bytes(32)), zero([(1, 1)])], B + Z + A),
        part(BLOCK, [replace(C, [(0, 1)])], C)]
save("full.bin", main)
save("second-index.bin", main, selected=1)
save("overlap.bin", [part(2 * BLOCK, [replace(A + B, [(0, 2)]), replace(C, [(0, 1)]), zero([(1, 1)])], C + Z)])
save("within-operation-overlap.bin", [part(2 * BLOCK, [replace(A + B + C, [(0, 1), (0, 1), (1, 1)])], B + C)])
save("clipped-tail-before-next-extent.bin", [part(BLOCK + 3, [replace(b"XYZ" + b"\xa5" * (BLOCK - 3) + A, [(1, 1), (0, 1)])], A + b"XYZ")],
     notes="Declared-size analytical clipping; supplied nonzero bytes outside logical size are skipped before the next extent. AOSP producer normally requires block-aligned images.")
save("clipped-logical-tail.bin", [part(BLOCK + 3, [replace(A + b"XYZ", [(0, 2)])], A + b"XYZ")],
     notes="Every logical output byte is supplied; unavailable bytes lie only beyond the declared logical partition size. No zero padding is inferred.")
save("empty.bin", [part(0, [], b"")], notes="Vacuously complete zero-byte analytical image; no claim that AOSP producer accepts an empty partition.")
save("bad-partition-hash.bin", [part(BLOCK, [replace(A, [(0, 1)])], A, partition_hash=bytes(32))], integrity_failure="partition")
save("bad-operation-hash.bin", [part(BLOCK, [replace(A, [(0, 1)], data_hash=bytes(32))], A)], integrity_failure="operation")
save("unverified-short-partition-hash.bin", [part(BLOCK, [replace(A, [(0, 1)])], A, partition_hash=b"\x01\x02")],
     notes="The declared partition hash has no invented SHA-256 verification; the observed reconstructed SHA-256 is still recorded.")
save("short-replace.bin", [part(BLOCK, [replace(b"DATA", [(0, 1)])], None, partition_hash=hashlib.sha256(b"DATA" + bytes(BLOCK - 4)).digest())], refusal="short-replace-data",
     notes="The proto introductory padding comment does not establish current consumer zero-fill. Remaining logical bytes are unknown, even if a declared hash would match invented padding.")
save("uncovered-gap.bin", [part(3 * BLOCK, [replace(A, [(0, 1)]), zero([(2, 1)])], None, partition_hash=hashlib.sha256(A + Z + Z).digest())], refusal="uncovered-output")
save("missing-size.bin", [part(None, [replace(A, [(0, 1)])], None, partition_hash=bytes(32))], refusal="missing-partition-size")
save("missing-extents.bin", [part(BLOCK, [replace(A, [])], None)], refusal="uncovered-output")
save("source-operation.bin", [part(BLOCK, [{"type": 4, "src": [(0, 1)], "dst": [(0, 1)]}], None)], refusal="source-operation")
save("compressed-operation.bin", [part(BLOCK, [{"type": 8, "data": b"NOT-XZ", "dst": [(0, 1)]}], None)], refusal="compressed-operation")
save("unknown-operation.bin", [part(BLOCK, [{"type": 14, "data": b"UNKNOWN", "dst": [(0, 1)]}], None)], refusal="unknown-operation")
save("discard-operation.bin", [part(BLOCK, [{"type": 7, "dst": [(0, 1)]}], None)], refusal="discard-operation")
save("truncated-data.bin", [part(BLOCK, [replace(A[:-1], [(0, 1)], data_length=BLOCK, data_hash=hashlib.sha256(A).digest())], None)], refusal="truncated-operation-data")
save("huge-size.bin", [part((1 << 53) + 1, [zero([(0, 1)])], None)], refusal="output-admission")
save("huge-extent.bin", [part(BLOCK, [zero([((1 << 53) + 3, 1)])], None)], refusal="extent-outside-output")
save("sparse-destination.bin", [part(BLOCK, [zero([((1 << 64) - 1, 1)])], None)], refusal="sparse-destination")
save("zero-explicit-offset.bin", [part(BLOCK, [zero([(0, 1)], data_offset=0)], None)], refusal="zero-has-data-offset")
save("zero-explicit-length.bin", [part(BLOCK, [zero([(0, 1)], data_length=0)], None)], refusal="zero-has-data-length")
save("excess-operation-data.bin", [part(BLOCK, [replace(A + b"!", [(0, 1)])], None)], refusal="data-longer-than-extents")
save("extent-beyond-final-block.bin", [part(BLOCK + 3, [replace(A + B + C, [(0, 3)])], None)], refusal="extent-outside-output")

references = [
    {"file": "update_metadata.proto", "blob": "6d16da40e53720078b2e4f3689dbb296eb325bee", "url": "https://android.googlesource.com/platform/system/update_engine/+/refs/heads/main/update_metadata.proto"},
    {"file": "payload_consumer/install_operation_executor.cc", "blob": "73ca879082cdf50374aa9d9603f96a28c6091f2e", "url": "https://android.googlesource.com/platform/system/update_engine/+/refs/heads/main/payload_consumer/install_operation_executor.cc"},
    {"file": "payload_consumer/extent_writer.cc", "blob": "c5776ec6c1f5ea2186ceb0065e5a1a27907087f5", "url": "https://android.googlesource.com/platform/system/update_engine/+/refs/heads/main/payload_consumer/extent_writer.cc"},
    {"file": "payload_consumer/extent_writer.h", "blob": "5a4e3eed259e3520bd19931e5ed05f20970728df", "url": "https://android.googlesource.com/platform/system/update_engine/+/refs/heads/main/payload_consumer/extent_writer.h"},
    {"file": "payload_generator/full_update_generator.cc", "blob": "5362525d73be230b63672b67d5a148388a5019e8", "url": "https://android.googlesource.com/platform/system/update_engine/+/refs/heads/main/payload_generator/full_update_generator.cc"},
    {"file": "payload_generator/payload_generation_config.cc", "blob": "20c5e042967ea0831ee792706b1aa675bae916ad", "url": "https://android.googlesource.com/platform/system/update_engine/+/refs/heads/main/payload_generator/payload_generation_config.cc"},
]
receipt = {"version": 1, "target_executed": False, "builder": "build_fixtures.py", "scratch_root": str(SCRATCH),
           "block_size": BLOCK, "references": references, "files": ROWS}
(OUT / "fixture-receipt.json").write_text(json.dumps(receipt, indent=2) + "\n")
print(json.dumps({"files": len(ROWS), "reconstructable": sum("refusal" not in r["expect"] for r in ROWS),
                  "scratch_root": str(SCRATCH)}))
