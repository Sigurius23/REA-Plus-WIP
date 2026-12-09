import { z } from "zod";
import { digestSchema } from "../digests.js";
import { localPathStringSchema } from "../localPath.js";
import { BINARY_ARCHITECTURES } from "../binaryTargetTypes.js";

const count = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const budget = count.min(1);
const uint = count.max(0xffffffff);
const address = z.string().regex(/^0x[0-9a-f]+$/u);
const range = z.strictObject({ offset: count, bytes: count });
/** Explicit resource controls; file coordinates are not restricted to 32-bit command fields. */
export const inspectMachoFunctionStartsInputSchema = z.strictObject({
  path: localPathStringSchema,
  architecture: z.enum(BINARY_ARCHITECTURES).optional(),
  slice_index: uint
    .optional()
    .describe(
      "Original universal-table index; disambiguates repeated CPU families.",
    ),
  max_file_bytes: budget
    .default(67108864)
    .describe(
      "Maximum source bytes admitted for complete streamed SHA-256 identity.",
    ),
  max_read_bytes: budget
    .default(67108864)
    .describe(
      "Maximum cumulative positional parser reads, separate from the complete identity pass.",
    ),
  max_structure_bytes: budget
    .default(16777216)
    .describe(
      "Maximum FAT or load-command table bytes admitted before framing.",
    ),
  max_metadata_entries: budget
    .default(65536)
    .describe(
      "Combined FAT, command, segment and section records admitted before indexing.",
    ),
  max_entries: budget
    .default(2097152)
    .describe(
      "Combined decoded function-start and complete data-in-code entries; unchanged limits reproduce a refusal.",
    ),
  max_output_bytes: budget
    .default(16777216)
    .describe(
      "Maximum serialized report bytes; page rows are admitted before retention.",
    ),
  kind: z.enum(["all", "starts", "data"]).default("all"),
  offset: count.default(0),
  limit: uint
    .default(64)
    .describe(
      "Returned rows per selected table; zero returns counts. All admitted entries are examined independently of the page.",
    ),
});
export type InspectMachoFunctionStartsInput = z.output<
  typeof inspectMachoFunctionStartsInputSchema
