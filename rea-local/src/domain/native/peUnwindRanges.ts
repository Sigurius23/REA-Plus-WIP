import { z } from "zod";

import { digestSchema } from "../digests.js";
import { localPathStringSchema } from "../localPath.js";
import { peOverlaySchema } from "./peOverlay.js";
const count = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const budget = count.min(1);
const uint = z.number().int().min(0).max(0xffffffff);
const hexRva = z.string().regex(/^0x[0-9a-f]{1,8}$/u);
const hexVa = z.string().regex(/^0x[0-9a-f]{1,16}$/u);

/** Byte count of one encoded x64 RUNTIME_FUNCTION. */
export const PE_X64_RUNTIME_FUNCTION_BYTES = 12;
/** Exactly allocated typed entry, order, visit and path state; excludes bounded PE headers and read window. */
export const PE_UNWIND_STATE_BYTES_PER_ENTRY = 77;

/** Each resource has one caller-selected owner; pages do not reduce the scan. */
export const inspectPeUnwindRangesInputSchema = z.strictObject({
  path: localPathStringSchema,
  max_file_bytes: budget
    .default(67108864)
    .describe("Complete source bytes admitted for streamed identity"),
  max_read_bytes: budget
    .default(67108864)
    .describe("Cumulative positional parser reads, excluding source hashing"),
  max_entries: budget.default(2097152),
  max_table_bytes: budget
    .default(134217728)
    .describe(
      "Typed entry/order/chain buffer payload admitted before allocation; fixed header/object metadata is separate",
    ),
  max_output_bytes: budget
    .default(16777216)
    .describe("Expanded returned entry JSON admitted before retention"),
  kind: z.enum(["all", "primary", "chained", "issues"]).default("all"),
  offset: count.default(0),
  limit: count.default(64),
});
export type InspectPeUnwindRangesInput = z.infer<
  typeof inspectPeUnwindRangesInputSchema
>;

/** Why an entry's boundary or unwind facts cannot be taken at face value. */
export const peUnwindIssueSchema = z.enum([
  // EndAddress is not above BeginAddress.
  "empty_range",
  // BeginAddress is below the previous entry's; the loader binary-searches a sorted table.
  "unsorted",
  // The range starts before the previous entry's end.
  "overlaps_previous",
  // The unwind-information RVA maps to no file-backed bytes.
  "unwind_unmapped",
  // UNWIND_INFO declares a version other than 1 or 2.
  "unwind_version_unknown",
  // The declared unwind-code array leaves the file-backed bytes.
  "unwind_codes_unmapped",
  // A chain names an entry that is not in this table.
  "chain_parent_missing",
  // A table entry begins where the chain names, but its end or unwind RVA differs.
  "chain_parent_mismatch",
  // The parent path repeats an actual source table node.
  "chain_cycle",
  "chain_primary_unknown",
  "unwind_flags_unknown",
  "unwind_flags_conflict",
  "unwind_unaligned",
]);

const parentSchema = z.strictObject({
  begin_rva: hexRva,
  end_rva: hexRva,
  unwind_rva: hexRva,
  /** Index of the table entry with this begin RVA, or null when none matches. */
  index: uint.nullable(),
  matching_entries: uint,
  resolution_basis: z.enum([
    "table-record-address",
    "descriptor-values",
    "unresolved",
  ]),
  source: z.strictObject({ offset: count, bytes: z.literal(12) }),
});

export const peUnwindEntrySchema = z.strictObject({
  index: uint,
  source: z.strictObject({ offset: count, bytes: z.literal(12) }),
  unwind_header: z
    .strictObject({
      offset: count,
      bytes: z.literal(4),
      hex: z.string().regex(/^[0-9a-f]{8}$/u),
    })
    .nullable(),
  unwind_raw_flags: z.number().int().min(0).max(31).nullable(),
  begin_rva: hexRva,
  end_rva: hexRva,
  unwind_rva: hexRva,
  /**
   * `primary` has primary unwind metadata (the range may still have issues); `chained` is a fragment whose unwind data
   * continues another entry's (UNW_FLAG_CHAININFO, or an unwind RVA with
   * its low bit set). `unknown` when the unwind information is unreadable.
   */
  kind: z.enum(["primary", "chained", "unknown"]),
  unwind_version: z.number().int().min(0).max(7).nullable(),
  unwind_flags: z
    .array(z.enum(["ehandler", "uhandler", "chaininfo"]))
    .nullable(),
  unwind_code_count: z.number().int().min(0).max(255).nullable(),
  /** The RUNTIME_FUNCTION this fragment's unwind data names. */
  parent: parentSchema.nullable(),
  /** The primary entry the chain reaches, or null when it reaches none. */
  primary_index: uint.nullable(),
  issues: z.array(peUnwindIssueSchema),
});
export type PeUnwindEntry = z.infer<typeof peUnwindEntrySchema>;

