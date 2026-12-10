import {
  ghidraMipsSoftFloatModuleSchema,
  ghidraMipsSoftFloatLanguage,
} from "./GhidraMipsSoftFloat.js";
import { isGhidraRv32SoftFloatTarget } from "./GhidraRiscvProfile.js";
import { ghidraRiscvSoftFloatModuleSchema } from "./GhidraRiscvSoftFloat.js";
import {
  ghidraMipsGnuLimitations,
  isGhidraMipsSoftFloatTarget,
} from "./GhidraMipsProfile.js";
import { isDeepStrictEqual } from "node:util";
import { ghidraRawBinaryLanguage } from "./GhidraRawBinaryLanguage.js";
import {
  GHIDRA_GAMECUBE_DOL_LANGUAGE,
  GHIDRA_GAMECUBE_DOL_LIMITATIONS,
  ghidraDolProfileParameters,
} from "./GhidraDolProfile.js";
import { gamecubeDolAdmissionSchema } from "../domain/gamecubeDolAdmission.js";
import {
  ghidraHeaderPinnedElfProfile,
  isGhidraHeaderPinnedElfTarget,
  isGhidraHeaderPinnedElfSelection,
} from "./GhidraProcessorProfile.js";
import { createAnalysisProfile } from "../domain/analysisProfile.js";
import { ghidraCheckpointSelectionSchema } from "./GhidraCheckpoint.js";
import { analysisErrorWithCleanupFailure } from "../domain/analysisErrorCleanup.js";
import { fileURLToPath } from "node:url";
import { basename } from "node:path";
import { ghidraProjectCommitmentSchema } from "./GhidraProjectSnapshot.js";
import { ConfigurationError } from "../domain/configurationErrors.js";

import {
  createAnalysisExecution,
  type AnalysisClient,
  type AnalysisClientContext,
  type AnalysisOperation,
} from "../application/AnalysisProvider.js";
import type { AppConfig } from "../config/types.js";
import {
  ghidraSeedCommitmentSchema,
  ghidraSeedFailure,
  ghidraSeedLimitations,
} from "./GhidraAnalysisSeeds.js";
import {
  ghidraProfileLanguageOverride,
  sameGhidraLanguageOverride,
} from "./GhidraAnalysisProfile.js";
import type { AnalysisProfileCommitment } from "../domain/analysisProfile.js";
import type { BinaryTarget } from "../domain/binaryTargetTypes.js";
import {
  AnalysisCancelledError,
  AnalysisArtifactChangedError,
  AnalysisAccessDeniedError,
  AnalysisCapabilityUnavailableError,
  AnalysisInputError,
  AnalysisResourceConstraintError,
  AnalysisTimeoutError,
} from "../domain/analysisErrorCore.js";
import type { AnalysisError } from "../domain/analysisErrorBase.js";
import { jsonValueSchema, type JsonValue } from "../domain/jsonValue.js";
import { ProviderAdapterError } from "../domain/providerAdapterError.js";
import { err, ok, type Result } from "../domain/result.js";
import type { Logger } from "pino";
import { GhidraClient } from "./GhidraClient.js";
import type { GhidraClientOptions } from "./GhidraClientTypes.js";
import {
  isGhidraFunctionOperation,
  parseGhidraFunctionInput,
  parseGhidraFunctionResult,
} from "./GhidraFunctionValues.js";
import {
  isGhidraInventoryOperation,
  parseGhidraInventoryInput,
  parseGhidraInventoryResult,
} from "./GhidraInventoryValues.js";
import {
  ghidraInstallationDiagnostics,
  type GhidraInstallationInspection,
} from "./GhidraInstallation.js";
import {
  isGhidraPspTarget,
  GHIDRA_PSP_LIMITATIONS,
} from "./GhidraPspProfile.js";
import { dalvikLanguageForDex } from "./GhidraDexProfile.js";
import { ghidraPspExtensionSchema } from "./GhidraPspExtension.js";
import { unverifiedGhidraBuildLimitation } from "./GhidraInstallationPolicy.js";
import { GhidraHeadlessLauncher } from "./GhidraLauncher.js";
import { attestGhidraNativeLoadImage } from "./GhidraLoadImageAttest.js";
import {
  NATIVE_AOT_MAX_REPORT_BYTES,
  NATIVE_AOT_MAX_SOURCE_BYTES,
  nativeAotSnapshotOverCapacity,
  parseNativeAotPe,
  type NativeAotPeResult,
} from "../domain/native/nativeAotPe.js";
import {
  ABORTED,
  waitForAbortable,
} from "../application/binary/AbortablePromise.js";
import { nativeLoadImageObservationSchema } from "../domain/native/nativeLoadImage.js";
import {
  GHIDRA_PROVIDER_IDENTITY,
  healthLimitations,
  checkpointLimitations,
  projectLimitations,
  windowsP0Limitations,
  limitationsFor,
} from "./GhidraProviderCapabilities.js";
import type { GhidraSessionError } from "./GhidraSessionError.js";
import { ghidraDiskExhaustion } from "./GhidraDiskExhaustion.js";
import type { GhidraSessionInfo } from "./GhidraSessionValues.js";
import { ghidraExtensionFailure } from "./extensions/GhidraExtensionFailures.js";
import {
  ghidraExtensionSchema,
  validateGhidraExtensionProfile,
  ghidraExtensionLimitations,
} from "./extensions/GhidraExtensions.js";
import {
  windowsNativeAuthorityUnavailableReason,
  hasWindowsNativeAuthority,
} from "../process/WindowsAuthority.js";

/** Production seam for exercising provider projection without a real process. */
export type GhidraProviderClientFactory = (
  options: GhidraClientOptions,
) => Pick<GhidraClient, "start" | "callTool" | "close"> &
  Partial<
    Pick<
      GhidraClient,
      | "runtimeLineage"
      | "readTargetSnapshot"
      | "hashTargetSnapshot"
      | "hashTargetSnapshotRanges"
    >
  >;

type GhidraProviderClientInstance = ReturnType<GhidraProviderClientFactory>;

