import { z } from "zod";
import { digestSchema } from "../digests.js";
import { localPathStringSchema } from "../localPath.js";

const safe = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const count = safe.max(0xffffffff);
const hex = z.string().regex(/^0x[0-9a-f]+$/u);
const range = z.strictObject({ offset: safe, bytes: safe });
const artifact = z.strictObject({
  path: z.string().min(1),
  sha256: digestSchema,
  bytes: safe,
});
const name = z.strictObject({
  offset_hex: hex,
  text: z.string().nullable(),
  bytes_hex: z
    .string()
    .regex(/^(?:[0-9a-f]{2})*$/u)
    .nullable(),
  encoding: z.literal("latin1"),
  location: range.nullable(),
  reason: z.string().nullable(),
});
const namedEntry = { dynamic_index: count, location: range, name };
const facet = z.enum([
  "dynamic",
  "names",
  "versions",
  "symbols",
  "imports",
  "mapping",
]);
const flags = z.strictObject({
  dynamic_index: count,
  location: range,
  raw_hex: hex,
  names: z.array(z.string()),
  unrecognized_hex: hex,
});
const versionName = z.strictObject({
  index: count,
  raw_index: count,
  location: range,
  hash_hex: hex,
  flags_hex: hex,
  name,
  weak: z.boolean(),
});

/** Caller budgets bound actual retained rows, symbol/hash scans and expanded representation. */
export const inspectElfDependenciesInputSchema = z.strictObject({
  path: localPathStringSchema,
  max_file_bytes: safe.min(1).default(67108864),
  max_dynamic_entries: count.default(4096),
  max_needed: count.default(1024),
  max_versions: count.default(4096),
  max_symbols: count.default(131072),
  max_imports: count.default(65536),
  max_hash_entries: count.default(262144),
  max_decoded_bytes: safe.min(1).default(16777216),
});
export type InspectElfDependenciesInput = z.output<
  typeof inspectElfDependenciesInputSchema
>;

/** Serialized load-time declarations; names are never resolved against the host. */
export const elfDependenciesSchema = z.strictObject({
  artifact,
  format: z.enum(["elf32", "elf64"]),
  byte_order: z.enum(["little", "big"]),
  machine: count,
  type: count,
  interpreters: z.array(
    z.strictObject({ program_index: count, location: range, name }),
  ),
  section_declarations: z.array(
    z.strictObject({
      index: count,
      type: count,
      address_hex: hex,
      offset_hex: hex,
      bytes_hex: hex,
      flags_hex: hex,
      entry_size_hex: hex,
      link: count,
      info: count,
    }),
  ),
  dynamic: z.strictObject({
    status: z.enum(["present", "absent"]),
    program_index: count.nullable(),
    location: range.nullable(),
    terminated: z.boolean().nullable(),
    entries: z.array(
      z.strictObject({
        index: count,
        location: range,
        tag_hex: hex,
        tag_signed_decimal: z.string().regex(/^-?\d+$/u),
        tag_name: z.string().nullable(),
        value_hex: hex,
      }),
    ),
  }),
  needed: z.array(z.strictObject({ index: count, ...namedEntry })),
  sonames: z.array(z.strictObject(namedEntry)),
  auxiliary: z.array(z.strictObject(namedEntry)),
  filters: z.array(z.strictObject(namedEntry)),
  audit: z.array(z.strictObject(namedEntry)),
  depaudit: z.array(z.strictObject(namedEntry)),
  rpaths: z.array(
    z.strictObject({
      ...namedEntry,
      entries: z.array(z.string()),
      tokens: z.array(
        z.strictObject({
          name: z.enum(["ORIGIN", "LIB", "PLATFORM"]),
          spelling: z.string(),
          offset: safe,
        }),
      ),
    }),
  ),
  runpaths: z.array(
    z.strictObject({
      ...namedEntry,
      entries: z.array(z.string()),
      tokens: z.array(
        z.strictObject({
          name: z.enum(["ORIGIN", "LIB", "PLATFORM"]),
          spelling: z.string(),
          offset: safe,
        }),
      ),
    }),
  ),
  flags: z.array(flags),
  flags_1: z.array(flags),
  tables: z.array(
    z.strictObject({
      kind: z.string(),
      virtual_address_hex: hex.nullable(),
      location: range.nullable(),
      section_indices: z.array(count),
      status: z.enum(["present", "absent", "unavailable"]),
      reason: z.string().nullable(),
    }),
  ),
  version_requirements: z.array(
    z.strictObject({
      index: count,
      location: range,
      file: name,
      declared_count: count,
      versions: z.array(versionName),
    }),
  ),
  version_definitions: z.array(
    z.strictObject({
      index: count,
      location: range,
      version_index: count,
      raw_version_index: count,
      flags_hex: hex,
      hash_hex: hex,
      base: z.boolean(),
      names: z.array(z.strictObject({ location: range, name })),
    }),
  ),
  derived_version_maxima: z.array(
    z.strictObject({
      namespace: z.string().min(1),
      maximum: z.string(),
      evidence_kind: z.literal("derived"),
      requirement_indices: z.array(count),
    }),
  ),
  symbols: z.strictObject({
    status: z.enum(["present", "absent", "unavailable"]),
    location: range.nullable(),
    selected_count: count.nullable(),
    count_candidates: z.array(
      z.strictObject({
        kind: z.enum([
          "section",
          "dt-symtabsz",
          "sysv-hash",
          "gnu-hash-derived",
        ]),
        count,
        location: range,
      }),
    ),
    examined: count,
  }),
  imports: z.array(
    z.strictObject({
      index: count,
      symbol_index: count,
      location: range,
      name,
      binding: count,
      binding_name: z.string(),
      type: count,
      type_name: z.string(),
      other: count,
      visibility: count,
      raw_section_index: count,
      section_index: count,
      value_hex: hex,
      size_hex: hex,
      version: z.strictObject({
        status: z.enum(["unversioned", "resolved", "unknown", "ambiguous"]),
        index: count.nullable(),
        hidden: z.boolean().nullable(),
        name: z.string().nullable(),
        file: z.string().nullable(),
        location: range.nullable(),
        reason: z.string().nullable(),
      }),
    }),
  ),
  coverage: z.strictObject({
    status: z.enum(["complete", "partial"]),
    examined_dynamic_entries: count,
    examined_needed: count,
    examined_version_records: count,
    examined_symbols: count,
    examined_imports: count,
  }),
  issues: z.array(
    z.strictObject({
      code: z.string().min(1),
      facet,
      location: range.nullable(),
      message: z.string().min(1),
    }),
  ),
  limitations: z.array(z.string()),
});
export type ElfDependencies = z.output<typeof elfDependenciesSchema>;
