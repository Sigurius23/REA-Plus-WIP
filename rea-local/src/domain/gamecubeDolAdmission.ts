import { z } from "zod";
import { canonicalJson } from "./comparisonSemantics.js";
import { rawBinaryAddressSchema } from "./rawBinary.js";
import { err, ok, type Result } from "./result.js";
import {
  DOL_HEADER_SIZE,
  DOL_MAX_FILE_BYTES,
  dolLoadPolicyRejection,
  parseDolHeader,
  type DolHeader,
} from "./gamecubeDol.js";

export const GAMECUBE_DOL_ARCHITECTURE = "powerpc";

/** Header-derived map alongside the exact optional caller entry declaration. */
export type GamecubeDolAdmission = {
  readonly architecture: typeof GAMECUBE_DOL_ARCHITECTURE;
  readonly fileBytes: number;
  readonly entryPoint: string;
  readonly entryPointSource: "dol-header";
  readonly requestedEntryPoint?: string;
  readonly header: DolHeader;
};

export interface GamecubeDolAdmissionRejection {
  readonly reason: string;
  readonly constraint: "load_selection_rejected" | "file_format_rejected";
}

/** Admit explicit DOL selection without identifying a board, runtime or compiler. */
export const admitGamecubeDol = (input: {
  readonly bytes: Uint8Array;
  readonly fileSize?: number;
  readonly entryPoint?: unknown;
}): Result<GamecubeDolAdmission, GamecubeDolAdmissionRejection> => {
  const fileBytes = input.fileSize ?? input.bytes.length;
  const parsed = parseDolHeader(input.bytes, fileBytes);
  if (!parsed.ok)
    return err({
      reason: `gamecube-dol header rejected: ${parsed.error}`,
      constraint: "file_format_rejected",
    });
  const policy = dolLoadPolicyRejection(parsed.value, fileBytes);
  if (policy !== undefined)
    return err({ reason: policy, constraint: "load_selection_rejected" });
  const entryPoint = `0x${parsed.value.entryPoint.toString(16)}`;
  let requestedEntryPoint: string | undefined;
  if (input.entryPoint !== undefined) {
    const requested = rawBinaryAddressSchema.safeParse(input.entryPoint);
    if (!requested.success)
      return err({
        reason:
          "gamecube-dol entry_point must be a 0x-prefixed hexadecimal address of at most 64 bits",
        constraint: "load_selection_rejected",
      });
    if (BigInt(requested.data) !== BigInt(parsed.value.entryPoint))
      return err({
        reason: `gamecube-dol entry_point ${requested.data} conflicts with the DOL header entry ${entryPoint}`,
        constraint: "load_selection_rejected",
      });
    requestedEntryPoint = requested.data;
  }
  return ok({
    architecture: GAMECUBE_DOL_ARCHITECTURE,
    fileBytes,
    entryPoint,
    entryPointSource: "dol-header",
    ...(requestedEntryPoint === undefined ? {} : { requestedEntryPoint }),
    header: parsed.value,
  });
};

const uint32 = z.number().int().min(0).max(0xffff_ffff);
const HEADER_HEX = /^[0-9a-f]{512}$/u;
const range = z.strictObject({ address: uint32, size: uint32 });
const sectionFields = { fileOffset: uint32, address: uint32, size: uint32 };
const section = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("text"),
    index: z.number().int().min(0).max(6),
    ...sectionFields,
  }),
  z.strictObject({
    kind: z.literal("data"),
    index: z.number().int().min(0).max(10),
    ...sectionFields,
  }),
]);
const admissionShape = z.strictObject({
  architecture: z.literal(GAMECUBE_DOL_ARCHITECTURE),
  fileBytes: z.number().int().min(DOL_HEADER_SIZE).max(DOL_MAX_FILE_BYTES),
  entryPoint: z.string().regex(/^0x(?:0|[1-9a-f][0-9a-f]{0,7})$/u),
  entryPointSource: z.literal("dol-header"),
  requestedEntryPoint: rawBinaryAddressSchema.exactOptional(),
  header: z.strictObject({
    rawHeaderHex: z.string().regex(HEADER_HEX),
    sections: z.array(section).max(18),
    bss: range,
    bssGaps: z.array(range).max(12),
    bssOverlaps: z.array(z.number().int().min(0).max(10)).max(11),
    entryPoint: uint32,
  }),
});

// The installed Zod array parser walks/clones elements before maxItems checks.
// A documented preprocess enforces physical format bounds before that work.
const boundedAdmission = z.preprocess((value, context) => {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return value;
  const header: unknown = (value as Record<string, unknown>).header;
  if (typeof header !== "object" || header === null || Array.isArray(header))
    return value;
  const fields = header as Record<string, unknown>;
  let issue: { readonly field: string; readonly message: string } | undefined;
  if (
    typeof fields.rawHeaderHex === "string" &&
    (fields.rawHeaderHex.length !== 512 ||
      !HEADER_HEX.test(fields.rawHeaderHex))
  )
    issue = {
      field: "rawHeaderHex",
      message:
        "DOL raw header must contain exactly 512 lowercase hexadecimal characters",
    };
  for (const [field, maximum] of [
    ["sections", 18],
    ["bssGaps", 12],
    ["bssOverlaps", 11],
  ] as const) {
    if (issue !== undefined) break;
    const collection = fields[field];
    if (Array.isArray(collection) && collection.length > maximum)
      issue = {
        field,
        message: `DOL ${field} exceeds its physical format bound ${maximum}`,
      };
  }
  if (issue !== undefined) {
    context.addIssue({
      code: "custom",
      path: ["header", issue.field],
      message: issue.message,
    });
    return z.NEVER;
  }
  return value;
}, admissionShape);

/** Persisted boundaries reject source/derived drift; they never repair it silently. */
export const gamecubeDolAdmissionSchema: z.ZodType<GamecubeDolAdmission> =
  boundedAdmission.superRefine((value, context) => {
    const bytes = Uint8Array.from(
      value.header.rawHeaderHex.match(/../gu) ?? [],
      (pair) => Number.parseInt(pair, 16),
    );
    const admitted = admitGamecubeDol({
      bytes,
      fileSize: value.fileBytes,
      ...(value.requestedEntryPoint === undefined
        ? {}
        : { entryPoint: value.requestedEntryPoint }),
    });
    if (!admitted.ok) {
      context.addIssue({ code: "custom", message: admitted.error.reason });
      return;
    }
    if (
      canonicalJson(value, "DOL binding") !==
      canonicalJson(admitted.value, "DOL binding")
    )
      context.addIssue({
        code: "custom",
        message:
          "DOL binding does not match the canonical header and caller declaration",
      });
  });
