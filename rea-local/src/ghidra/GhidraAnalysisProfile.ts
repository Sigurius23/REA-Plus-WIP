import { isGhidraMipsSoftFloatTarget } from "./GhidraMipsProfile.js";
import { resolveGhidraMipsSoftFloatModule } from "./GhidraMipsSoftFloat.js";
import { isGhidraRv32SoftFloatTarget } from "./GhidraRiscvProfile.js";
import { resolveGhidraRiscvSoftFloatModule } from "./GhidraRiscvSoftFloat.js";
import {
  GHIDRA_GAMECUBE_DOL_LANGUAGE,
  ghidraDolProfileParameters,
} from "./GhidraDolProfile.js";
import { ghidraRawBinaryLanguage } from "./GhidraRawBinaryLanguage.js";
import type {
  AnalysisProfileResolution,
  ProviderIdentity,
} from "../application/AnalysisProvider.js";
import { createAnalysisProfile } from "../domain/analysisProfile.js";
import { ghidraAnalysisTimeoutValueSchema } from "../config/ghidraStartupTimeout.js";
import type { GhidraLanguageOverride } from "../config/ghidraLanguageOverride.js";
import type { BinaryTarget } from "../domain/binaryTargetTypes.js";
import {
  AnalysisInputError,
  AnalysisCancelledError,
  AnalysisUnsupportedTargetError,
} from "../domain/analysisErrorCore.js";
import { ProviderAdapterError } from "../domain/providerAdapterError.js";
import type { AnalysisError } from "../domain/analysisErrorBase.js";
import { err, ok, type Result } from "../domain/result.js";
import type { GhidraInstallationInspection } from "./GhidraInstallation.js";
import {
  DALVIK_COMPILER_SPEC_ID,
  GHIDRA_DEX_LOADER,
  dalvikLanguageForDex,
} from "./GhidraDexProfile.js";
import { ghidraMipsProfileParameters } from "./GhidraMipsProfile.js";

import { isGhidraPspTarget } from "./GhidraPspProfile.js";
import {
  ghidraProcessorUnsupportedReason,
  ghidraHeaderPinnedElfProfile,
} from "./GhidraProcessorProfile.js";
import { resolveGhidraPspExtension } from "./GhidraPspExtension.js";
import {
  NATIVE_AOT_MAX_REPORT_BYTES,
  NATIVE_AOT_MAX_SOURCE_BYTES,
  NATIVE_AOT_MAX_WORKING_MEMORY_BYTES,
  NATIVE_AOT_MAX_WORK_UNITS,
  NATIVE_AOT_PROFILE_CONTRACT_REVISION,
} from "../domain/native/nativeAotPe.js";