type NativeAotSnapshotOwner = {
  readonly derive: (
    imageBase: string,
    operation: AnalysisOperation,
    callerSignal: AbortSignal | undefined,
    observations: JsonValue,
  ) => Promise<Result<NativeAotPeResult, AnalysisError>>;
  readonly readTypeDetail: (
    address: string,
  ) => ReturnType<NativeAotPeResult["readTypeDetail"]>;
  readonly close: () => void;
};

/** Own one session's captured PE snapshot and immutable NativeAOT derivation. */
const createNativeAotSnapshotOwner = (input: {
  readonly client: GhidraProviderClientInstance;
  readonly target: BinaryTarget;
  readonly startupTimeoutMs: number;
}): NativeAotSnapshotOwner => {
  const { client, target, startupTimeoutMs } = input;
  const controller = new AbortController();
  let identity: string | undefined;
  let result: NativeAotPeResult | undefined;
  let pending:
    | {
        readonly identity: string;
        readonly promise: Promise<Result<NativeAotPeResult, AnalysisError>>;
      }
    | undefined;
  let closed = false;
  let identityConflict = false;
  let identityConflictObservation:
    | { readonly imageBase: string; readonly observations: JsonValue }
    | undefined;
  const identityError = (
    operation: AnalysisOperation,
    reason: string,
    observedBase: string,
    observations: JsonValue,
  ): AnalysisError =>
    new ProviderAdapterError("ghidra", operation, {
      diagnostics: {
        reason,
        artifact_sha256: target.sha256,
        bound_image_base:
          identity === undefined
            ? null
            : `0x${identity.slice(target.sha256.length + 1)}`,
        observed_image_base: observedBase,
        measured_observation: observations,
        conflicting_image_base: identityConflictObservation?.imageBase ?? null,
        conflicting_observation:
          identityConflictObservation?.observations ?? null,
      },
    });
  const identityConflictFailure = (
    operation: AnalysisOperation,
    observedBase: string,
    observations: JsonValue,
  ): Result<NativeAotPeResult, AnalysisError> => {
    return err(
      identityError(
        operation,
        "The Ghidra session reported conflicting loaded image bases; reopen the analysis session to establish a new identity.",
        observedBase,
        observations,
      ),
    );
  };
  const derive = async (
    imageBase: string,
    operation: AnalysisOperation,
    callerSignal: AbortSignal | undefined,
    observations: JsonValue,
  ): Promise<Result<NativeAotPeResult, AnalysisError>> => {
    if (callerSignal?.aborted || closed)
      return err(new AnalysisCancelledError(operation));
    if (identityConflict)
      return identityConflictFailure(operation, imageBase, observations);
    if (controller.signal.aborted)
      return err(new AnalysisCancelledError(operation));
    let normalizedBase: string;
    try {
      normalizedBase = BigInt(imageBase).toString(16);
    } catch (cause: unknown) {
      return err(
        new ProviderAdapterError("ghidra", operation, {
          diagnostics: {
            reason:
              "Ghidra returned an invalid loaded image base for NativeAOT identity binding.",
            artifact_sha256: target.sha256,
            observed_image_base: imageBase,
            measured_observation: observations,
          },
          cause,
        }),
      );
    }
    const key = `${target.sha256}:${normalizedBase}`;
    if (identity !== undefined && identity !== key) {
      identityConflict = true;
      identityConflictObservation = { imageBase, observations };
      result = undefined;
      controller.abort();
      return err(
        identityError(
          operation,
          "The Ghidra session reported a different loaded image base after NativeAOT metadata was bound to its captured snapshot; reopen the analysis session to establish a new identity.",
          imageBase,
          observations,
        ),
      );
    }
    identity ??= key;
    if (result !== undefined) {
      const settled = await waitForAbortable(
        Promise.resolve(ok(result)),
        callerSignal,
      );
      if (closed) return err(new AnalysisCancelledError(operation));
      if (identityConflict)
        return identityConflictFailure(operation, imageBase, observations);
      if (controller.signal.aborted)
        return err(new AnalysisCancelledError(operation));
      return settled === ABORTED
        ? err(new AnalysisCancelledError(operation))
        : settled;
    }
    if (pending !== undefined && pending.identity !== key)
      return err(
        identityError(
          operation,
          "A NativeAOT snapshot derivation is already bound to a different loaded image base.",
          imageBase,
          observations,
        ),
      );
    if (pending === undefined) {
      const promise: Promise<Result<NativeAotPeResult, AnalysisError>> =
        (async () => {
          try {
            if (client.readTargetSnapshot === undefined)
              return err(
                new ProviderAdapterError("ghidra", operation, {
                  diagnostics: {
                    reason:
                      "The Ghidra client does not expose its immutable target snapshot for NativeAOT metadata inspection.",
                  },
                }),
              );
            const snapshot = await client.readTargetSnapshot(
              NATIVE_AOT_MAX_SOURCE_BYTES,
              controller.signal,
            );
            if (!snapshot.ok)
              return err(
                projectSessionError(
                  operation,
                  snapshot.error,
                  startupTimeoutMs,
                ),
              );
            if (closed) return err(new AnalysisCancelledError(operation));
            if (identityConflict)
              return identityConflictFailure(
                operation,
                imageBase,
                observations,
              );
            if (controller.signal.aborted)
              return err(new AnalysisCancelledError(operation));
            const parsed =
              snapshot.value.kind === "over-capacity"
                ? {
                    summary: nativeAotSnapshotOverCapacity(
                      target.sha256,
                      snapshot.value.sourceBytesAtLeast,
                      NATIVE_AOT_MAX_REPORT_BYTES,
                    ),
                    readTypeDetail: () => undefined,
                  }
                : parseNativeAotPe(
                    snapshot.value.bytes,
                    target.sha256,
                    NATIVE_AOT_MAX_REPORT_BYTES,
                    imageBase,
                  );
            if (closed) return err(new AnalysisCancelledError(operation));
            if (identityConflict)
              return identityConflictFailure(
                operation,
                imageBase,
                observations,
              );
            if (controller.signal.aborted)
              return err(new AnalysisCancelledError(operation));
            return ok(parsed);
          } catch (cause: unknown) {
            return err(
              new ProviderAdapterError("ghidra", operation, {
                diagnostics: {
                  reason:
                    cause instanceof Error
                      ? cause.message
                      : "NativeAOT metadata could not be derived from the captured target snapshot.",
                },
                cause,
              }),
            );
          }
        })();
      const current = { identity: key, promise };
      pending = current;
      void promise.then((settled) => {
        if (pending !== current) return;
        pending = undefined;
        if (settled.ok && !closed && !identityConflict) result = settled.value;
      });
    }
    const settled = await waitForAbortable(pending.promise, callerSignal);
    if (closed) return err(new AnalysisCancelledError(operation));
    if (identityConflict)
      return identityConflictFailure(operation, imageBase, observations);
    if (controller.signal.aborted)
      return err(new AnalysisCancelledError(operation));
    return settled === ABORTED
      ? err(new AnalysisCancelledError(operation))
      : settled;
  };
  return {
    derive,
    readTypeDetail: (address) =>
      result?.readTypeDetail(address, NATIVE_AOT_MAX_REPORT_BYTES),
    close: () => {
      closed = true;
      controller.abort();
      result = undefined;
      pending = undefined;
    },
  };
};

