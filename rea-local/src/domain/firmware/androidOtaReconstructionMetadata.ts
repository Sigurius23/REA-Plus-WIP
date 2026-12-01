import { z } from "zod";
const uint = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const sha256 = z.string().regex(/^[0-9a-f]{64}$/u);
const decimal = z.string().regex(/^(?:0|[1-9][0-9]*)$/u);
const hashStatus = z.enum(["absent", "valid", "invalid", "unverified"]);
const partitionHash = z.strictObject({
  declared_hex: z
    .string()
    .regex(/^(?:[0-9a-f]{2})*$/u)
    .nullable(),
  observed_hex: sha256,
  status: hashStatus,
});
export const androidOtaReconstructionSummarySchema = z.strictObject({
  partition_index: uint,
  path: z.string(),
  output_size: uint,
  sha256,
  partition_hash_status: hashStatus,
});
/** A logical partition image derived from explicit ordered REPLACE/ZERO writes, not device observation. */
export const androidOtaReconstructedPartitionMetadataSchema = z.strictObject({
  kind: z.literal("android-ota-partition-image"),
  partition_index: uint,
  path: z.string(),
  name: z.strictObject({
    value: z.string().nullable(),
    bytes_hex: z.string().regex(/^(?:[0-9a-f]{2})*$/u),
  }),
  output_size: uint,
  declared_size: decimal,
  coverage: z
    .literal("complete")
    .describe(
      "Every logical output byte is supplied by a supported declared write; this does not establish physical partition or device behavior.",
    ),
  sha256,
  partition_hash: partitionHash,
  operation_count: uint,
  replace_operations: uint,
  zero_operations: uint,
  operation_order: z.literal("manifest-order-last-write-wins"),
  overlap_write_bytes: uint.describe(
    "Logical write bytes beyond the union of destination ranges, including repeated overwrites.",
  ),
  operations: z.array(
    z.strictObject({
      operation_index: uint,
      type_code: z.union([z.literal(0), z.literal(6)]),
      type_name: z.enum(["REPLACE", "ZERO"]),
      data_offset: decimal.nullable(),
      data_length: decimal.nullable(),
      applied_bytes: uint,
      ignored_data_bytes: uint,
    }),
  ),
  writes: z.array(
    z.strictObject({
      operation_index: uint,
      extent_index: uint,
      type_code: z.union([z.literal(0), z.literal(6)]),
      destination_start_block: decimal,
      destination_num_blocks: decimal,
      destination_offset: uint.nullable(),
      length: uint,
      source_offset: uint.nullable(),
      source_length: uint,
      extent_stream_offset: decimal.nullable(),
      clipped_block_bytes: uint,
    }),
  ),
  signatures_verified: z.literal(false),
  source_hashes_verified: z.literal(false),
  assumptions: z.array(z.string()),
});
export type AndroidOtaReconstructedPartitionMetadata = z.infer<
  typeof androidOtaReconstructedPartitionMetadataSchema
>;
