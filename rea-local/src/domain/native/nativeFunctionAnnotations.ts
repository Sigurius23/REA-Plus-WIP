import { z } from "zod";
import { functionDossierSchema } from "../hopperValues.js";
import {
  droppedCQualifierSchema,
  droppedCQualifiersDescription,
} from "./nativeDataType.js";

export const DEFAULT_GHIDRA_SIGNATURE_MAX_UTF16 = 2048;
export const MAXIMUM_GHIDRA_SIGNATURE_MAX_UTF16 = 4096;
export const DEFAULT_GHIDRA_SIGNATURE_PARENTHESIS_DEPTH = 8;
export const MAXIMUM_GHIDRA_SIGNATURE_PARENTHESIS_DEPTH = 12;

/** One explicit function's analyst-authored metadata changes. */
export const nativeFunctionAnnotationsInputSchema = z
  .strictObject({
    procedure: z.string().min(1),
    name: z.string().min(1).optional(),
    comment: z
      .string()
      .optional()
      .describe("Regular entry comment; empty text clears it"),
    inline_comment: z
      .string()
      .optional()
      .describe("Inline entry comment; empty text clears it"),
    signature: z
      .string()
      .min(1)
      .optional()
      .describe(
        "One C prototype using existing unambiguous database types. Its function name is a placeholder; rename with name. Define missing types with define_native_data_types first. Function-pointer parameters must use existing typedefs.",
      ),
    signature_max_utf16: z
      .int()
      .min(1)
      .max(MAXIMUM_GHIDRA_SIGNATURE_MAX_UTF16)
      .optional()
      .describe(
        `Signature parser admission in UTF-16 units (default ${String(DEFAULT_GHIDRA_SIGNATURE_MAX_UTF16)}). The parser cannot be cancelled in process.`,
      ),
    parenthesis_max_depth: z
      .int()
      .min(1)
      .max(MAXIMUM_GHIDRA_SIGNATURE_PARENTHESIS_DEPTH)
      .optional()
      .describe(
        `Maximum signature parenthesis nesting (default ${String(DEFAULT_GHIDRA_SIGNATURE_PARENTHESIS_DEPTH)}).`,
      ),
  })
  .refine(
    (value) =>
      value.name !== undefined ||
      value.comment !== undefined ||
      value.inline_comment !== undefined ||
      value.signature !== undefined,
    "Supply at least one annotation change",
  )
  .refine(
    (value) =>
      value.signature_max_utf16 === undefined || value.signature !== undefined,
    {
      path: ["signature_max_utf16"],
      message: "Supply signature with signature_max_utf16",
    },
  )
  .refine(
    (value) =>
      value.parenthesis_max_depth === undefined ||
      value.signature !== undefined,
    {
      path: ["parenthesis_max_depth"],
      message: "Supply signature with parenthesis_max_depth",
    },
  );

/** Readback and refreshed analysis after one atomic metadata edit. */
export const nativeFunctionAnnotationsSchema = z
  .strictObject({
    annotations: z.strictObject({
      address: z.string().min(1),
      name: z.string().min(1),
      comment: z.string().nullable(),
      inline_comment: z.string().nullable(),
      signature: z
        .string()
        .min(1)
        .describe(
          "Formal database prototype after the edit, excluding storage-derived parameters",
        ),
      signature_source: z
        .string()
        .min(1)
        .describe("user_defined identifies a caller-authored prototype"),
      calling_convention: z
        .string()
        .min(1)
        .describe("Database parameter-storage convention, or unknown"),
    }),
    dossier: functionDossierSchema,
    dropped_qualifiers: z
      .array(
        droppedCQualifierSchema.safeExtend({
          parameter_index: z
            .int()
            .nonnegative()
            .nullable()
            .describe("Zero-based parameter, or null for the return type"),
        }),
      )
      .min(1)
      .optional()
      .describe(droppedCQualifiersDescription),
    effects: z.strictObject({
      scope: z.literal("session-analysis-database"),
      source_bytes_modified: z.literal(false),
      persists_after_close: z.boolean(),
    }),
  })
  .superRefine((value, context) => {
    if (
      value.annotations.address !== value.dossier.procedure.address ||
      value.annotations.name !== value.dossier.procedure.name
    )
      context.addIssue({
        code: "custom",
        message:
          "Annotation readback disagrees with refreshed function identity",
      });
  });
