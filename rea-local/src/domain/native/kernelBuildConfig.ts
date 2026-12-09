import { z } from "zod";
import { digestSchema } from "../digests.js";
import { localPathStringSchema } from "../localPath.js";
const uint = z.number().int().nonnegative().max(0xffffffff);
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const KERNEL_BUILD_CONFIG_CODECS = [
  "gzip",
  "xz",
  "lz4",
  "lzma",
  "zstd",
  "bzip2",
  "lzo",
] as const;

export const KERNEL_BUILD_CONFIG_VALUE_KINDS = [
  "y",
  "m",
  "string",
  "number",
  "not_set",
] as const;

/** Reasons a framed `IKCFG_ST` ... `IKCFG_ED` blob is reported as malformed. */
export const KERNEL_BUILD_CONFIG_MALFORMED_REASONS = [
  "config_gzip_invalid",
  "config_text_invalid",
] as const;

export const KERNEL_BUILD_CONFIG_REASONS = [
  ...KERNEL_BUILD_CONFIG_MALFORMED_REASONS,
  "config_gzip_truncated",
  "config_search_exhausted",
  "payload_truncated",
  "payload_gzip_invalid",
  "payload_codec_unsupported",
  "unrecognized_payload_codec",
  "setup_header_payload_unavailable",
] as const;

const range = z.strictObject({
  /** `file` is a range in the selected image. `inflated_payload` is a range in the inflated bzImage payload. */
  space: z.enum(["file", "inflated_payload"]),
  offset: count,
  bytes: count,
});

/**
 * Kconfig writes `int` and `hex` lexemes as stored. Hex may omit its prefix,
 * so a digit-only value does not establish a base without the symbol type.
 */
export const KERNEL_BUILD_CONFIG_NUMBER =
  /^(?:-(?:0|[1-9][0-9]*)|(?:0[xX])?[0-9A-Fa-f]+)$/u;
/** Length of the `IKCFG_ST` and `IKCFG_ED` markers. */
const KERNEL_BUILD_CONFIG_MARKER_BYTES = 8;

const entrySchema = z.strictObject({
  name: z.string().regex(/^CONFIG_[A-Za-z0-9_]+$/u),
  kind: z.enum(KERNEL_BUILD_CONFIG_VALUE_KINDS),
  /** Null only for `not_set`. Strings are the decoded quoted text. */
  value: z.string().nullable(),
  trust: z.literal("target-derived-untrusted"),
});

const bannerSchema = z.strictObject({
  status: z.enum(["present", "absent", "unknown"]),
  omitted_candidates: uint,
  reason: z.literal("banner_text_exceeds_limit").nullable(),
  text: z.string().nullable(),
  version: z.string().nullable(),
  builder: z.string().nullable(),
  compiler: z.string().nullable(),
  location: range.nullable(),
  trust: z.literal("target-derived-untrusted"),
});

const payloadSchema = z.strictObject({
  container: z.enum(["file", "bzimage"]),
  codec: z.enum(KERNEL_BUILD_CONFIG_CODECS).nullable(),
  status: z.enum([
    "uncompressed",
    "inflated",
    "unsupported",
    "truncated",
    "malformed",
    "unavailable",
  ]),
  /** File offset of a bzImage payload, or 0 for a whole-file codec. Null when the file itself was searched. */
  offset: count.nullable(),
  bytes: count.nullable(),
  inflated_bytes: count.nullable(),
  member: z
    .strictObject({ offset: count, bytes: count, sha256: digestSchema })
    .nullable()
    .default(null),
  inflated_sha256: digestSchema.nullable().default(null),
});