>;
const section = z.string().nullable();
const command = z.strictObject({
  status: z.enum(["present", "absent"]),
  dataoff: uint.nullable(),
  datasize: uint.nullable(),
  file_offset: count.nullable(),
  location: range.nullable(),
  in_linkedit: z.boolean().nullable(),
});
export const MACHO_DICE_KINDS = [
  "DICE_KIND_DATA",
  "JUMP_TABLE8",
  "JUMP_TABLE16",
  "JUMP_TABLE32",
  "ABS_JUMP_TABLE32",
] as const;
const start = z.strictObject({
  index: count,
  vmaddr: address,
  thumb: z.boolean().exactOptional(),
  section,
  encoded: range.extend({ delta: address }),
  issues: z.array(z.enum(["wrapped", "out_of_text", "non_monotonic"])),
});
export type MachoFunctionStart = z.output<typeof start>;
const data = z.strictObject({
  index: count,
  offset: uint,
  vmaddr: address.nullable(),
  length: count.max(65535),
  raw_kind: count.max(65535),
  kind: z.union([z.enum(MACHO_DICE_KINDS), count.max(65535)]),
  source: range,
  section,
  owner: z.strictObject({ index: count, vmaddr: address }).nullable(),
  issues: z.array(
    z.enum(["crosses_section", "zero_length", "unmapped", "out_of_order"]),
  ),
});
export type MachoDataInCode = z.output<typeof data>;
export const MACHO_FUNCTION_START_ISSUES = [
  "duplicate_commands",
  "mis_sized_commands",
  "outside_linkedit",
  "truncated_commands",
  "uleb_truncated",
  "uleb_overflow",
  "non_monotonic",
  "out_of_text",
  "missing_text_anchor",
  "text_not_at_header",
  "unterminated_starts",
  "trailing_nonzero",
  "data_trailing_bytes",
  "section_crossings",
  "unsorted_data",
  "unmapped_data",
  "zero_length_data",
  "ambiguous_segments",
] as const;
const issues = Object.fromEntries(
  MACHO_FUNCTION_START_ISSUES.map((k) => [k, count]),
) as Record<(typeof MACHO_FUNCTION_START_ISSUES)[number], typeof count>;
export const machoFunctionStartsSchema = z.strictObject({
  artifact: z.strictObject({
    path: z.string().min(1),
    sha256: digestSchema,
    bytes: count,
  }),
  format: z.literal("mach-o"),
  architecture: z.enum(BINARY_ARCHITECTURES).nullable(),
  cpu_type: uint,
  cpu_subtype: uint,
  file_type: uint,
  bits: z.union([z.literal(32), z.literal(64)]),
  byte_order: z.enum(["little", "big"]),
  selected_slice: z
    .strictObject({
      index: uint,
      offset: count,
      bytes: count,
      cpu_type: uint,
      cpu_subtype: uint,
      alignment_exponent: uint,
    })
    .nullable(),
  function_starts: command,
  data_in_code: command,
  bases: z.strictObject({
    text_vmaddr: address.nullable(),
    mach_header_vmaddr: address.nullable(),
  }),
  coverage: z.strictObject({
    status: z.enum(["complete", "partial"]),
    total_starts: count,
    total_data_in_code: count,
    starts_bytes_examined: count,
    data_bytes_examined: count,
    parser_read_bytes: count,
    ...issues,
  }),
  page: z.strictObject({
    kind: z.enum(["all", "starts", "data"]),
    offset: count,
    limit: uint,
    returned_starts: count,
    total_starts: count,
    next_starts_offset: count.nullable(),
    returned_data: count,
    total_data: count,
    next_data_offset: count.nullable(),
  }),
  starts: z.array(start),
  data_in_code_entries: z.array(data),
  limitations: z.array(z.string().min(1)),
});
export type MachoFunctionStarts = z.output<typeof machoFunctionStartsSchema>;
/** Fence source coordinates, original selection and page ownership before publishing successful or partial reports. */
export function machoFunctionStartsMatchesSelection(
  r: MachoFunctionStarts,
  i: InspectMachoFunctionStartsInput,
): boolean {
  const lo = r.selected_slice?.offset ?? 0,
    size = r.selected_slice?.bytes ?? r.artifact.bytes;
  const inside = (p: { offset: number; bytes: number }) =>
    p.offset >= lo && p.bytes >= 0 && p.offset <= lo + size - p.bytes;
  const next = (selected: boolean, returned: number, total: number) =>
    selected && returned > 0 && i.offset + returned < total
      ? i.offset + returned
      : null;
  const addressMask = (1n << BigInt(r.bits)) - 1n;
  if (
    r.coverage.starts_bytes_examined >
      (r.function_starts.location?.bytes ?? 0) ||
    r.coverage.total_starts > r.coverage.starts_bytes_examined ||
    r.coverage.total_data_in_code !==
      Math.floor((r.data_in_code.location?.bytes ?? 0) / 8) ||
    r.coverage.data_bytes_examined !== r.coverage.total_data_in_code * 8
  )
    return false;
  const starts = i.kind !== "data",
    data = i.kind !== "starts";
  if (
    r.artifact.bytes > i.max_file_bytes ||
    lo > r.artifact.bytes - size ||
    (i.architecture !== undefined && r.architecture !== i.architecture) ||
    (i.slice_index !== undefined &&
      r.selected_slice?.index !== i.slice_index) ||
    r.coverage.parser_read_bytes > i.max_read_bytes ||
    r.coverage.total_starts + r.coverage.total_data_in_code > i.max_entries ||
    r.page.kind !== i.kind ||
    r.page.offset !== i.offset ||
    r.page.limit !== i.limit ||
    r.page.returned_starts !== r.starts.length ||
    r.page.returned_data !== r.data_in_code_entries.length ||
    r.page.total_starts !== r.coverage.total_starts ||
    r.page.total_data !== r.coverage.total_data_in_code ||
    r.page.next_starts_offset !==
      next(starts, r.starts.length, r.coverage.total_starts) ||
    r.page.next_data_offset !==
      next(
        data,
        r.data_in_code_entries.length,
        r.coverage.total_data_in_code,
      ) ||
    r.starts.length !==
      (starts
        ? Math.min(i.limit, Math.max(0, r.coverage.total_starts - i.offset))
        : 0) ||
    r.data_in_code_entries.length !==
      (data
        ? Math.min(
            i.limit,
            Math.max(0, r.coverage.total_data_in_code - i.offset),
          )
        : 0) ||
    r.coverage.status !==
      (MACHO_FUNCTION_START_ISSUES.some((k) => r.coverage[k] > 0)
        ? "partial"
        : "complete")
  )
    return false;
  for (const c of [r.function_starts, r.data_in_code]) {
    if (c.location !== null && !inside(c.location)) return false;
    if (
      c.status === "absent" &&
      [c.dataoff, c.datasize, c.file_offset, c.location, c.in_linkedit].some(
        (v) => v !== null,
      )
    )
      return false;
    if (
      c.dataoff !== null &&
      c.file_offset !==
        (BigInt(lo) + BigInt(c.dataoff) <= BigInt(Number.MAX_SAFE_INTEGER)
          ? lo + c.dataoff
          : null)
    )
      return false;
    if (
      c.location !== null &&
      (c.location.offset !== c.file_offset ||
        c.location.bytes !==
          Math.max(0, Math.min(c.datasize ?? 0, lo + size - c.location.offset)))
    )
      return false;
  }
  return (
    r.starts.every(
      (s, n) =>
        s.index === i.offset + n &&
        BigInt(s.vmaddr) <= addressMask &&
        BigInt(s.encoded.delta) < 1n << 64n &&
        s.encoded.offset >=
          (r.function_starts.file_offset ?? Number.MAX_SAFE_INTEGER) &&
        s.encoded.offset + s.encoded.bytes <=
          (r.function_starts.location?.offset ?? 0) +
            (r.function_starts.location?.bytes ?? 0) &&
        inside(s.encoded) &&
        s.encoded.bytes > 0 &&
        s.encoded.bytes <= 10 &&
        (r.cpu_type === 12 ? s.thumb !== undefined : s.thumb === undefined),
    ) &&
    r.data_in_code_entries.every(
      (d, n) =>
        d.index === i.offset + n &&
        inside(d.source) &&
        d.source.bytes === 8 &&
        d.source.offset === (r.data_in_code.file_offset ?? -1) + d.index * 8 &&
        d.kind === (MACHO_DICE_KINDS[d.raw_kind - 1] ?? d.raw_kind) &&
        (d.owner === null ||
          (d.owner.index < r.coverage.total_starts &&
            d.vmaddr !== null &&
            BigInt(d.owner.vmaddr) <= BigInt(d.vmaddr))),
    )
  );
}
