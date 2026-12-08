import { z } from "zod";
import { digestSchema } from "../digests.js";
import { localPathStringSchema } from "../localPath.js";

const safe = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const count = safe.max(0xffffffff);
const hex = z.string().regex(/^0x[0-9a-f]+$/u);
const decimal = z.string().regex(/^-?(?:0|[1-9][0-9]*)$/u);
const unsigned = z.string().regex(/^(?:0|[1-9][0-9]*)$/u);
const span = z.strictObject({ offset: safe, bytes: safe });
const rawHex = z.string().regex(/^(?:[0-9a-f]{2})*$/u);
const text = z.strictObject({
  text: z.string(),
  bytes_hex: rawHex,
  encoding: z.literal("latin1"),
  location: span,
});
const encoding = z.strictObject({
  raw: z.number().int().min(0).max(255),
  name: z.string(),
});
const block = z.strictObject({ location: span, sha256: digestSchema });
const status = z.enum(["present", "absent", "incomplete", "unknown"]);
const pointer = z.strictObject({
  encoding,
  location: span.nullable(),
  stored_hex: rawHex,
  raw_value_decimal: decimal.nullable(),
  address_hex: hex.nullable(),
  status: z.enum(["resolved", "indirect", "unresolved", "omitted"]),
  base: z
    .enum(["absolute", "pc", "text", "got", "header", "function", "aligned"])
    .nullable(),
  base_address_hex: hex.nullable(),
  wrapped: z.boolean(),
  reason: z.string().nullable(),
});
const declaration = z.strictObject({
  id: count,
  kind: z.enum([
    "eh_frame",
    "eh_frame_hdr",
    "debug_frame",
    "arm_exidx",
    "sframe",
  ]),
  source: z.enum(["section", "program"]),
  source_index: count,
  address_hex: hex,
  offset_hex: hex,
  bytes_hex: hex,
  flags_hex: hex,
  location: span.nullable(),
  encoded: z.boolean(),
  nobits: z.boolean(),
  reason: z.string().nullable(),
});
const base = z.strictObject({
  status: z.enum(["selected", "absent", "ambiguous"]),
  address_hex: hex.nullable(),
  candidates: z.array(
    z.strictObject({
      address_hex: hex,
      source: z.string(),
      location: span.nullable(),
    }),
  ),
});

/** Caller budgets bound examined work and expanded representation, separately from page delivery. */
export const inspectElfUnwindRangesInputSchema = z.strictObject({
  path: localPathStringSchema,
  max_file_bytes: safe.min(1).default(67108864),
  max_ranges: count.default(8192),
  max_records: count.default(16384),
  max_symbols: count.default(131072),
  max_header_entries: count.default(8192),
  max_dynamic_entries: count.default(4096),
  max_decoded_bytes: safe.min(1).default(16777216),
  offset: count.default(0),
  limit: count.min(1).default(256),
});
export type InspectElfUnwindRangesInput = z.output<
  typeof inspectElfUnwindRangesInputSchema
>;