/** Build one AnalysisClient for an admitted Ghidra target and profile. */
export const createGhidraProviderClient = (input: {
  readonly config: AppConfig;
  readonly environment: Readonly<NodeJS.ProcessEnv>;
  readonly logger: Logger;
  readonly clientFactory: GhidraProviderClientFactory;
  readonly target: BinaryTarget;
  readonly profile?: AnalysisProfileCommitment;
  readonly context?: AnalysisClientContext;
  readonly installation: GhidraInstallationInspection;
}): AnalysisClient => {
  const { config, logger, clientFactory, target, context, installation } =
    input;
  const prerequisites = ghidraClientPrerequisites(
    target,
    input.profile,
    installation,
  );
  if (!prerequisites.ok) return unavailableClient(prerequisites.error);
  const committedProfile = prerequisites.value.profile;
  const selected = ghidraProjectCommitmentSchema
    .optional()
    .safeParse(committedProfile.parameters.existing_project);
  if (
    !selected.success ||
    (config.ghidraExistingProject === undefined) !==
      (selected.data === undefined) ||
    (selected.data !== undefined &&
      (selected.data.configured_path !== config.ghidraExistingProject?.path ||
        selected.data.program_name !==
          (config.ghidraExistingProject?.programName ??
            basename(target.path)) ||
        committedProfile.parameters.import_mode !==
          "verified-existing-project-copy-v1"))
  )
    return unavailableClient(
      new ProviderAdapterError("ghidra", "open_binary", {
        diagnostics: {
          reason:
            "Resolve the selected Ghidra project and exact Program into a fresh analysis profile before opening",
        },
      }),
    );
  const existingProject = selected.data;
  const baseCheckpointParameters = { ...committedProfile.parameters };
  delete baseCheckpointParameters.checkpoint;
  const checkpoint = ghidraCheckpointSelectionSchema
    .optional()
    .safeParse(committedProfile.parameters.checkpoint);
  if (
    !checkpoint.success ||
    checkpoint.data?.configured_directory !== config.ghidraCheckpointDir ||
    (checkpoint.data !== undefined &&
      (existingProject !== undefined ||
        checkpoint.data.target_sha256 !== target.sha256 ||
        checkpoint.data.base_profile_digest !==
          createAnalysisProfile(
            committedProfile.provider,
            baseCheckpointParameters,
          ).digest ||
        installation.platform === "win32"))
  )
    return unavailableClient(
      new ProviderAdapterError("ghidra", "open_binary", {
        diagnostics: {
          reason:
            "Resolve the configured checkpoint and exact saved generation into a fresh analysis profile before opening",
        },
      }),
    );
  const psp = isGhidraPspTarget(target);
  const pspExtension = psp
    ? ghidraPspExtensionSchema.safeParse(
        committedProfile.parameters.psp_extension,
      )
    : null;
  if (
    pspExtension !== null &&
    (!pspExtension.success ||
      committedProfile.parameters.language_id !== "Allegrex:LE:32:default" ||
      committedProfile.parameters.loader !== "PspElfLoader")
  )
    return unavailableClient(
      new ProviderAdapterError("ghidra", "open_binary", {
        diagnostics: {
          reason:
            "Resolve the supported PSP profile and installed Allegrex extension before opening the session.",
        },
      }),
    );
  const extensionProfile = ghidraExtensionSchema
    .array()
    .safeParse(committedProfile.parameters.analysis_extensions ?? []);
  if (
    !extensionProfile.success ||
    (config.ghidraNativeAotJar !== undefined &&
      extensionProfile.data.length === 0)
  )
    return unavailableClient(
      new ProviderAdapterError("ghidra", "open_binary", {
        diagnostics: {
          reason:
            "Resolve the configured Ghidra extensions into an analysis profile before opening the session.",
        },
      }),
    );
  const extensions = extensionProfile.data;
  const seedProfile = ghidraSeedCommitmentSchema
    .optional()
    .safeParse(committedProfile.parameters.analysis_seeds);
  if (
    !seedProfile.success ||
    (config.ghidraSeedFile === undefined) !== (seedProfile.data === undefined)
  )
    return unavailableClient(
      new ProviderAdapterError("ghidra", "open_binary", {
        diagnostics: {
          reason:
            "Resolve REA_GHIDRA_SEED_FILE into an analysis profile before opening the session.",
        },
      }),
    );
  const seeds = seedProfile.data;
  const softFloatModule = ghidraRiscvSoftFloatModuleSchema
    .optional()
    .safeParse(committedProfile.parameters.riscv_soft_float_module);
  if (
    !softFloatModule.success ||
    isGhidraRv32SoftFloatTarget(target) !==
      (softFloatModule.data !== undefined) ||
    (softFloatModule.data !== undefined &&
      softFloatModule.data.ghidra_version !==
        prerequisites.value.providerVersion)
  )
    return unavailableClient(
      new ProviderAdapterError("ghidra", "open_binary", {
        diagnostics: {
          reason:
            "The private RV32 compiler-module commitment is missing or differs from the admitted installation/profile; reopen the selected target.",
        },
      }),
    );

  const mipsSoftFloatModule = ghidraMipsSoftFloatModuleSchema
    .optional()
    .safeParse(committedProfile.parameters.mips_soft_float_module);
  if (
    !mipsSoftFloatModule.success ||
    isGhidraMipsSoftFloatTarget(target) !==
      (mipsSoftFloatModule.data !== undefined) ||
    (mipsSoftFloatModule.data !== undefined &&
      (mipsSoftFloatModule.data.ghidra_version !==
        prerequisites.value.providerVersion ||
        target.architecture !== "mips" ||
        mipsSoftFloatModule.data.language_id !==
          ghidraMipsSoftFloatLanguage(target.mips.byteOrder).languageId))
  )
    return unavailableClient(
      new ProviderAdapterError("ghidra", "open_binary", {
        diagnostics: {
          reason:
            "The private MIPS soft-float compiler-module commitment is missing or differs from the admitted endian/installation/profile; reopen the selected target.",
        },
      }),
    );

  if (
    target.format === "gamecube-dol" ||
    committedProfile.parameters.target_format === "gamecube-dol" ||
    committedProfile.parameters.gamecube_dol !== undefined ||
    committedProfile.parameters.language_selection === "dol-header-map-v1"
  ) {
    const admission = gamecubeDolAdmissionSchema.safeParse(target.gamecubeDol);
    if (
      target.format !== "gamecube-dol" ||
      !admission.success ||
      config.ghidraLanguageOverride !== undefined ||
      config.ghidraCheckpointDir !== undefined ||
      config.ghidraExistingProject !== undefined ||
      config.ghidraNativeAotJar !== undefined ||
      committedProfile.parameters.loader !== "BinaryLoader" ||
      committedProfile.parameters.language_selection !== "dol-header-map-v1" ||
      committedProfile.parameters.language_id !==
        GHIDRA_GAMECUBE_DOL_LANGUAGE.languageId ||
      committedProfile.parameters.compiler_spec_id !==
        GHIDRA_GAMECUBE_DOL_LANGUAGE.compilerSpecId ||
      Object.entries(ghidraDolProfileParameters(target.gamecubeDol)).some(
        ([key, value]) =>
          !isDeepStrictEqual(committedProfile.parameters[key], value),
      )
    )
      return unavailableClient(
        new ProviderAdapterError("ghidra", "open_binary", {
          diagnostics: {
            reason:
              "The committed DOL header/caller declaration, language or configuration differs from the admitted profile; reopen the selected file.",
          },
        }),
      );
  }
  if (
    target.format === "raw-binary" ||
    committedProfile.parameters.target_format === "raw-binary" ||
    committedProfile.parameters.raw_binary !== undefined
  ) {
    const language =
      target.format === "raw-binary"
        ? ghidraRawBinaryLanguage(target.architecture)
        : undefined;
    if (
      target.format !== "raw-binary" ||
      language === undefined ||
      !isDeepStrictEqual(
        committedProfile.parameters.raw_binary,
        target.rawBinary,
      ) ||
      committedProfile.parameters.loader !== "BinaryLoader" ||
      committedProfile.parameters.language_id !== language.languageId ||
      committedProfile.parameters.compiler_spec_id !== language.compilerSpecId
    )
      return unavailableClient(
        new ProviderAdapterError("ghidra", "open_binary", {
          diagnostics: {
            reason:
              "The committed raw mapping/language differs from the admitted target; reopen to establish a new profile.",
          },
        }),
      );
  }
  const headerProfile = ghidraHeaderPinnedElfProfile(target);
  if (
    isGhidraHeaderPinnedElfTarget(target) ||
    isGhidraHeaderPinnedElfSelection(
      committedProfile.parameters.language_selection,
    )
  ) {
    if (
      headerProfile === undefined ||
      config.ghidraLanguageOverride !== undefined ||
      config.ghidraCheckpointDir !== undefined ||
      config.ghidraExistingProject !== undefined ||
      config.ghidraNativeAotJar !== undefined ||
      committedProfile.parameters.loader !== "auto-from-header" ||
      committedProfile.parameters.language_selection !==
        headerProfile.languageSelection ||
      committedProfile.parameters.language_id !==
        headerProfile.language.languageId ||
      committedProfile.parameters.compiler_spec_id !==
        headerProfile.language.compilerSpecId ||
      Object.entries(headerProfile.parameters).some(
        ([key, value]) =>
          !isDeepStrictEqual(committedProfile.parameters[key], value),
      )
    )
      return unavailableClient(
        new ProviderAdapterError("ghidra", "open_binary", {
          diagnostics: {
            reason:
              "The committed pinned ELF metadata/language or import configuration differs from the admitted profile; reopen with the bounded fresh-import configuration.",
          },
        }),
      );
  }
  const languageOverride = ghidraProfileLanguageOverride(
    committedProfile.parameters,
  );
  if (
    !sameGhidraLanguageOverride(languageOverride, config.ghidraLanguageOverride)
  )
    return unavailableClient(
      new ProviderAdapterError("ghidra", "open_binary", {
        diagnostics: {
          reason:
            "The committed analysis profile and REA_GHIDRA_LANGUAGE_ID/REA_GHIDRA_COMPILER_SPEC_ID differ; reopen the target to resolve a new profile.",
        },
      }),
    );
  const effectiveLanguage = headerProfile?.language ?? languageOverride;
  const analysisTimeoutSeconds = config.ghidraAnalysisTimeoutSeconds;
  if (
    committedProfile.parameters.analysis_timeout_seconds !==
      analysisTimeoutSeconds ||
    (analysisTimeoutSeconds === undefined
      ? committedProfile.parameters.analysis_policy !== undefined
      : committedProfile.parameters.analysis_policy !==
        "bounded-autoanalysis-v1")
  )
    return unavailableClient(
      new ProviderAdapterError("ghidra", "open_binary", {
        diagnostics: {
          reason:
            "The committed analysis policy and REA_GHIDRA_ANALYSIS_TIMEOUT_SECONDS differ; reopen the target to resolve a new profile.",
        },
      }),
    );
  const invalidProfile = validateGhidraExtensionProfile(
    extensions,
    config,
    target,
    installation.platform,
  );
  if (invalidProfile !== null)
    return unavailableClient(
      new ProviderAdapterError("ghidra", "open_binary", {
        diagnostics: { reason: invalidProfile },
      }),
    );
  let extensionFailure: AnalysisError | undefined;
  // Replaced by the reported outcome once the session handshake is checked.
  const seedLimitations: string[] = [...ghidraSeedLimitations(seeds)];
  const targetLimitations = [
    ...(target.format === "gamecube-dol"
      ? GHIDRA_GAMECUBE_DOL_LIMITATIONS
      : []),
    ...(headerProfile?.limitations ?? []),
    ...(headerProfile === undefined ? ghidraMipsGnuLimitations(target) : []),
    ...(target.format === "raw-binary"
      ? [
          "Raw binary is an explicit caller-selected analysis mapping, not format or CPU identification from the bytes. Both load address and instruction entry are declarations.",
          "The fixed Ghidra language/compiler specification is an analysis convention, not the original compiler or board. ARM is A32 little-endian; m68k uses a 68040-superset decoder. Thumb and alternate-endian variants remain unsupported.",
          "Reset vectors, runtime boot, devices, memory-mapped I/O, imports and board-specific memory are not established. Language-defined uninitialized memory is an observation, not captured device state. No target code is executed.",
        ]
      : []),
    ...(target.format === "dos-mz"
      ? [
          "DOS MZ uses 16-bit x86 real mode with the Ghidra load segment 0x1000. Returned addresses are linear byte coordinates; they do not identify a unique segment:offset alias.",
          "Static DOS analysis does not emulate BIOS, DOS interrupts, device ports, or self-modifying unpacking code. Packed targets require a separately identified unpacked artifact for original-program analysis; appended overlays are not the initialized load module.",
        ]
      : []),
    ...(target.kind === "executable" && target.architecture === "mips"
      ? (target.mips.limitations ?? [])
      : []),
  ];
  const providerLimitations =
    installation.platform === "win32"
      ? windowsP0Limitations
      : installation.platform === "darwin"
        ? [
            "macOS sessions require a matching executable Ghidra native decompiler; REA+ checks for it but does not build native components or change Gatekeeper quarantine state.",
          ]
        : [];
  const client = clientFactory({
    ...(checkpoint.data === undefined ? {} : { checkpoint: checkpoint.data }),
    startupTimeoutMs: config.ghidraStartupTimeoutMs,
    ...(analysisTimeoutSeconds === undefined ? {} : { analysisTimeoutSeconds }),
    platform: installation.platform,
    ...(existingProject === undefined
      ? {}
      : { existingProject: true as const }),
    launcher: new GhidraHeadlessLauncher({
      ...(existingProject === undefined ? {} : { existingProject }),
      environment: input.environment,
      analyzeHeadlessPath: prerequisites.value.analyzeHeadlessPath,
      javaHome: prerequisites.value.javaHome,
      bridgeScriptPath: fileURLToPath(
        new URL("../../bridge/ghidra/ReaGhidraBridge.java", import.meta.url),
      ),
      ...(pspExtension?.success === true
        ? { pspExtension: pspExtension.data }
        : {}),
      ...(softFloatModule.data === undefined
        ? {}
        : { riscvSoftFloatModule: softFloatModule.data }),
      ...(mipsSoftFloatModule.data === undefined
        ? {}
        : { mipsSoftFloatModule: mipsSoftFloatModule.data }),
      ...(target.format === "dos-mz" ? { dosMz: true } : {}),
      ...(target.format === "dos-com" ? { dosCom: true } : {}),
      ...(target.format === "raw-binary"
        ? { rawBinary: target.rawBinary }
        : {}),
      ...(target.format === "gamecube-dol"
        ? { gamecubeDol: target.gamecubeDol }
        : {}),
      ...(target.format === "dex"
        ? { dex: dalvikLanguageForDex(target.dex) }
        : {}),
      ...(effectiveLanguage === undefined
        ? {}
        : { languageOverride: effectiveLanguage }),
      ...(seeds === undefined ? {} : { analysisSeeds: seeds }),
      platform: installation.platform,
      ...(extensions.length === 0 ? {} : { analysisExtensions: extensions }),
    }),
    targetPath:
      installation.platform === "win32"
        ? (target.sourcePath ?? target.path)
        : target.path,
    targetSha256: target.sha256,
    transport:
      installation.platform === "win32"
        ? "authenticated-loopback-tcp"
        : "unix-socket",
    providerVersion: prerequisites.value.providerVersion,
    profileDigest: committedProfile.digest,
    ...(target.format === "gamecube-dol"
      ? {
          expectedLanguageId: GHIDRA_GAMECUBE_DOL_LANGUAGE.languageId,
          expectedCompilerSpecId: GHIDRA_GAMECUBE_DOL_LANGUAGE.compilerSpecId,
        }
      : {}),
    ...(headerProfile === undefined
      ? {}
      : {
          expectedLanguageId: headerProfile.language.languageId,
          expectedCompilerSpecId: headerProfile.language.compilerSpecId,
        }),
    ...(target.format === "raw-binary"
      ? {
          expectedLanguageId: ghidraRawBinaryLanguage(target.architecture)
            .languageId,
          expectedCompilerSpecId: ghidraRawBinaryLanguage(target.architecture)
            .compilerSpecId,
        }
      : {}),
    ...(["dos-mz", "dos-com"].includes(target.format)
      ? {
          expectedLanguageId: "x86:LE:16:Real Mode",
          expectedCompilerSpecId: "default",
        }
      : target.format === "dex"
        ? {
            expectedLanguageId: dalvikLanguageForDex(target.dex),
            expectedCompilerSpecId: "default",
          }
        : languageOverride === undefined
          ? {}
          : {
              expectedLanguageId: languageOverride.languageId,
              ...(languageOverride.compilerSpecId === undefined
                ? {}
                : { expectedCompilerSpecId: languageOverride.compilerSpecId }),
            }),
    ...(psp
      ? {
          expectedLanguageId: "Allegrex:LE:32:default",
          expectedCompilerSpecId: "default",
        }
      : {}),
    ...(context === undefined ? {} : { runId: context.runId }),
    logger: logger.child({ layer: "ghidra-bridge" }),
  });
  const checkExtensions = async (
    operation: AnalysisOperation,
    info: GhidraSessionInfo,
  ): Promise<AnalysisError | undefined> => {
    extensionFailure =
      ghidraExtensionFailure(
        extensions,
        info.analysis_extensions ?? [],
        operation,
      ) ??
      (existingProject === undefined
        ? ghidraSeedFailure(seeds, info.analysis_seeds, operation)
        : undefined);
    if (
      existingProject === undefined &&
      extensionFailure === undefined &&
      info.analysis_seeds !== undefined
    )
      seedLimitations.splice(
        0,
        seedLimitations.length,
        ...ghidraSeedLimitations(seeds, info.analysis_seeds),
      );
    if (extensionFailure === undefined) return undefined;
    const closed = await client.close();
    return closed.ok
      ? extensionFailure
      : analysisErrorWithCleanupFailure(
          extensionFailure,
          closed.error,
          operation,
        );
  };
  const releaseLimitation = unverifiedGhidraBuildLimitation(
    prerequisites.value.providerVersion,
  );
  const sessionLimitations = (info: GhidraSessionInfo): readonly string[] => [
    `Ghidra auto-analysis state: analysis_complete=${String(info.analysis_complete)}; analysis_timed_out=${String(info.analysis_timed_out)}${info.analysis_timeout_seconds === undefined ? "" : `; analysis_timeout_seconds=${String(info.analysis_timeout_seconds)}`}.`,
    ...(info.analysis_timed_out
      ? [
          "The explicitly bounded auto-analysis ended before completion. Operations read a stable partial Program; missing functions, references, strings and types remain unknown, and inventory counts describe that Program only.",
        ]
      : []),
    ...providerLimitations,

    ...targetLimitations,
    ...(psp ? GHIDRA_PSP_LIMITATIONS : []),
    ...ghidraExtensionLimitations(extensions),
    ...seedLimitations,
    ...(releaseLimitation === undefined ? [] : [releaseLimitation]),
  ];
  const nativeAotOwner =
    target.format === "pe"
      ? createNativeAotSnapshotOwner({
          client,
          target,
          startupTimeoutMs: config.ghidraStartupTimeoutMs,
        })
      : undefined;
  return {
    execute: async (operation, parameters, options) => {
      if (extensionFailure !== undefined) return err(extensionFailure);
      if (
        operation !== "health" &&
        !isGhidraInventoryOperation(operation) &&
        !isGhidraFunctionOperation(operation)
      )
        return err(
          new AnalysisCapabilityUnavailableError(
            GHIDRA_PROVIDER_IDENTITY.id,
            operation,
            "The Ghidra adapter does not declare this operation.",
          ),
        );
      if (operation === "health") {
        const started = await client.start(options?.signal);
        if (!started.ok)
          return err(
            projectSessionError(
              operation,
              started.error,
              config.ghidraStartupTimeoutMs,
            ),
          );
        const failed = await checkExtensions(operation, started.value);
        if (failed !== undefined) return err(failed);
        return ok(
          createAnalysisExecution(started.value, committedProfile.provider, {
            analysisProfile: committedProfile,
            limitations: [
              ...(existingProject === undefined
                ? checkpoint.data === undefined
                  ? healthLimitations
                  : checkpointLimitations
                : projectLimitations),
              ...sessionLimitations(started.value),
            ],
          }),
        );
      }
      const input = isGhidraFunctionOperation(operation)
        ? parseGhidraFunctionInput(operation, parameters)
        : parseGhidraInventoryInput(operation, parameters);
      if (!input.ok) return input;
      const started = await client.start(options?.signal);
      if (!started.ok)
        return err(
          projectSessionError(
            operation,
            started.error,
            config.ghidraStartupTimeoutMs,
          ),
        );
      const failed = await checkExtensions(operation, started.value);
      if (failed !== undefined) return err(failed);
      const called = await client.callTool(operation, input.value, {
        expectedSession: started.value,
        ...(options?.signal === undefined ? {} : { signal: options.signal }),
      });
      if (!called.ok)
        return err(
          projectSessionError(
            operation,
            called.error,
            config.ghidraStartupTimeoutMs,
          ),
        );
      let normalized: JsonValue;
      let observationLimitations: readonly string[] = [];
      if (isGhidraFunctionOperation(operation)) {
        const result = parseGhidraFunctionResult(
          operation,
          called.value,
          checkpoint.data !== undefined,
        );
        if (!result.ok) return result;
        normalized = result.value.value;
        observationLimitations = result.value.limitations;
      } else {
        const result = parseGhidraInventoryResult(operation, called.value);
        if (!result.ok) return result;
        normalized = result.value;
      }
      if (operation === "inspect_native_data_type") {
        const address = input.value.address;
        if (typeof address === "string") {
          if (target.format === "pe" && nativeAotOwner !== undefined) {
            const started = await client.start(options?.signal);
            if (!started.ok)
              return err(
                projectSessionError(
                  operation,
                  started.error,
                  config.ghidraStartupTimeoutMs,
                ),
              );
            const derived = await nativeAotOwner.derive(
              started.value.target.image_base,
              operation,
              options?.signal,
              normalized,
            );
            if (!derived.ok) return derived;
          }
          let metadata:
            | ReturnType<NativeAotPeResult["readTypeDetail"]>
            | undefined;
          metadata = nativeAotOwner?.readTypeDetail(address);
          if (
            metadata !== undefined &&
            normalized !== null &&
            typeof normalized === "object" &&
            !Array.isArray(normalized)
          ) {
            const nativeResult = normalized as Record<string, JsonValue>;
            if (nativeResult.metadata_recovery === undefined)
              normalized = jsonValueSchema.parse({
                ...nativeResult,
                metadata_recovery: metadata,
              });
          }
        }
      }
      if (operation === "inspect_native_load_image") {
        let derived: NativeAotPeResult | undefined;
        if (target.format === "pe") {
          const observations =
            nativeLoadImageObservationSchema.parse(normalized);
          if (nativeAotOwner === undefined)
            return err(
              new ProviderAdapterError("ghidra", operation, {
                diagnostics: {
                  reason:
                    "The admitted PE session has no read-only NativeAOT snapshot owner.",
                },
              }),
            );
          const result = await nativeAotOwner.derive(
            observations.image_base,
            operation,
            options?.signal,
            normalized,
          );
          if (!result.ok) return result;
          derived = result.value;
        }
        const attested = await attestGhidraNativeLoadImage({
          target,
          operation,
          measured: normalized,
          client,
          mapSessionError: (failure) =>
            projectSessionError(
              operation,
              failure,
              config.ghidraStartupTimeoutMs,
            ),
          nativeAotResult: derived,
          signal: options?.signal,
        });
        if (!attested.ok) return attested;
        normalized = attested.value;
      }
      return ok(
        createAnalysisExecution(normalized, committedProfile.provider, {
          rawResult: called.value,
          ...(operation === "define_native_data_types" ||
          operation === "annotate_native_function" ||
          (operation === "inspect_native_data_type" &&
            normalized !== null &&
            typeof normalized === "object" &&
            !Array.isArray(normalized) &&
            normalized.source === "caller-defined")
            ? { authority: "analyst-inference" as const }
            : {}),
          analysisProfile: committedProfile,
          limitations: [
            ...limitationsFor(
              operation,
              existingProject !== undefined,
              checkpoint.data !== undefined,
            ),
            ...observationLimitations,
            ...sessionLimitations(started.value),
          ],
        }),
      );
    },
    runtimeLineageSnapshots: () => {
      const observation = client.runtimeLineage?.() ?? null;
      return observation === null
        ? []
        : [{ provider: committedProfile.provider, observation }];
    },
    close: async () => {
      nativeAotOwner?.close();
      return client.close();
    },
  };
};

