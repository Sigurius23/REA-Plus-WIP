import {
  rawBinarySelectionInputSchema,
  rawBinaryAddressSchema,
} from "../domain/rawBinary.js";
import { isAbsolute } from "node:path";
import {
  espFlashSelectionInputSchema,
  targetFormatHintSchema,
} from "../domain/targetFormatSelection.js";
import { localPathStringSchema } from "../domain/localPath.js";
import { z } from "zod";
import { analysisProviderSelectorSchema } from "./providerSelection.js";

/** Caller-supplied analysis snapshot path; must name its destination absolutely. */
const snapshotPathSchema = localPathStringSchema
  .refine(isAbsolute, {
    message:
      "snapshot_path must be an absolute local filesystem path (for example /tmp/rea/analysis.json or C:\\rea\\analysis.json)",
  })
  .describe(
    "Absolute local filesystem path for the analysis snapshot; relative paths are rejected.",
  );

/** Caller-supplied analysis target path; must name the target absolutely. */
const binaryTargetPathSchema = localPathStringSchema
  .refine(isAbsolute, {
    message:
      "path must be an absolute local filesystem path (for example /tmp/fixture.bin or C:\\analysis\\fixture.bin)",
  })
  .describe(
    "Absolute local filesystem path for the analysis target; relative paths are rejected.",
  );

/** Caller-supplied staging root for container-member extraction; must be absolute. */
const stagingDirSchema = localPathStringSchema
  .refine(isAbsolute, {
    message:
      "staging_dir must be an absolute local directory path (for example /tmp/rea/staging or C:\\rea\\staging)",
  })
  .describe(
    "Absolute local directory that receives container members extracted for member-target opens (path like /path/app.apk#classes.dex); omission stages beside the container.",
  );

/** Input contract for opening a target with an optional staged snapshot. */
const ordinaryOpenBinaryInputSchema = z
  .strictObject({
    path: binaryTargetPathSchema,
    ...espFlashSelectionInputSchema.shape,
    staging_dir: stagingDirSchema.optional(),
    format: targetFormatHintSchema
      .exclude(["raw-binary", "gamecube-dol"])
      .optional()
      .describe(
        "Explicit dos-com or esp-flash-image interpretation; omission preserves header-based detection",
      ),
    provider_id: analysisProviderSelectorSchema.optional(),
    snapshot_path: snapshotPathSchema.optional(),
  })
  .superRefine((input, context) => {
    if (input.format !== "esp-flash-image")
      for (const key of ["flash_offset", "partition_table_offset"] as const)
        if (input[key] !== undefined)
          context.addIssue({
            code: "custom",
            path: [key],
            message: "Flash offsets require format=esp-flash-image",
          });
  });

/** Raw interpretation requires all mapping declarations in the advertised schema. */
export const openBinaryInputSchema = z.discriminatedUnion("format", [
  ordinaryOpenBinaryInputSchema,
  z.strictObject({
    path: binaryTargetPathSchema,
    format: z.literal("raw-binary"),
    ...rawBinarySelectionInputSchema.shape,
    provider_id: analysisProviderSelectorSchema.optional(),
    snapshot_path: snapshotPathSchema.optional(),
  }),
  z.strictObject({
    path: binaryTargetPathSchema,
    format: z.literal("gamecube-dol"),
    entry_point: rawBinaryAddressSchema
      .exactOptional()
      .describe(
        "Optional entry declaration; must equal the DOL header entry. Original spelling and omission are preserved.",
      ),
    provider_id: analysisProviderSelectorSchema.optional(),
    snapshot_path: snapshotPathSchema.optional(),
  }),
]);

/** Input contract for closing a target after an optional atomic snapshot. */
export const closeBinaryInputSchema = z.strictObject({
  snapshot_path: snapshotPathSchema.optional(),
  overwrite: z.boolean().default(false),
});
