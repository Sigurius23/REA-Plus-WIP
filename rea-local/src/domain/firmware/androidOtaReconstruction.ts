// Selectively adapted from audited upstream REA f7849cad3fe3bffb207b4dc30f34394978c20297.
import { constants as bufferConstants } from "node:buffer";
import { createHash } from "node:crypto";
import { err, ok, type Result } from "../result.js";
import type { AndroidOtaPayloadMetadata } from "./androidOtaMetadata.js";
import type { AndroidOtaReconstructedPartitionMetadata } from "./androidOtaReconstructionMetadata.js";
import type { RegionDecodeFailure } from "./regionDecoder.js";
export interface AndroidOtaReconstructedPartition {
  readonly bytes: Uint8Array;
  readonly metadata: AndroidOtaReconstructedPartitionMetadata;
  readonly integrityFailures: readonly string[];
  readonly costs: {
    readonly metadataBytes: number;
    readonly elements: number;
    readonly hashBytes: number;
  };
}
type Write = AndroidOtaReconstructedPartitionMetadata["writes"][number];
class ReconstructionFailure extends Error {
  constructor(readonly failure: RegionDecodeFailure) {
    super(failure.message);
  }
}
function fail(
  kind: RegionDecodeFailure["kind"],
  message: string,
  boundary?: RegionDecodeFailure["boundary"],
): never {
  throw new ReconstructionFailure({
    kind,
    message,
    ...(boundary === undefined ? {} : { boundary }),
  });
}
const exact = (value: string | null, label: string): bigint => {
  if (value === null)
    return fail("unsupported", `Android OTA reconstruction requires ${label}`);
  if (!/^(?:0|[1-9][0-9]*)$/u.test(value))
    return fail(
      "format",
      `Android OTA ${label} is not an unsigned decimal declaration`,
    );
  return BigInt(value);
};
const ASSUMPTIONS = [
  "This is a derived logical image under the selected manifest's REPLACE/ZERO operations, not observed device or physical-partition behavior.",
  "Operations apply in manifest order; later writes replace earlier bytes. Every logical image byte must be covered by a declared supported write.",
  "REPLACE consumes supplied bytes at the full extent-stream cursor. Missing logical bytes are refused; no implicit zero padding is invented.",
  "Only a final physical block's suffix beyond the declared logical image is clipped; supplied but unused operation bytes are reported. This offline logical clipping does not establish producer-valid or physically writable partial-block OTA partitions.",
  "Source declarations on REPLACE/ZERO are not read or authenticated. Payload/metadata signatures, trusted keys, postinstall, rollback and update acceptance are not verified.",
];
/**
 * Source policy: AOSP install_operation_executor.cc blob 73ca879082cdf50374aa9d9603f96a28c6091f2e,
 * extent_writer.cc c5776ec6c1f5ea2186ceb0065e5a1a27907087f5: REPLACE writes exactly data_length;
 * it does not implement the introductory proto comment's implied automatic zero padding.
 */