interface GhidraClientCoordinates {
  readonly analyzeHeadlessPath: string;
  readonly javaHome: string;
  readonly providerVersion: string;
  readonly profile: AnalysisProfileCommitment;
}

const ghidraClientPrerequisites = (
  target: BinaryTarget,
  profile: AnalysisProfileCommitment | undefined,
  installation: GhidraInstallationInspection,
): Result<GhidraClientCoordinates, AnalysisError> => {
  if (target.kind !== "executable")
    return err(
      new AnalysisCapabilityUnavailableError(
        "ghidra",
        "health",
        `Ghidra cannot import ${target.kind} targets through this adapter.`,
      ),
    );
  if (installation.status === "unavailable")
    return err(
      new ProviderAdapterError("ghidra", "health", {
        diagnostics: ghidraInstallationDiagnostics(installation),
      }),
    );
  if (
    installation.platform === "win32" &&
    !hasWindowsNativeAuthority(installation.platform)
  )
    return err(
      new AnalysisCapabilityUnavailableError(
        "ghidra",
        "health",
        windowsNativeAuthorityUnavailableReason(installation.platform),
      ),
    );
  if (profile === undefined || profile.provider.id !== "ghidra")
    return err(new ProviderAdapterError("ghidra", "health"));
  return ok({
    analyzeHeadlessPath: installation.analyzeHeadlessPath,
    javaHome: installation.javaHome,
    providerVersion: installation.providerVersion,
    profile,
  });
};

