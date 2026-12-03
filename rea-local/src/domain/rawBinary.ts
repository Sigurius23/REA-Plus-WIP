// Selectively adapted from upstream REA f7849cad3fe3bffb207b4dc30f34394978c20297.
import { z } from "zod";
import { err, ok, type Result } from "./result.js";

/** Fixed raw-analysis profiles; family names do not identify a board or compiler. */
export const RAW_BINARY_ARCHITECTURES = [
  "x86",
  "x86_64",
  "arm",
  "arm64",
  "6502",
  "m68k",
] as const;
export const rawBinaryArchitectureSchema = z.enum(RAW_BINARY_ARCHITECTURES);
export type RawBinaryArchitecture = z.infer<typeof rawBinaryArchitectureSchema>;
const ADDRESS = /^0x[0-9A-Fa-f]{1,16}$/u;
/** An explicit address, never converted through a potentially lossy JS number. */
export const rawBinaryAddressSchema = z.string().regex(ADDRESS, {
  message: "Expected a 0x-prefixed hexadecimal address of at most 64 bits",
});

/** Complete caller declaration; neither address is guessed from the other. */
export const rawBinarySelectionInputSchema = z.strictObject({
  architecture: rawBinaryArchitectureSchema.describe(
    "Explicit raw-analysis CPU profile. ARM is A32 little-endian; arm64, x86, x86_64 and 6502 are little-endian; m68k uses the Ghidra default 68040-superset big-endian profile. No board, original compiler or Thumb mode is inferred.",
  ),
  load_address: rawBinaryAddressSchema.describe(
    "Address where complete file offset 0 is mapped. Independent from entry_point; required with format=raw-binary.",
  ),
  entry_point: rawBinaryAddressSchema.describe(
    "Explicit instruction entry within the mapped file, independently selected from load_address. Required with format=raw-binary; no Thumb pointer adjustment occurs.",
  ),
});
export type RawBinarySelectionInput = z.infer<
  typeof rawBinarySelectionInputSchema
>;

const admissionShapeSchema = z.strictObject({
  architecture: rawBinaryArchitectureSchema,
  loadAddress: rawBinaryAddressSchema,
  loadAddressSource: rawBinaryAddressSchema,
  entryPoint: rawBinaryAddressSchema,
  entryPointSource: rawBinaryAddressSchema,
  fileBytes: z.number().int().positive(),
});
/** Canonical load identity alongside the exact original caller spelling. */
export type RawBinaryAdmission = z.infer<typeof admissionShapeSchema>;
/** The shared persisted binding refuses source/canonical drift or invalid extents. */
export const rawBinaryAdmissionSchema = admissionShapeSchema.superRefine(
  (value, context) => {
    const admitted = admitRawBinary({
      architecture: value.architecture,
      loadAddress: value.loadAddressSource,
      entryPoint: value.entryPointSource,
      fileBytes: value.fileBytes,
    });
    if (!admitted.ok) {
      context.addIssue({ code: "custom", message: admitted.error.reason });
      return;
    }
    for (const key of ["loadAddress", "entryPoint"] as const)
      if (value[key] !== admitted.value[key])
        context.addIssue({
          code: "custom",
          path: [key],
          message: `${key} does not match the canonical original declaration`,
        });
  },
);
export interface RawBinaryAdmissionRejection {
  readonly reason: string;
  readonly constraint: "load_selection_rejected" | "file_format_rejected";
}
const rejectedSelection = (
  reason: string,
): Result<never, RawBinaryAdmissionRejection> =>
  err({ reason, constraint: "load_selection_rejected" });
const maximumAddress = (architecture: RawBinaryArchitecture): bigint => {
  if (architecture === "6502") return 0xffffn;
  if (architecture === "x86_64" || architecture === "arm64")
    return 0xffffffffffffffffn;
  return 0xffffffffn;
};

/** Admit a whole-file mapping and a separate entry without board or ABI guesses. */
export const admitRawBinary = (input: {
  readonly architecture: unknown;
  readonly loadAddress: unknown;
  readonly entryPoint: unknown;
  readonly fileBytes: number;
}): Result<RawBinaryAdmission, RawBinaryAdmissionRejection> => {
  const architecture = rawBinaryArchitectureSchema.safeParse(
    input.architecture,
  );
  if (!architecture.success)
    return rejectedSelection(
      "raw-binary requires architecture x86, x86_64, arm, arm64, 6502 or m68k",
    );
  if (typeof input.loadAddress !== "string" || !ADDRESS.test(input.loadAddress))
    return rejectedSelection(
      "raw-binary requires load_address as a 0x-prefixed hexadecimal address of at most 64 bits",
    );
  if (typeof input.entryPoint !== "string" || !ADDRESS.test(input.entryPoint))
    return rejectedSelection(
      "raw-binary requires entry_point as a 0x-prefixed hexadecimal address of at most 64 bits",
    );
  if (!Number.isSafeInteger(input.fileBytes) || input.fileBytes < 1)
    return err({
      reason: "raw-binary requires a positive safe integral file-byte length",
      constraint: "file_format_rejected",
    });
  const base = BigInt(input.loadAddress),
    entry = BigInt(input.entryPoint),
    last = base + BigInt(input.fileBytes) - 1n,
    maximum = maximumAddress(architecture.data);
  if (base > maximum || last > maximum)
    return rejectedSelection(
      `raw-binary mapping from ${input.loadAddress} must fit the ${architecture.data} address width`,
    );
  if (entry < base || entry > last)
    return rejectedSelection(
      "raw-binary entry_point must lie within the complete file mapping selected by load_address",
    );
  if (
    (architecture.data === "arm" || architecture.data === "arm64") &&
    entry % 4n !== 0n
  )
    return rejectedSelection(
      `raw-binary ${architecture.data} entry_point must be 4-byte aligned${
        architecture.data === "arm" && entry % 2n === 1n
          ? "; an odd address can be a Thumb function pointer, but this profile decodes A32 ARM state only, so Thumb is unsupported and the entry is not adjusted"
          : ""
      }`,
    );
  if (architecture.data === "m68k" && entry % 2n !== 0n)
    return rejectedSelection(
      "raw-binary m68k entry_point must be 2-byte aligned",
    );
  return ok({
    architecture: architecture.data,
    loadAddress: `0x${base.toString(16)}`,
    loadAddressSource: input.loadAddress,
    entryPoint: `0x${entry.toString(16)}`,
    entryPointSource: input.entryPoint,
    fileBytes: input.fileBytes,
  });
};