export function reconstructAndroidOtaPartition(
  bytes: Uint8Array,
  payload: AndroidOtaPayloadMetadata,
  partitionIndex: number,
  capacity: {
    maxOutputBytes: number;
    maxHashBytes: number;
    maxMetadataBytes: number;
    maxElements: number;
  },
  signal?: AbortSignal,
): Result<AndroidOtaReconstructedPartition, RegionDecodeFailure> {
  try {
    signal?.throwIfAborted();
    if (Object.values(capacity).some((n) => !Number.isSafeInteger(n) || n < 0))
      return err({
        kind: "format",
        message:
          "Android OTA reconstruction budgets must be nonnegative safe integers",
      });
    if (!Number.isSafeInteger(partitionIndex) || partitionIndex < 0)
      return err({
        kind: "format",
        message:
          "Android OTA partition index must be a nonnegative safe integer",
      });
    const partition = payload.partitions[partitionIndex];
    if (partition === undefined)
      return err({
        kind: "unsupported",
        message: `Android OTA partition index ${String(partitionIndex)} is unavailable; manifest declares ${String(payload.partitions.length)} partitions`,
      });
    const size = exact(
      partition.new_partition_info?.size ?? null,
      "new_partition_info.size",
    );
    if (size > BigInt(capacity.maxOutputBytes))
      return err({
        kind: "limit",
        boundary: "capacity",
        message: `Android OTA selected partition has ${String(size)} output bytes, exceeding max_firmware_output_bytes=${String(capacity.maxOutputBytes)}`,
      });
    if (size > BigInt(bufferConstants.MAX_LENGTH))
      return err({
        kind: "limit",
        boundary: "capacity",
        message: `Android OTA output exceeds this host's Buffer limit (${String(bufferConstants.MAX_LENGTH)} bytes)`,
        remediationAction:
          "Use a host that can represent the declared image, or omit partition reconstruction to inspect stored blobs. Raising caller budgets cannot raise the host Buffer limit.",
      });
    if (
      !Number.isSafeInteger(payload.block_size) ||
      payload.block_size < 1 ||
      !Number.isSafeInteger(payload.blob_offset) ||
      payload.blob_offset < 0
    )
      return err({
        kind: "format",
        message:
          "Android OTA block size/blob offset is not a safe supported value",
      });
    const block = BigInt(payload.block_size),
      outputSize = Number(size),
      roundedSize = ((size + block - 1n) / block) * block;
    let metadataBytes = 0,
      elements = 0;
    const metadata = (n: number) => {
      if (
        !Number.isSafeInteger(n) ||
        n < 0 ||
        n > capacity.maxMetadataBytes - metadataBytes
      )
        fail(
          "limit",
          `Android OTA reconstruction exceeds remaining max_firmware_metadata_bytes=${String(capacity.maxMetadataBytes)}`,
          "capacity",
        );
      metadataBytes += n;
    };
    const element = () => {
      signal?.throwIfAborted();
      if (elements >= capacity.maxElements)
        fail(
          "limit",
          `Android OTA reconstruction exceeds remaining max_firmware_elements=${String(capacity.maxElements)}`,
          "capacity",
        );
      elements++;
      metadata(1024);
    };
    metadata(
      4096 +
        partition.name.bytes_hex.length * 4 +
        (partition.name.value?.length ?? 0) * 4,
    );
    element();
    const writes: Write[] = [],
      coverage: Write[] = [],
      operations: AndroidOtaReconstructedPartitionMetadata["operations"] = [];
    let totalWrites = 0n,
      replaceOperations = 0,
      zeroOperations = 0;
    for (const operation of partition.operations) {
      element();
      if (operation.type_code !== 0 && operation.type_code !== 6)
        fail(
          "unsupported",
          `Android OTA partition ${String(partitionIndex)} operation ${String(operation.index)} uses unsupported type ${String(operation.type_code)} (${operation.type_name ?? "unknown"}); only source-independent REPLACE/ZERO reconstruction is supported`,
        );
      const type = operation.type_code;
      if (
        type === 6 &&
        (operation.data_offset !== null || operation.data_length !== null)
      )
        fail(
          "format",
          `Android OTA ZERO operation ${String(operation.index)} declares data_offset/data_length; even explicit zero is forbidden`,
        );
      const dataOffset =
        type === 0
          ? exact(
              operation.data_offset,
              `REPLACE operation ${String(operation.index)} data_offset`,
            )
          : 0n;
      const dataLength =
        type === 0
          ? exact(
              operation.data_length,
              `REPLACE operation ${String(operation.index)} data_length`,
            )
          : 0n;
      const dataStart = BigInt(payload.blob_offset) + dataOffset;
      if (
        type === 0 &&
        (dataStart > BigInt(bytes.length) ||
          dataLength > BigInt(bytes.length) - dataStart)
      )
        fail(
          "unsupported",
          `Android OTA REPLACE operation ${String(operation.index)} declared data range is not fully stored in the carrier`,
        );
      let cursor = 0n,
        requiredDataEnd = 0n,
        applied = 0n;
      for (
        let extentIndex = 0;
        extentIndex < operation.dst_extents.length;
        extentIndex++
      ) {
        element();
        const extent = operation.dst_extents[extentIndex]!;
        const startBlock = exact(
            extent.start_block,
            `operation ${String(operation.index)} destination start_block`,
          ),
          blocks = exact(
            extent.num_blocks,
            `operation ${String(operation.index)} destination num_blocks`,
          );
        if (startBlock === 0xffff_ffff_ffff_ffffn || extent.sparse_hole)
          fail(
            "unsupported",
            `Android OTA operation ${String(operation.index)} has a sparse-hole destination extent`,
          );
        const start = startBlock * block,
          physicalLength = blocks * block;
        if (
          physicalLength > 0n &&
          (start >= size || start + physicalLength > roundedSize)
        )
          fail(
            "format",
            `Android OTA operation ${String(operation.index)} destination extent overruns the declared logical partition and final block`,
          );
        const length =
          physicalLength === 0n
            ? 0n
            : physicalLength < size - start
              ? physicalLength
              : size - start;
        const sourceEnd = cursor + length;
        if (type === 0 && length > 0n && sourceEnd > requiredDataEnd)
          requiredDataEnd = sourceEnd;
        const sourceStart = dataStart + cursor;
        const row: Write = {
          operation_index: operation.index,
          extent_index: extentIndex,
          type_code: type,
          destination_start_block: startBlock.toString(),
          destination_num_blocks: blocks.toString(),
          destination_offset:
            start <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(start) : null,
          length: Number(length),
          source_offset:
            type === 0 && sourceStart <= BigInt(bytes.length)
              ? Number(sourceStart)
              : null,
          source_length: type === 0 ? Number(length) : 0,
          extent_stream_offset: type === 0 ? cursor.toString() : null,
          clipped_block_bytes: Number(physicalLength - length),
        };
        writes.push(row);
        if (length > 0n) coverage.push(row);
        cursor += physicalLength;
        applied += length;
        totalWrites += length;
        if (size * 2n + totalWrites > BigInt(capacity.maxHashBytes))
          fail(
            "limit",
            `Android OTA reconstruction exceeds remaining max_firmware_hash_bytes=${String(capacity.maxHashBytes)} before write/output allocation`,
            "cpu",
          );
      }
      if (type === 0 && dataLength < requiredDataEnd)
        fail(
          "unsupported",
          `Android OTA REPLACE operation ${String(operation.index)} has insufficient data for logical destination bytes; implicit zero padding is not supported`,
        );
      if (type === 0 && dataLength > cursor)
        fail(
          "format",
          `Android OTA REPLACE operation ${String(operation.index)} has more data than its destination extent stream`,
        );
      operations.push({
        operation_index: operation.index,
        type_code: type,
        type_name: type === 0 ? "REPLACE" : "ZERO",
        data_offset: operation.data_offset,
        data_length: operation.data_length,
        applied_bytes: Number(applied),
        ignored_data_bytes: type === 0 ? Number(dataLength - applied) : 0,
      });
      if (type === 0) replaceOperations++;
      else zeroOperations++;
    }
    const sortWork =
      BigInt(coverage.length) *
      BigInt(Math.ceil(Math.log2(Math.max(2, coverage.length)))) *
      16n;
    // Charge output initialization, every ordered write, final SHA-256, and coverage planning before allocation/work.
    const hashBytes = size * 2n + totalWrites + sortWork;
    if (hashBytes > BigInt(capacity.maxHashBytes))
      return err({
        kind: "limit",
        boundary: "cpu",
        message: `Android OTA reconstruction needs ${String(hashBytes)} byte-work units, exceeding remaining max_firmware_hash_bytes=${String(capacity.maxHashBytes)}`,
      });
    coverage.sort((a, b) => a.destination_offset! - b.destination_offset!);
    let covered = 0;
    for (const span of coverage) {
      signal?.throwIfAborted();
      if (span.destination_offset! > covered)
        fail(
          "unsupported",
          `Android OTA partition ${String(partitionIndex)} has uncovered logical bytes; reconstruction would require undeclared/source data`,
        );
      covered = Math.max(covered, span.destination_offset! + span.length);
    }
    if (covered !== outputSize)
      fail(
        "unsupported",
        `Android OTA partition ${String(partitionIndex)} destination writes do not cover its full ${String(outputSize)} logical bytes`,
      );
    signal?.throwIfAborted();
    let image: Buffer;
    try {
      image = Buffer.alloc(outputSize);
    } catch (cause: unknown) {
      return err({
        kind: "limit",
        boundary: "capacity",
        message: `Android OTA host could not allocate the admitted ${String(outputSize)} output bytes; free memory or select a smaller image (${cause instanceof Error ? cause.message : String(cause)})`,
        remediationAction:
          "Free sufficient memory before retrying, select a smaller partition, or omit partition reconstruction to inspect stored blobs. Increasing the output-byte budget does not provide host memory.",
      });
    }
    for (const write of writes) {
      if (write.length === 0) continue;
      const destination = write.destination_offset!;
      for (let at = 0; at < write.length; at += 65536) {
        signal?.throwIfAborted();
        const length = Math.min(65536, write.length - at);
        if (write.type_code === 6)
          image.fill(0, destination + at, destination + at + length);
        else
          image.set(
            bytes.subarray(
              write.source_offset! + at,
              write.source_offset! + at + length,
            ),
            destination + at,
          );
      }
    }
    const hasher = createHash("sha256");
    for (let at = 0; at < image.length; at += 65536) {
      signal?.throwIfAborted();
      hasher.update(image.subarray(at, Math.min(image.length, at + 65536)));
    }
    const observed = hasher.digest("hex"),
      declared = partition.new_partition_info?.hash_hex ?? null;
    const status =
      declared === null || declared === ""
        ? "absent"
        : declared.length !== 64
          ? "unverified"
          : declared === observed
            ? "valid"
            : "invalid";
    const integrityFailures =
      status === "invalid"
        ? [
            `Android OTA reconstructed partition ${String(partitionIndex)} SHA-256 mismatch: declared ${declared}, observed ${observed}`,
          ]
        : [];
    const result: AndroidOtaReconstructedPartitionMetadata = {
      kind: "android-ota-partition-image",
      partition_index: partitionIndex,
      path: `reconstructed/partition-${String(partitionIndex).padStart(4, "0")}.img`,
      name: { ...partition.name },
      output_size: outputSize,
      declared_size: size.toString(),
      coverage: "complete",
      sha256: observed,
      partition_hash: {
        declared_hex: declared,
        observed_hex: observed,
        status,
      },
      operation_count: partition.operations.length,
      replace_operations: replaceOperations,
      zero_operations: zeroOperations,
      operation_order: "manifest-order-last-write-wins",
      overlap_write_bytes: Number(totalWrites - size),
      operations,
      writes,
      signatures_verified: false,
      source_hashes_verified: false,
      assumptions: [...ASSUMPTIONS],
    };
    signal?.throwIfAborted();
    return ok({
      bytes: image,
      metadata: result,
      integrityFailures,
      costs: { metadataBytes, elements, hashBytes: Number(hashBytes) },
    });
  } catch (cause: unknown) {
    if (cause instanceof ReconstructionFailure) return err(cause.failure);
    throw cause;
  }
}