/** Resolve version-bound, deterministic semantics before Ghidra imports a target. */
export const resolveGhidraAnalysisProfile = async (
  target: BinaryTarget,
  identity: ProviderIdentity,
  installation: GhidraInstallationInspection,
  options: {
    readonly signal?: AbortSignal;
    readonly languageOverride?: GhidraLanguageOverride;
    readonly analysisTimeoutSeconds?: number;
  } = {},
): Promise<Result<AnalysisProfileResolution, AnalysisError>> => {
  const { signal, languageOverride, analysisTimeoutSeconds } = options;
  if (
    analysisTimeoutSeconds !== undefined &&
    !ghidraAnalysisTimeoutValueSchema.safeParse(analysisTimeoutSeconds).success
  )
    return err(
      new AnalysisInputError("resolve_analysis_profile", undefined, [
        {
          path: ["analysisTimeoutSeconds"],
          reason: "invalid_value",
          message:
            "Ghidra analysis timeout must be a positive integer at most 2147483 seconds (safe signed millisecond conversion).",
        },
      ]),
    );
  if (signal?.aborted === true)
    return Promise.resolve(err(new AnalysisCancelledError("open_binary")));
  if (target.kind !== "executable")
    return Promise.resolve(ok({ profile: null }));
  if (installation.status === "unavailable")
    return Promise.resolve(
      err(new ProviderAdapterError(identity.id, "resolve_analysis_profile")),
    );
  const processorReason = ghidraProcessorUnsupportedReason(target);
  if (processorReason !== null)
    return Promise.resolve(
      err(
        new AnalysisUnsupportedTargetError(
          "resolve_analysis_profile",
          target.path,
          processorReason,
        ),
      ),
    );
  // A caller-selected generic processor cannot override this verified PSP loader.
  if (isGhidraPspTarget(target) && languageOverride !== undefined)
    return err(
      new AnalysisUnsupportedTargetError(
        "resolve_analysis_profile",
        target.path,
        "The bounded PSP Allegrex profile does not accept REA_GHIDRA_LANGUAGE_ID overrides.",
      ),
    );
  const pspExtension = isGhidraPspTarget(target)
    ? await resolveGhidraPspExtension(installation, signal)
    : null;
  if (pspExtension !== null && !pspExtension.ok) return pspExtension;
  const dol = target.format === "gamecube-dol" ? target.gamecubeDol : undefined;
  if (dol !== undefined && languageOverride !== undefined)
    return err(
      new AnalysisUnsupportedTargetError(
        "resolve_analysis_profile",
        target.path,
        "The bounded DOL profile does not accept REA_GHIDRA_LANGUAGE_ID overrides.",
      ),
    );
  const softFloatModule = isGhidraRv32SoftFloatTarget(target)
    ? await resolveGhidraRiscvSoftFloatModule(installation, signal)
    : null;
  if (softFloatModule !== null && !softFloatModule.ok) return softFloatModule;
  const mipsSoftFloatModule =
    isGhidraMipsSoftFloatTarget(target) && target.architecture === "mips"
      ? await resolveGhidraMipsSoftFloatModule(
          installation,
          target.mips.byteOrder,
          signal,
        )
      : null;
  if (mipsSoftFloatModule !== null && !mipsSoftFloatModule.ok)
    return mipsSoftFloatModule;
  const provider = { ...identity, version: installation.providerVersion };
  const headerProfile = ghidraHeaderPinnedElfProfile(target);
  if (headerProfile !== undefined && languageOverride !== undefined)
    return err(
      new AnalysisUnsupportedTargetError(
        "resolve_analysis_profile",
        target.path,
        "The bounded ELF processor profile pins its header-derived language and compiler specification; REA_GHIDRA_LANGUAGE_ID cannot override it.",
      ),
    );
  const raw = target.format === "raw-binary" ? target.rawBinary : undefined;
  const rawLanguage =
    raw === undefined ? undefined : ghidraRawBinaryLanguage(raw.architecture);
  if (raw !== undefined && languageOverride !== undefined)
    return err(
      new AnalysisUnsupportedTargetError(
        "resolve_analysis_profile",
        target.path,
        "Raw interpretation pins its qualified language; REA_GHIDRA_LANGUAGE_ID cannot override it.",
      ),
    );
  const dosMz = target.format === "dos-mz";
  const dosCom = target.format === "dos-com";
  const dos = dosMz || dosCom;
  const dex = target.format === "dex" ? target : null;
  if (dex !== null && languageOverride !== undefined)
    return Promise.resolve(
      err(
        new AnalysisUnsupportedTargetError(
          "resolve_analysis_profile",
          target.path,
          "REA_GHIDRA_LANGUAGE_ID cannot override the DEX-header Dalvik import.",
        ),
      ),
    );
  // DOS imports already force an admitted loader, language, and context.
  if (dos && languageOverride !== undefined)
    return Promise.resolve(
      err(
        new AnalysisUnsupportedTargetError(
          "resolve_analysis_profile",
          target.path,
          "REA_GHIDRA_LANGUAGE_ID cannot override the admitted DOS real-mode import.",
        ),
      ),
    );
  return Promise.resolve(
    ok({
      profile: createAnalysisProfile(provider, {
        target_kind: target.kind,
        target_format: target.format,
        ...(target.format === "pe"
          ? {
              executable_role: target.executableRole ?? null,
              managed: target.managed ?? null,
              native_aot_metadata: {
                contract_revision: NATIVE_AOT_PROFILE_CONTRACT_REVISION,
                source_bytes: NATIVE_AOT_MAX_SOURCE_BYTES,
                work_units: NATIVE_AOT_MAX_WORK_UNITS,
                working_memory_bytes: NATIVE_AOT_MAX_WORKING_MEMORY_BYTES,
                report_bytes: NATIVE_AOT_MAX_REPORT_BYTES,
              },
            }
          : {}),
        architecture: target.architecture ?? null,
        available_architectures: [
          ...(target.availableArchitectures ?? []),
        ].sort(),
        import_mode: "ephemeral-source-immutable",
        annotation_policy: "atomic-function-entry-metadata-signatures-v2",
        load_image_observations:
          target.architecture === "arm"
            ? "source-mappings-entry-context-tmode-permissions-v4"
            : "source-mappings-entry-context-permissions-v3",
        ...(raw === undefined
          ? {}
          : {
              raw_binary: raw,
              raw_import: "explicit-base-entry-v1",
              load_image_evidence: "independent-raw-mapping-context-v1",
              raw_byte_order: raw.architecture === "m68k" ? "big" : "little",
              raw_compiler_convention:
                "analysis-convention-not-producer-identity",
              raw_mode:
                raw.architecture === "arm" ? "A32" : "fixed-language-default",
            }),
        function_body_evidence: "complete-inclusive-ranges-v1",
        function_references: "complete-body-and-entry-reference-manager-v2",
        string_inventory_evidence: "defined-data-coverage-v1",
        location_resolution: "explicit-address-exact-entry-symbol-first-v3",
        instruction_flow_evidence: "decoded-return-pcode-v1",
        instruction_references: "exact-address-incoming-v1",
        instruction_search_evidence: "listing-query-page-v1",
        ...(target.architecture === "arm64"
          ? {
              instruction_call_preparation:
                "ghidra-aarch64-mov-call-preparation-v1",
            }
          : {}),
        function_boundary_observations: "ghidra-terminal-call-limitations-v1",
        no_return_repair:
          installation.platform === "win32"
            ? "disabled-windows-p0"
            : "returning-imports-decoded-return-v2",
        process_launch:
          installation.platform === "win32"
            ? "official-headless-script-v1"
            : "inspected-jvm-launch-support-v1",
        ...(dos
          ? {
              load_image_evidence: dosCom
                ? "independent-com-mapping-context-v1"
                : "independent-mz-mapping-relocations-v1",
            }
          : {}),
        jump_table_evidence: "typed-case-default-blocks-v1",
        ...(installation.platform !== "win32" &&
        target.architecture === "arm64" &&
        target.format === "mach-o"
          ? { runtime_call_signatures: "swift-runtime-c-signatures-v2" }
          : {}),
        ...(installation.platform !== "win32" &&
        target.format === "mach-o" &&
        target.architecture === "arm64"
          ? {
              swift_enum_switch_recovery: "abi-signed-word-cfg-v10",
              swift_dynamic_typed_snapshot: "swift-dynamic-typed-snapshot-v1",
              darwin_stack_probe_call_summary: "trusted-darwin-arm64-chkstk-v1",
              swift_error_register_model:
                "proved-native-synchronous-callee-x21-v3",
            }
          : {}),
        decompiler_jump_loads: true,
        loader:
          raw !== undefined
            ? "BinaryLoader"
            : dosMz
              ? "MzLoader"
              : dosCom
                ? "BinaryLoader"
                : dex !== null
                  ? GHIDRA_DEX_LOADER
                  : "auto-from-header",
        language_id:
          rawLanguage !== undefined
            ? rawLanguage.languageId
            : dos
              ? "x86:LE:16:Real Mode"
              : dex !== null
                ? dalvikLanguageForDex(dex.dex)
                : (headerProfile?.language.languageId ??
                  languageOverride?.languageId ??
                  "auto-from-header"),
        compiler_spec_id:
          rawLanguage !== undefined
            ? rawLanguage.compilerSpecId
            : dos || dex !== null
              ? DALVIK_COMPILER_SPEC_ID
              : headerProfile !== undefined
                ? headerProfile.language.compilerSpecId
                : languageOverride === undefined
                  ? "auto-default"
                  : (languageOverride.compilerSpecId ?? "language-default"),
        ...(headerProfile !== undefined
          ? { language_selection: headerProfile.languageSelection }
          : languageOverride === undefined
            ? {}
            : { language_selection: "configured-v1" }),
        ...(dex !== null
          ? {
              dalvik_dex_version: dex.dex.version,
              dalvik_language_source: "dex-header-version-v1",
              string_inventory_evidence: "dex-string-pool-defined-data-v1",
            }
          : {}),
        ...(dos
          ? {
              load_segment: "0x1000",
              address_coordinates: "linear-byte-offset",
            }
          : {}),
        ...(dosCom
          ? {
              entry_offset: "0x100",
              register_context: {
                CS: "0x1000",
                DS: "0x1000",
                ES: "0x1000",
                SS: "0x1000",
              },
              entry_seed: "external-entry-and-function-before-analysis-v1",
            }
          : {}),
        analyzer_preset: "ghidra-default",
        ...(analysisTimeoutSeconds === undefined
          ? {}
          : {
              analysis_policy: "bounded-autoanalysis-v1",
              analysis_timeout_seconds: analysisTimeoutSeconds,
            }),
        ...ghidraMipsProfileParameters(target),
        ...(headerProfile?.parameters ?? {}),
        ...(softFloatModule?.ok === true
          ? { riscv_soft_float_module: { ...softFloatModule.value } }
          : {}),
        ...(mipsSoftFloatModule?.ok === true
          ? { mips_soft_float_module: { ...mipsSoftFloatModule.value } }
          : {}),
        ...(dol === undefined
          ? {}
          : {
              ...ghidraDolProfileParameters(dol),
              loader: "BinaryLoader",
              language_id: GHIDRA_GAMECUBE_DOL_LANGUAGE.languageId,
              compiler_spec_id: GHIDRA_GAMECUBE_DOL_LANGUAGE.compilerSpecId,
              language_selection: "dol-header-map-v1",
            }),
        ...(pspExtension?.ok === true
          ? {
              mips_support_lane: "psp-elf32-exec-eabi32-allegrex-v2",
              loader: "PspElfLoader",
              language_id: "Allegrex:LE:32:default",
              compiler_spec_id: "default",
              psp_extension: { ...pspExtension.value },
            }
          : {}),
      }),
    }),
  );
};

/** Read the import-language commitment back from a resolved profile. */
export const ghidraProfileLanguageOverride = (
  parameters: Readonly<Record<string, unknown>>,
): GhidraLanguageOverride | undefined => {
  if (parameters.language_selection !== "configured-v1") return undefined;
  const languageId = parameters.language_id;
  const compilerSpecId = parameters.compiler_spec_id;
  if (typeof languageId !== "string" || typeof compilerSpecId !== "string")
    return undefined;
  return compilerSpecId === "language-default"
    ? { languageId }
    : { languageId, compilerSpecId };
};

/** Whether a committed profile and the active configuration select the same language. */
export const sameGhidraLanguageOverride = (
  left: GhidraLanguageOverride | undefined,
  right: GhidraLanguageOverride | undefined,
): boolean =>
  left?.languageId === right?.languageId &&
  left?.compilerSpecId === right?.compilerSpecId;
