import { z } from "zod";
import { digestSchema } from "../digests.js";
import { localPathStringSchema } from "../localPath.js";
import { ELF_OBJECT_TYPE_NAMES } from "./elfNotes.js";

const uint = z.number().int().min(0).max(0xffffffff);
const safe = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const positive = safe.min(1);
const hex = z.string().regex(/^(?:[0-9a-f]{2})+$/u);
const crc = z.string().regex(/^[0-9a-f]{8}$/u);
const range = z.strictObject({ offset: safe, bytes: safe });
const artifact = z.strictObject({
  path: z.string().min(1),
  sha256: digestSchema,
  bytes: safe,
});
const reason = z.string().min(1).nullable();
const status = z.enum([
  "present",
  "absent",
  "unknown",
  "malformed",
  "unsupported",
]);
const declaration = {
  status,
  section_indices: z.array(uint),
  location: range.nullable(),
  reason,
};
const filename = z.strictObject({
  text: z.string(),
  bytes_hex: z.string().regex(/^(?:[0-9a-f]{2})*$/u),
  encoding: z.literal("latin1"),
  trust: z.literal("observed-untrusted"),
});
const buildId = z.strictObject({
  status: z.enum(["observed", "absent", "unknown", "conflict"]),
  hex: hex.nullable(),
  ids: z.array(hex),
  sources: z.array(
    z.strictObject({
      hex: z.string().regex(/^(?:[0-9a-f]{2})*$/u),
      table_kind: z.enum(["program", "section"]),
      table_index: uint,
      note: range,
      descriptor: range,
    }),
  ),
  reason,
  examined_entries: safe.nullable(),
});

/** Local ELF declarations and one explicitly selected separate-debug candidate. */
export const inspectElfDebugLinkInputSchema = z.strictObject({
  path: localPathStringSchema,
  candidate_path: localPathStringSchema.optional(),
  max_file_bytes: positive
    .default(67108864)
    .describe(
      "Maximum fully retained source image bytes; unchanged limits reproduce a refusal.",
    ),
  max_candidate_file_bytes: positive
    .default(67108864)
    .describe(
      "Independent maximum fully retained candidate bytes; no implicit debug-file search or prefix fallback.",
    ),
  max_entries: uint
    .default(128)
    .describe(
      "Note occurrences examined per file, including aliases. Zero can establish absence on an image with no notes.",
    ),
  max_decoded_bytes: positive
    .default(16777216)
    .describe(
      "Shared expanded-representation budget for source and optional candidate decoding, names and derived paths.",
    ),
});
export type InspectElfDebugLinkInput = z.output<
  typeof inspectElfDebugLinkInputSchema
>;

/** Declared identities and conditional comparisons; matching is not semantic equivalence. */
export const elfDebugLinkSchema = z.strictObject({
  artifact,
  format: z.enum(["elf32", "elf64"]),
  byte_order: z.enum(["little", "big"]),
  machine: uint,
  type: uint,
  type_name: z.enum(ELF_OBJECT_TYPE_NAMES),
  sections: z.array(
    z.strictObject({
      index: uint,
      name: z.enum([".gnu_debuglink", ".gnu_debugaltlink", ".gnu_debugdata"]),
      type: uint,
      flags_hex: z.string().regex(/^0x[0-9a-f]+$/u),
      declared_location: z.strictObject({
        offset_hex: z.string().regex(/^0x[0-9a-f]+$/u),
        bytes_hex: z.string().regex(/^0x[0-9a-f]+$/u),
      }),
      location: range.nullable(),
      sha256: digestSchema.nullable(),
    }),
  ),
  debuglink: z.strictObject({
    ...declaration,
    filename: filename.nullable(),
    crc32_hex: crc.nullable(),
  }),
  debugaltlink: z.strictObject({
    ...declaration,
    filename: filename.nullable(),
    build_id_hex: hex.nullable(),
  }),
  debugdata: z.strictObject({
    ...declaration,
    xz_magic: z.boolean().nullable(),
  }),
  build_id: buildId,
  lookup_paths: z.array(
    z.strictObject({
      kind: z.enum([
        "same_directory",
        "debug_subdirectory",
        "global_debug_directory",
        "build_id",
        "alt_build_id",
      ]),
      path: z.string().min(1),
      origin: z.literal("conventional-gnu"),
      trust: z.literal("untrusted-derived"),
    }),
  ),
  candidate: z
    .strictObject({
      artifact,
      crc32_hex: crc,
      elf_status: z.enum(["decoded", "not_elf", "malformed", "unsupported"]),
      format: z.enum(["elf32", "elf64"]).nullable(),
      byte_order: z.enum(["little", "big"]).nullable(),
      debug_info: z.enum(["present", "absent", "unknown", "not_elf"]),
      symtab: z.enum(["present", "absent", "unknown", "not_elf"]),
      build_id: buildId,
      limitations: z.array(z.string()),
    })
    .nullable(),
  verification: z
    .strictObject({
      candidate_path: z.string().min(1),
      status: z.enum([
        "matches",
        "partial_match",
        "does_not_match",
        "cannot_verify",
        "incomplete",
      ]),
      reason,
      crc32: z.strictObject({
        status: z.enum(["match", "mismatch", "unavailable"]),
        expected_hex: crc.nullable(),
        observed_hex: crc.nullable(),
        reason,
      }),
      build_id: z.strictObject({
        status: z.enum(["match", "mismatch", "unavailable"]),
        binary_hex: hex.nullable(),
        candidate_hex: hex.nullable(),
        reason,
      }),
    })
    .nullable(),
  coverage: z.strictObject({
    status: z.enum(["complete", "partial"]),
    examined_sections: uint,
    section_names: z.enum(["complete", "partial", "unavailable"]),
    examined_note_entries: safe.nullable(),
  }),
  limitations: z.array(z.string()),
});
export type ElfDebugLink = z.output<typeof elfDebugLinkSchema>;