/** Static x64 exception-directory function ranges of one PE image. */
export const peUnwindRangesSchema = z
  .strictObject({
    artifact: z.strictObject({
      path: localPathStringSchema,
      sha256: digestSchema,
      bytes: count,
    }),
    format: z.enum(["pe32", "pe32-plus"]),
    machine: uint,
    image_base: hexVa,
    /** Addresses in `entries` are RVAs; add `image_base` for virtual addresses. */
    address_space: z.literal("rva"),
    exception_directory: z.strictObject({
      status: z.enum(["present", "absent", "unsupported_machine"]),
      rva: hexRva.nullable(),
      size: uint.nullable(),
      file_offset: count.nullable(),
      source: z.strictObject({ offset: count, bytes: z.literal(8) }).nullable(),
      section: z.string().nullable(),
      section_index: uint.nullable(),
    }),
    coverage: z.strictObject({
      status: z.enum(["complete", "partial", "unavailable"]),
      total_entries: uint.nullable(),
      primary_entries: uint.nullable(),
      chained_entries: uint.nullable(),
      unknown_entries: uint.nullable(),
      entries_with_issues: uint.nullable(),
      /** Bytes of the directory after its last whole 12-byte entry. */
      trailing_bytes: uint.nullable(),
    }),
    page: z.strictObject({
      kind: z.enum(["all", "primary", "chained", "issues"]),
      offset: count,
      limit: count,
      returned: uint,
      total: uint.nullable(),
      next_offset: uint.nullable(),
    }),
    entries: z.array(peUnwindEntrySchema),
    header_anomalies: peOverlaySchema.shape.header_anomalies,
    limitations: z.array(z.string().min(1)),
  })
  .refine((r) => {
    const c = r.coverage,
      p = r.page;
    if (
      r.artifact.bytes < 0 ||
      p.returned !== r.entries.length ||
      p.returned > p.limit
    )
      return false;
    if (r.exception_directory.status === "unsupported_machine")
      return (
        c.status === "unavailable" &&
        c.total_entries === null &&
        p.total === null &&
        r.entries.length === 0
      );
    if (
      c.total_entries === null ||
      c.primary_entries === null ||
      c.chained_entries === null ||
      c.unknown_entries === null ||
      c.entries_with_issues === null ||
      c.trailing_bytes === null ||
      p.total === null
    )
      return false;
    if (
      c.primary_entries + c.chained_entries + c.unknown_entries !==
        c.total_entries ||
      c.entries_with_issues > c.total_entries ||
      p.total > c.total_entries
    )
      return false;
    if (
      p.returned !== Math.min(p.limit, Math.max(0, p.total - p.offset)) ||
      p.next_offset !==
        (p.returned > 0 && p.offset + p.returned < p.total
          ? p.offset + p.returned
          : null)
    )
      return false;
    const d = r.exception_directory;
    if (
      c.status !==
      (c.unknown_entries || c.entries_with_issues || c.trailing_bytes
        ? "partial"
        : "complete")
    )
      return false;
    if (
      d.status === "present" &&
      (d.size === null ||
        d.file_offset === null ||
        d.file_offset > r.artifact.bytes - d.size ||
        c.total_entries !== Math.floor(d.size / 12) ||
        c.trailing_bytes !== d.size % 12)
    )
      return false;
    if (d.source && d.source.offset > r.artifact.bytes - 8) return false;
    let previous = -1;
    for (const e of r.entries) {
      if (
        e.index <= previous ||
        e.index >= c.total_entries ||
        e.source.offset > r.artifact.bytes - 12 ||
        (e.primary_index !== null && e.primary_index >= c.total_entries)
      )
        return false;
      if (e.unwind_header && e.unwind_header.offset > r.artifact.bytes - 4)
        return false;
      if (
        e.parent &&
        (e.parent.source.offset > r.artifact.bytes - 12 ||
          (e.parent.index !== null && e.parent.index >= c.total_entries))
      )
        return false;
      previous = e.index;
    }
    return true;
  }, "PE unwind coverage, page or source coordinates are inconsistent");
export const peUnwindRangesMatchesSelection = (
  r: PeUnwindRanges,
  i: InspectPeUnwindRangesInput,
): boolean =>
  r.artifact.path === i.path &&
  r.artifact.bytes <= i.max_file_bytes &&
  r.page.kind === i.kind &&
  r.page.offset === i.offset &&
  r.page.limit === i.limit;
export type PeUnwindRanges = z.infer<typeof peUnwindRangesSchema>;