/** Caller-selected acquisition, inflation, search and retained representation budgets. */
export const inspectKernelBuildConfigInputSchema = z.strictObject({
  path: localPathStringSchema.describe(
    "Absolute filesystem path to the selected image or configs module",
  ),
  max_file_bytes: count
    .positive()
    .default(67108864)
    .describe(
      "Complete source byte budget; default64MiB. Source hashing and searches stream the admitted file.",
    ),
  max_entries: uint
    .default(8192)
    .describe("CONFIG_* records examined before name filtering and paging"),
  max_config_bytes: count
    .positive()
    .default(4194304)
    .describe("Maximum inflated bytes per IKCFG member; default4MiB"),
  max_payload_bytes: count
    .positive()
    .default(134217728)
    .describe(
      "Maximum inflated bytes of an x86 bzImage gzip payload; default128MiB",
    ),
  max_compressed_bytes: count
    .positive()
    .default(16777216)
    .describe(
      "Maximum stored bytes admitted for one gzip candidate or bzImage payload decode; default16MiB",
    ),
  max_candidates: uint
    .default(16)
    .describe(
      "Number of IKCFG_ST + gzip candidates to inflate; stopping returns incomplete search coverage",
    ),
  max_total_config_bytes: count
    .default(16777216)
    .describe(
      "Cumulative inflated config output/work admitted across candidates; default16MiB. Failed inflates conservatively spend the admitted output.",
    ),
  max_decoded_bytes: count
    .default(67108864)
    .describe(
      "Conservative decoded text/row/page admission budget; separate from source, compressed and inflated payload budgets",
    ),
  max_banner_bytes: count
    .positive()
    .default(512)
    .describe(
      "Longest printable, terminated Linux version banner retained; longer runs are searched for eligible suffix banners",
    ),
  offset: uint
    .default(0)
    .describe("Matching options to skip after exact name selection"),
  limit: uint
    .positive()
    .default(256)
    .describe("Maximum matching options returned"),
  name: z
    .string()
    .regex(/^CONFIG_[A-Za-z0-9_]+$/u)
    .optional()
    .describe("Exact CONFIG_* name; duplicates retain file order"),
});
export const kernelBuildConfigSchema = z.strictObject({
  profile: z.literal("linux-ikconfig-gzip-v1"),
  artifact: z.strictObject({
    path: localPathStringSchema,
    sha256: digestSchema,
    bytes: count,
  }),
  format: z.enum(["elf", "file"]),
  payload: payloadSchema,
  next_probe: z
    .strictObject({
      operation: z
        .literal("external_decompression")
        .describe(
          "External decompression with a codec utility, not a REA tool",
        ),
      rationale: z.string().min(1),
    })
    .nullable(),
  banner: bannerSchema,
  config: z.strictObject({
    status: z.enum([
      "present",
      "absent",
      "malformed",
      "incomplete",
      "unsupported",
    ]),
    reason: z.enum(KERNEL_BUILD_CONFIG_REASONS).nullable(),
    marker: range.nullable(),
    end_marker: range.nullable(),
    gzip: range.nullable(),
    sha256: digestSchema.nullable(),
    /** CONFIG_* options in the accepted config, before the name filter and page. */
    option_count: uint,
    /** Options selected by the name filter, before the page. */
    matched_count: uint,
    offset: uint,
    limit: uint,
    name: z
      .string()
      .regex(/^CONFIG_[A-Za-z0-9_]+$/u)
      .nullable(),
    entries: z.array(entrySchema),
  }),
  coverage: z.strictObject({
    /**
     * `partial` when the config is known to extend past what was examined (a
     * gzip member cut by the searched bytes, or the candidate budget stopping
     * the search); `unknown` when whether a config exists or what it holds
     * cannot be determined (an unreadable payload that was not searched, or a
     * malformed config); `unsupported` for a payload codec REA does not inflate.
     */
    status: z.enum(["complete", "partial", "unknown", "unsupported"]),
    search_space_bytes: count,
    examined_entries: uint,
    candidates_examined: uint,
    config_inflated_bytes_spent: count,
    decoded_bytes_charged: count,
    stopped_by: z.enum(["max_candidates", "max_total_config_bytes"]).nullable(),
  }),
  limitations: z.array(z.string()),
});

export type KernelBuildConfig = z.infer<typeof kernelBuildConfigSchema>;
export type InspectKernelBuildConfigInput = z.infer<
  typeof inspectKernelBuildConfigInputSchema
>;
export type KernelBuildConfigEntry =
  KernelBuildConfig["config"]["entries"][number];

/** One owner for caller selection and source-space invariants, including qualified partial reports. */
export const kernelBuildConfigMatchesSelection = (
  r: KernelBuildConfig,
  i: InspectKernelBuildConfigInput,
): boolean => {
  const size =
    r.payload.status === "inflated"
      ? r.payload.inflated_bytes
      : r.artifact.bytes;
  const range = (
    v: {
      space: "file" | "inflated_payload";
      offset: number;
      bytes: number;
    } | null,
  ) =>
    v === null ||
    (v.space ===
      (r.payload.status === "inflated" ? "inflated_payload" : "file") &&
      size !== null &&
      v.offset <= size - v.bytes);
  const member = r.payload.member;
  return (
    r.artifact.bytes <= i.max_file_bytes &&
    r.config.offset === i.offset &&
    r.config.limit === i.limit &&
    r.config.name === (i.name ?? null) &&
    r.config.entries.length ===
      Math.min(i.limit, Math.max(0, r.config.matched_count - i.offset)) &&
    r.config.matched_count <= r.config.option_count &&
    r.config.option_count <= i.max_entries &&
    r.coverage.examined_entries === r.config.option_count &&
    r.coverage.candidates_examined <= i.max_candidates &&
    r.coverage.config_inflated_bytes_spent <= i.max_total_config_bytes &&
    r.coverage.decoded_bytes_charged <= i.max_decoded_bytes &&
    (r.payload.inflated_bytes === null ||
      r.payload.inflated_bytes <= i.max_payload_bytes) &&
    (member === null ||
      (member.offset <= r.artifact.bytes - member.bytes &&
        member.bytes <= i.max_compressed_bytes)) &&
    [
      r.config.marker,
      r.config.gzip,
      r.config.end_marker,
      r.banner.location,
    ].every(range) &&
    (i.name === undefined ||
      r.config.entries.every((v) => v.name === i.name)) &&
    (r.config.status !== "present" ||
      (r.config.marker !== null &&
        r.config.gzip !== null &&
        r.config.end_marker !== null &&
        r.config.marker.offset + KERNEL_BUILD_CONFIG_MARKER_BYTES ===
          r.config.gzip.offset &&
        r.config.gzip.offset + r.config.gzip.bytes ===
          r.config.end_marker.offset))
  );
};