const unavailableClient = (failure: AnalysisError): AnalysisClient => ({
  execute: () => Promise.resolve(err(failure)),
  close: () => Promise.resolve(ok(null)),
});

const projectSessionError = (
  operation: AnalysisOperation,
  failure: GhidraSessionError,
  startupTimeoutMs: number,
): AnalysisError => {
  const primary = projectPrimarySessionError(
    operation,
    failure,
    startupTimeoutMs,
  );
  return failure.cleanupFailure === undefined
    ? primary
    : analysisErrorWithCleanupFailure(
        primary,
        failure.cleanupFailure,
        operation,
      );
};

const projectPrimarySessionError = (
  operation: AnalysisOperation,
  failure: GhidraSessionError,
  startupTimeoutMs: number,
): AnalysisError => {
  if (
    failure.kind === "remote" &&
    (failure.remoteCode === "selected_project_target_mismatch" ||
      failure.remoteCode === "selected_project_identity_unavailable")
  )
    return new ConfigurationError(
      "The selected Ghidra Program cannot establish the supplied executable's identity; select the matching target and a saved Program with its executable SHA-256 recorded",
      {
        cause: failure,
        settings: [
          {
            setting: "REA_GHIDRA_PROJECT_PATH",
            constraint: `${failure.message}; select a saved Program whose executable SHA-256 matches the supplied target`,
          },
        ],
      },
    );
  if (failure.cause instanceof AnalysisResourceConstraintError)
    return failure.cause.forOperation(operation);
  if (failure.cause instanceof ConfigurationError) return failure.cause;
  if (failure.cause instanceof ProviderAdapterError)
    return new ProviderAdapterError("ghidra", operation, {
      cause: failure,
      ...(failure.cause.userMessage === undefined
        ? {}
        : { userMessage: failure.cause.userMessage }),
      ...(failure.cause.diagnostics === undefined
        ? {}
        : { diagnostics: failure.cause.diagnostics }),
    });
  if (failure.cause instanceof AnalysisAccessDeniedError)
    return new AnalysisAccessDeniedError(
      operation,
      failure.cause.path,
      failure.cause.systemCode,
      { cause: failure },
    );
  if (failure.cause instanceof AnalysisArtifactChangedError)
    return new AnalysisArtifactChangedError(
      operation,
      failure.cause.path,
      failure.cause.reason,
      { cause: failure },
    );
  if (
    operation === "annotate_native_function" &&
    failure.kind === "remote" &&
    failure.remoteCode === "invalid_function_name"
  )
    return new AnalysisInputError(operation, { cause: failure }, [
      { path: ["name"], reason: "invalid_value", message: failure.message },
    ]);
  if (
    failure.kind === "remote" &&
    ((operation === "search_bytes" &&
      failure.remoteCode === "byte_search_cursor_mismatch") ||
      (operation === "search_instructions" &&
        failure.remoteCode === "instruction_search_cursor_mismatch"))
  )
    return new AnalysisInputError(operation, { cause: failure }, [
      {
        path: ["cursor"],
        reason: "invalid_value",
        message:
          failure.message +
          " Reuse the original target, profile, query, scope, document and unchanged Program generation, or start a new search without cursor. The differing component is unknown; an unchanged retry will fail again.",
      },
    ]);
  if (failure.kind === "cancelled")
    return new AnalysisCancelledError(operation);
  const diskExhaustion = ghidraDiskExhaustion(failure);
  if (diskExhaustion !== undefined)
    return new AnalysisResourceConstraintError(
      operation,
      "disk",
      "Ghidra reported disk exhaustion before completing the analysis operation.",
      null,
      {
        cause: failure,
        context: {
          providerId: "ghidra",
          providerOperation: operation,
          diagnostics: failure.diagnostics,
          observation: diskExhaustion,
        },
        remediationAction:
          "Restore free space on the volume containing the reported Ghidra runtime_root/project_root, then reopen the target. Explicitly lowering REA_GHIDRA_ANALYSIS_TIMEOUT_SECONDS may reduce auto-analysis demand; it does not reduce import storage requirements or guarantee a smaller project. Unchanged capacity and analysis policy can reproduce the failure.",
      },
    );
  if (failure.kind === "timeout" || failure.kind === "analysis_timeout") {
    const startup =
      failure.diagnostics.phase === "startup" ||
      failure.kind === "analysis_timeout" ||
      operation === "health";
    return new AnalysisTimeoutError(
      operation,
      failure.timeoutMs ?? startupTimeoutMs,
      {
        cause: failure,
        ...(startup
          ? {
              context: {
                providerId: "ghidra",
                phase: "startup" as const,
                stage:
                  typeof failure.diagnostics.stage === "string"
                    ? failure.diagnostics.stage
                    : "awaiting-post-analysis-bridge",
                providerOperation: operation,
                diagnostics: failure.diagnostics,
                retryable: false,
                remediationAction:
                  "Review the captured Ghidra startup diagnostics. Increase REA_GHIDRA_STARTUP_TIMEOUT_MS to allow more import, analysis and bridge time, or explicitly set REA_GHIDRA_ANALYSIS_TIMEOUT_SECONDS to admit a stable partial Program after bounded auto-analysis. Reopen the target after changing the analysis policy. Unchanged settings can reproduce the failure; the public request has no input-size knob. A separately identified smaller binary is another input choice.",
              },
            }
          : {}),
      },
    );
  }
  if (failure.kind === "remote" && failure.remoteCode === "decompile_cancelled")
    return new AnalysisCancelledError(operation);
  if (
    failure.kind === "remote" &&
    failure.remoteCode === "regex_stack_exhausted"
  )
    return new AnalysisResourceConstraintError(
      operation,
      "memory",
      failure.message,
      null,
      {
        cause: failure,
        remediationAction:
          "Retry this search in literal mode or simplify the regex. The active analysis session and annotations remain available.",
      },
    );
  if (
    failure.kind === "remote" &&
    ["define_native_data_types", "annotate_native_function"].includes(
      operation,
    ) &&
    [
      "declarations_length_limit",
      "signature_length_limit",
      "parenthesis_depth_limit",
      "type_depth_limit",
    ].includes(failure.remoteCode ?? "")
  )
    return new AnalysisResourceConstraintError(
      operation,
      "memory",
      failure.message,
      null,
      {
        cause: failure,
        remediationAction:
          operation === "annotate_native_function"
            ? "Shorten the prototype or its resolved type chains. For signature_length_limit, explicitly raise signature_max_utf16 within 1..4096 (default 2048). For parenthesis_depth_limit, explicitly raise parenthesis_max_depth within 1..12 (default 8). Resolved types have a fixed 256-level chain guard. No annotation changes were committed; unchanged text and limits reproduce the refusal."
            : "Split independent definitions into separate calls or shorten declarator/dependency chains. For declarations_length_limit, explicitly raise declarations_max_utf16 within 1..8192 if appropriate (default 4096). Type storage has a fixed 256-level chain guard. No definitions were committed; unchanged text and limits reproduce the refusal.",
      },
    );
  if (
    failure.kind === "remote" &&
    [
      "invalid_request",
      "not_found",
      "ambiguous",
      "invalid_type_declarations",
      "invalid_function_signature",
      "unknown_data_type",
      "data_type_conflict",
      "conflicting_type_definitions",
      "ambiguous_data_type",
    ].includes(failure.remoteCode ?? "")
  )
    return new AnalysisInputError(operation, { cause: failure }, [
      { path: [], reason: "invalid_value", message: failure.message },
    ]);
  if (failure.kind === "remote" && failure.remoteCode === "method_unavailable")
    return new AnalysisCapabilityUnavailableError(
      "ghidra",
      operation,
      failure.message,
    );
  return new ProviderAdapterError("ghidra", operation, {
    cause: failure,
    diagnostics: failure.diagnostics,
  });
};
