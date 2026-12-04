import {
  rawBinarySelectionInputSchema,
  type RawBinarySelectionInput,
} from "../domain/rawBinary.js";
import { isAbsolute } from "node:path";
import {
  targetFormatHintSchema,
  type TargetFormatHint,
} from "../domain/targetFormatSelection.js";
import { analysisProviderSelectorSchema } from "../contracts/providerSelection.js";
import type { AnalysisProviderSelector } from "../contracts/providerSelection.js";
import type { Logger } from "pino";
import { localPathStringSchema } from "../domain/localPath.js";

export const providerSelectionOption = analysisProviderSelectorSchema
  .optional()
  .describe(
    "Bind deep analysis to a provider ID or use deterministic auto selection",
  );

/** Caller-selected native or flash-carrier interpretation. */
export const formatSelectionOption = targetFormatHintSchema
  .optional()
  .describe(
    "Explicit dos-com, esp-flash-image, raw-binary or gamecube-dol interpretation",
  );

export const binaryLoadCliOptions = {
  architecture: rawBinarySelectionInputSchema.shape.architecture.optional(),
  "load-address": rawBinarySelectionInputSchema.shape.load_address.optional(),
  "entry-point": rawBinarySelectionInputSchema.shape.entry_point
    .optional()
    .describe(
      "Required raw instruction entry; optional matching DOL header entry. Original spelling is preserved.",
    ),
};
export type BinaryLoadCliSelection = {
  readonly architecture?: RawBinarySelectionInput["architecture"] | undefined;
  readonly "load-address"?: string | undefined;
  readonly "entry-point"?: string | undefined;
};
export const cliBinaryLoadSelection = (
  input: BinaryLoadCliSelection,
): Partial<RawBinarySelectionInput> | undefined =>
  input.architecture === undefined &&
  input["load-address"] === undefined &&
  input["entry-point"] === undefined
    ? undefined
    : {
        ...(input.architecture === undefined
          ? {}
          : { architecture: input.architecture }),
        ...(input["load-address"] === undefined
          ? {}
          : { load_address: input["load-address"] }),
        ...(input["entry-point"] === undefined
          ? {}
          : { entry_point: input["entry-point"] }),
      };

/** Staging root for container-member opens like `/path/app.apk#classes.dex`. */
export const stagingDirSelectionOption = localPathStringSchema
  .refine(isAbsolute, {
    message: "staging-dir must be an absolute local directory path",
  })
  .describe(
    "Absolute directory that receives container members extracted for member-target opens (path like /path/app.apk#classes.dex); default stages beside the container",
  )
  .optional()
  .describe(
    "Absolute directory that receives container members extracted for member-target opens (path like /path/app.apk#classes.dex); default stages beside the container",
  );

/** Execution settings shared by direct-analysis CLI commands. */
export type directAnalysisSettings = {
  readonly snapshotPath?: string | undefined;
  readonly providerId?: AnalysisProviderSelector | undefined;
  readonly formatHint?: TargetFormatHint | undefined;
  readonly loadSelection?: Partial<RawBinarySelectionInput> | undefined;
  readonly stagingDir?: string | undefined;
};

export const directAnalysisOptions = (
  logger: Logger,
  settings: directAnalysisSettings = {},
) => ({
  logger,
  snapshotPath: settings.snapshotPath,
  ...(settings.loadSelection === undefined
    ? {}
    : { loadSelection: settings.loadSelection }),
  ...(settings.formatHint === undefined
    ? {}
    : { formatHint: settings.formatHint }),
  ...(settings.providerId === undefined
    ? {}
    : { providerId: settings.providerId }),
  ...(settings.stagingDir === undefined
    ? {}
    : { stagingDir: settings.stagingDir }),
});