/** Serialized EH declarations and conditional ranges; never a live stack unwind. */
export const elfUnwindRangesSchema = z.strictObject({
  artifact: z.strictObject({
    path: z.string().min(1),
    sha256: digestSchema,
    bytes: safe,
  }),
  format: z.enum(["elf32", "elf64"]),
  byte_order: z.enum(["little", "big"]),
  machine: count,
  type: count,
  section_names: z.enum(["complete", "partial", "unavailable"]),
  declarations: z.array(declaration),
  bases: z.strictObject({ text: base, got: base }),
  eh_frame: z.strictObject({
    status,
    source: z.enum(["section", "header"]).nullable(),
    source_ids: z.array(count),
    address_hex: hex.nullable(),
    location: span.nullable(),
    extent: z.enum(["section", "header-index", "load-window"]).nullable(),
    terminated: z.boolean().nullable(),
    examined_bytes: safe,
    stop_reason: z
      .enum([
        "section-end",
        "terminator",
        "header-bound",
        "malformed-record",
        "unsupported-record",
        "window-end",
      ])
      .nullable(),
  }),
  eh_frame_hdr: z.strictObject({
    status,
    source_ids: z.array(count),
    location: span.nullable(),
    version: count.nullable(),
    eh_frame_pointer: pointer.nullable(),
    fde_count: pointer.nullable(),
    table_encoding: encoding.nullable(),
    declared_fde_count: unsigned.nullable(),
    table_complete: z.boolean(),
    search_order: z.enum(["sorted", "unsorted", "unavailable"]),
    rows: z.array(
      z.strictObject({
        index: count,
        location: span,
        initial_location: pointer,
        fde_address: pointer,
        fde_offset: safe.nullable(),
      }),
    ),
    agreement: z.enum(["agree", "disagree", "unavailable"]),
  }),
  debug_frame: z.strictObject({
    status,
    source_ids: z.array(count),
    location: span.nullable(),
  }),
  records: z.array(
    z.strictObject({
      index: count,
      kind: z.enum(["cie", "fde", "terminator", "unknown"]),
      location: span,
      sha256: digestSchema,
      length_format: z.enum(["32-bit", "64-bit", "unavailable"]),
      length_hex: hex.nullable(),
      cie_pointer_hex: hex.nullable(),
      cie_offset: safe.nullable(),
      status: z.enum(["decoded", "discarded", "indirect", "unavailable"]),
      reason: z.string().nullable(),
    }),
  ),
  cies: z.array(
    z.strictObject({
      index: count,
      record_index: count,
      location: span,
      version: z.union([z.literal(1), z.literal(3)]),
      augmentation: text,
      code_alignment: unsigned,
      data_alignment: decimal,
      return_address_register: unsigned,
      pointer_encoding: encoding,
      lsda_encoding: encoding.nullable(),
      personality: pointer.nullable(),
      signal_frame: z.boolean(),
      b_key: z.boolean(),
      instructions: block,
    }),
  ),
  ranges: z.array(
    z.strictObject({
      index: count,
      record_index: count,
      cie_index: count,
      location: span,
      initial_location: pointer,
      start: hex,
      end: hex,
      size: unsigned,
      wraps_address_space: z.boolean(),
      size_location: span,
      size_stored_hex: rawHex,
      lsda: pointer.nullable(),
      personality: pointer.nullable(),
      instructions: block,
      section: z
        .strictObject({ index: count, name: text.nullable() })
        .nullable(),
      symbol: z
        .strictObject({
          table_index: count,
          symbol_index: count,
          location: span,
          name: text,
          type: count,
          binding: count,
          is_ifunc_resolver: z.boolean(),
        })
        .nullable(),
    }),
  ),
  page: z.strictObject({
    offset: count,
    limit: count,
    returned: count,
    total: count,
    next_offset: count.nullable(),
  }),
  coverage: z.strictObject({
    profile: z.literal("gnu-lsb-eh-frame"),
    status: z.enum(["complete", "partial"]),
    total_cies: count,
    total_ranges: count,
    examined_records: count,
    examined_cie_records: count,
    examined_fde_records: count,
    examined_symbols: count,
    examined_dynamic_entries: count,
    examined_header_entries: count,
    ranges_with_symbols: count,
    ranges_without_symbols: count,
    zero_initial_fdes: count,
    indirect_initial_fdes: count,
  }),
  issues: z.array(
    z.strictObject({
      code: z.string(),
      facet: z.enum([
        "directory",
        "mapping",
        "header",
        "frame",
        "symbols",
        "bases",
      ]),
      location: span.nullable(),
      message: z.string(),
    }),
  ),
  limitations: z.array(z.string()),
});
export type ElfUnwindRanges = z.output<typeof elfUnwindRangesSchema>;
