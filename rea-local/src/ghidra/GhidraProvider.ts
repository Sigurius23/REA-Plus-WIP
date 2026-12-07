import {
  isGhidraMipsSoftFloatTarget,
  isGhidraMipsLegacyTarget,
  isGhidraMipsRelocatableTarget,
  isGhidraMipsOlderTarget,
} from "./GhidraMipsProfile.js";
import {
  GhidraCheckpoint,
  ghidraCheckpointFailure,
} from "./GhidraCheckpoint.js";
import { snapshotEnvironment } from "../process/snapshotEnvironment.js";
import {
  GhidraProjectFiles,
  ghidraProjectFileFailure,
} from "./GhidraProjectSnapshot.js";
import { ConfigurationError } from "../domain/configurationErrors.js";
import type {
  AnalysisClient,
  AnalysisClientContext,
  AnalysisProfileResolutionOptions,
  AnalysisProviderCandidate,
  CapabilityDescriptor,
  ProviderAvailability,
  ProviderIdentity,
  ProviderTargetSupport,
} from "../application/AnalysisProvider.js";
import type { AppConfig } from "../config/types.js";
import {
  createAnalysisProfile,
  type AnalysisProfileCommitment,
} from "../domain/analysisProfile.js";
import type { BinaryTarget } from "../domain/binaryTargetTypes.js";
import {
  jsonObjectSchema,
  jsonValueSchema,
  type JsonValue,
} from "../domain/jsonValue.js";
import { err, ok } from "../domain/result.js";
import { ProviderAdapterError } from "../domain/providerAdapterError.js";
import type { Logger } from "pino";
import { GhidraClient } from "./GhidraClient.js";
import {
  ghidraInstallationDiagnostics,
  inspectGhidraInstallation,
  type GhidraInstallationHost,
  type GhidraInstallationInspection,
} from "./GhidraInstallation.js";
import { resolveGhidraAnalysisProfile } from "./GhidraAnalysisProfile.js";
import { AnalysisCancelledError } from "../domain/analysisErrorCore.js";
import { resolveGhidraAnalysisSeeds } from "./GhidraAnalysisSeeds.js";
import {
  admitGhidraLanguageOverride,
  readGhidraLanguageCatalog,
} from "./GhidraLanguageCatalog.js";
import { isGhidraPspTarget } from "./GhidraPspProfile.js";
import {
  ghidraProcessorUnsupportedReason,
  isGhidraHeaderPinnedElfTarget,
} from "./GhidraProcessorProfile.js";
import { resolveGhidraExtensions } from "./extensions/GhidraExtensions.js";
import {
  CAPABILITIES,
  windowsP0Capabilities,
  GHIDRA_PROVIDER_IDENTITY,
  GHIDRA_OPERATIONS,
  limitationsFor,
} from "./GhidraProviderCapabilities.js";
import {
  createGhidraProviderClient,
  type GhidraProviderClientFactory,
} from "./GhidraProviderClient.js";
import {
  windowsNativeAuthorityUnavailableReason,
  hasWindowsNativeAuthority,
  windowsNativeCapabilities,
} from "../process/WindowsAuthority.js";

const SUPPORTED_ARCHITECTURES = new Set([
  "x86",
  "x86_64",
  "arm",
  "arm64",
  "mips",
  "riscv",
  "powerpc",
  "dalvik",
  "6502",
  "m68k",
]);

/** Ghidra candidate backed by an isolated ephemeral headless import. */
export class GhidraProvider implements AnalysisProviderCandidate {
  readonly #checkpointSelections = new Set<GhidraCheckpoint>();
  readonly #projectFiles = new GhidraProjectFiles();
  #installation: GhidraInstallationInspection | undefined;
  private readonly environment: NodeJS.ProcessEnv;

  constructor(
    private readonly config: AppConfig,
    private readonly logger: Logger,
    environment: Readonly<NodeJS.ProcessEnv>,
    private readonly installationHost?: GhidraInstallationHost,
    private readonly clientFactory: GhidraProviderClientFactory = (options) =>
      new GhidraClient(options),
  ) {
    this.environment = snapshotEnvironment(
      environment,
      installationHost?.platform,
    );
  }

  identity(): ProviderIdentity {
    return GHIDRA_PROVIDER_IDENTITY;
  }

  capabilities(): readonly CapabilityDescriptor[] {
    if (this.config.ghidraExistingProject !== undefined)
      return CAPABILITIES.map((capability): CapabilityDescriptor =>
        capability.effects.mutatesArtifact
          ? {
              ...capability,
              available: false,
              availabilityCode: "open_options_invalid",
              reason:
                "Selected Ghidra projects are inspected through read-only private copies.",
              limitations: limitationsFor(capability.operation, true),
            }
          : {
              ...capability,
              limitations: limitationsFor(capability.operation, true),
            },
      );
    if (this.config.ghidraCheckpointDir !== undefined)
      return CAPABILITIES.map((capability) => ({
        ...capability,
        limitations: limitationsFor(capability.operation, false, true),
      }));
    return (this.installationHost?.platform ?? process.platform) === "win32"
      ? windowsP0Capabilities()
      : CAPABILITIES;
  }

  inspectAvailability(): ProviderAvailability {
    const installation = this.#inspectInstallation();
    const diagnostics = ghidraInstallationDiagnostics(installation);
    if (
      installation.status === "available" &&
      installation.platform === "win32" &&
      !hasWindowsNativeAuthority(installation.platform)
    )
      return {
        status: "unavailable",
        code: "unsupported_host",
        reason: windowsNativeAuthorityUnavailableReason(installation.platform),
        diagnostics: {
          ...diagnostics,
          windows_security: jsonObjectSchema.parse(
            windowsNativeCapabilities(installation.platform),
          ),
        },
      };
    return installation.status === "available"
      ? {
          status: "available",
          code: null,
          reason: null,
          diagnostics,
        }
      : {
          status: "unavailable",
          code: installation.rejection.code,
          reason: installation.rejection.reason,
          diagnostics,
        };
  }

  inspectTargetSupport(target: BinaryTarget): ProviderTargetSupport {
    const hostPlatform = this.installationHost?.platform ?? process.platform;
    const diagnostics = {
      host_platform: hostPlatform,
      target_kind: target.kind,
      target_format: target.format,
      architecture: target.architecture ?? null,
      ...(target.kind === "executable" &&
      target.architecture === "riscv" &&
      target.riscv.attributes !== undefined
        ? { riscv_attributes: target.riscv.attributes }
        : {}),
      ...(target.kind === "executable" && target.architecture === "mips"
        ? {
            mips_abi_flags:
              target.mips.abiFlags === undefined
                ? "not-inspected"
                : target.mips.abiFlags === null
                  ? null
                  : { ...target.mips.abiFlags },
            mips_gnu_attributes: target.mips.gnuAttributes ?? "not-inspected",
          }
        : {}),
      available_architectures:
        target.kind === "executable"
          ? [...target.availableArchitectures]
          : null,
      executable_role: target.executableRole ?? null,
      managed: target.managed ?? null,
    };
    if (target.kind !== "executable")
      return {
        status: "unsupported",
        code: "target_kind_unsupported",
        reason: `Ghidra v1 imports executable targets, not ${target.kind} targets.`,
        diagnostics,
      };
    if (
      (target.format === "raw-binary" || target.format === "gamecube-dol") &&
      hostPlatform === "win32"
    )
      return {
        status: "unsupported",
        code: "target_format_unsupported",
        reason:
          "The initial raw and DOL import profiles are qualified on Linux/macOS only.",
        diagnostics,
      };
    if (hostPlatform === "win32")
      return inspectWindowsP0TargetSupport(target, diagnostics);
    const processorReason =
      isGhidraPspTarget(target) &&
      (hostPlatform !== "linux" ||
        (this.installationHost?.architecture ?? process.arch) !== "x64")
        ? "The initial PSP Allegrex profile is verified on Linux x64 only."
        : ghidraProcessorUnsupportedReason(target);
    if (processorReason !== null)
      return {
        status: "unsupported",
        code: "architecture_unsupported",
        reason: processorReason,
        diagnostics,
      };
    if (target.format === "mach-o" && target.availableArchitectures.length > 1)
      return {
        status: "unsupported",
        code: "architecture_unsupported",
        reason:
          "Ghidra v1 cannot enforce the selected architecture when importing a universal Mach-O; analyze a thinned Mach-O slice instead.",
        diagnostics,
      };
    if (!SUPPORTED_ARCHITECTURES.has(target.architecture))
      return {
        status: "unsupported",
        code: "architecture_unsupported",
        reason: "Ghidra v1 requires a qualified executable processor profile.",
        diagnostics,
      };
    return {
      status: "supported",
      code: null,
      reason: null,
      diagnostics,
    };
  }

  async resolveAnalysisProfile(
    target: BinaryTarget,
    options?: AnalysisProfileResolutionOptions,
  ) {
    if (
      (target.format === "raw-binary" ||
        target.format === "gamecube-dol" ||
        isGhidraHeaderPinnedElfTarget(target)) &&
      (this.config.ghidraNativeAotJar !== undefined ||
        this.config.ghidraExistingProject !== undefined ||
        this.config.ghidraCheckpointDir !== undefined)
    )
      return err(
        new ConfigurationError(
          target.architecture === "mips"
            ? isGhidraMipsRelocatableTarget(target)
              ? "Relocatable MIPS imports do not admit checkpoint, existing-project or extension modes until separately qualified"
              : isGhidraMipsOlderTarget(target)
                ? "Older explicit-ABI MIPS imports do not admit checkpoint, existing-project or extension modes until separately qualified"
                : isGhidraMipsSoftFloatTarget(target)
                  ? "MIPS soft-float imports do not admit checkpoint, existing-project or extension modes until separately qualified"
                  : isGhidraMipsLegacyTarget(target)
                    ? "Recordless legacy MIPS imports do not admit checkpoint, existing-project or extension modes until separately qualified"
                    : "GNU-backed MIPS imports do not admit checkpoint, existing-project or extension modes until separately qualified"
            : "Raw, RISC-V, PowerPC and DOL imports do not admit checkpoint, existing-project or extension modes until separately qualified",
        ),
      );
    const installation = this.#inspectInstallation();
    if (
      this.config.ghidraCheckpointDir !== undefined &&
      (installation.platform === "win32" ||
        this.config.ghidraExistingProject !== undefined ||
        this.config.ghidraNativeAotJar !== undefined ||
        !["elf", "pe", "mach-o"].includes(target.format))
    )
      return err(
        new ConfigurationError(
          "Owned Ghidra checkpoints require Linux/macOS ELF/PE/thin Mach-O analysis without existing-project or extension mode",
          {
            settings: [
              {
                setting: "REA_GHIDRA_CHECKPOINT_DIR",
                constraint:
                  "Select a supported native target; seeds, language overrides and bounded analysis are supported",
              },
            ],
          },
        ),
      );
    if (this.config.ghidraExistingProject !== undefined) {
      const project = this.config.ghidraExistingProject;
      if (
        installation.platform === "win32" ||
        target.kind !== "executable" ||
        !["elf", "pe", "mach-o"].includes(target.format) ||
        this.config.ghidraSeedFile !== undefined ||
        this.config.ghidraLanguageOverride !== undefined ||
        this.config.ghidraNativeAotJar !== undefined ||
        this.config.ghidraAnalysisTimeoutSeconds !== undefined
      )
        return err(
          new ConfigurationError(
            "Existing Ghidra projects require a Linux/macOS ELF/PE/Mach-O target without import-time seed, extension, language or analysis-timeout overrides",
            {
              settings: [
                {
                  setting: "REA_GHIDRA_PROJECT_PATH",
                  constraint:
                    "Select the saved project without import overrides, or unset this setting for fresh analysis",
                },
              ],
            },
          ),
        );
      if (installation.status !== "available")
        return err(
          new ProviderAdapterError("ghidra", "resolve_analysis_profile"),
        );
      try {
        const selected = await this.#projectFiles.resolve(
          project,
          target.path,
          options?.signal,
        );
        return ok({
          profile: createAnalysisProfile(
            {
              ...GHIDRA_PROVIDER_IDENTITY,
              version: installation.providerVersion,
            },
            {
              target_kind: target.kind,
              target_format: target.format,
              architecture: target.architecture,
              import_mode: "verified-existing-project-copy-v1",
              annotation_policy: "read-only-existing-project",
              original_analysis: "unknown",
              existing_project: jsonValueSchema.parse(selected),
            },
          ),
        });
      } catch (cause: unknown) {
        return err(
          ghidraProjectFileFailure(
            "resolve_analysis_profile",
            project.path,
            cause,
          ),
        );
      }
    }
    const resolved = await resolveGhidraAnalysisProfile(
      target,
      GHIDRA_PROVIDER_IDENTITY,
      installation,
      {
        ...(options?.signal === undefined ? {} : { signal: options.signal }),
        ...(this.config.ghidraLanguageOverride === undefined
          ? {}
          : { languageOverride: this.config.ghidraLanguageOverride }),
        ...(this.config.ghidraAnalysisTimeoutSeconds === undefined
          ? {}
          : {
              analysisTimeoutSeconds: this.config.ghidraAnalysisTimeoutSeconds,
            }),
      },
    );
    if (!resolved.ok || resolved.value.profile === null) return resolved;
    const override = this.config.ghidraLanguageOverride;
    if (override !== undefined && installation.status === "available") {
      let catalog: Awaited<ReturnType<typeof readGhidraLanguageCatalog>>;
      try {
        catalog = await readGhidraLanguageCatalog(installation.installDir);
      } catch (cause: unknown) {
        return err(
          new ProviderAdapterError("ghidra", "resolve_analysis_profile", {
            cause,
            diagnostics: {
              reason:
                "Could not read the installed Ghidra language definitions.",
            },
          }),
        );
      }
      const refused = admitGhidraLanguageOverride(
        override,
        catalog,
        installation.providerVersion,
      );
      if (refused !== null) return err(refused);
    }
    const extensions = await resolveGhidraExtensions(
      this.config,
      target,
      installation.platform,
      options?.signal,
    );
    if (!extensions.ok) return extensions;
    if (options?.signal?.aborted === true)
      return err(new AnalysisCancelledError("open_binary"));
    const seeds = await resolveGhidraAnalysisSeeds(this.config.ghidraSeedFile);
    if (!seeds.ok) return seeds;
    const baseProfile = createAnalysisProfile(resolved.value.profile.provider, {
      ...resolved.value.profile.parameters,
      ...(extensions.value.length === 0
        ? {}
        : { analysis_extensions: jsonValueSchema.parse(extensions.value) }),
      ...(seeds.value === undefined
        ? {}
        : { analysis_seeds: jsonValueSchema.parse(seeds.value) }),
    });
    if (this.config.ghidraCheckpointDir === undefined)
      return ok({ ...resolved.value, profile: baseProfile });
    try {
      const checkpoint = await GhidraCheckpoint.resolve(
        this.config.ghidraCheckpointDir,
        target.sha256,
        baseProfile.digest,
        await this.#projectFiles.bridgeDigest(options?.signal),
        this.#checkpointSelections,
        options?.signal,
      );
      return ok({
        profile: createAnalysisProfile(baseProfile.provider, {
          ...baseProfile.parameters,
          checkpoint: jsonValueSchema.parse(checkpoint),
        }),
      });
    } catch (cause: unknown) {
      return err(
        ghidraCheckpointFailure(
          "resolve_analysis_profile",
          this.config.ghidraCheckpointDir,
          cause,
        ),
      );
    }
  }

  createClient(
    target: BinaryTarget,
    profile?: AnalysisProfileCommitment,
    context?: AnalysisClientContext,
  ): AnalysisClient {
    return createGhidraProviderClient({
      config: this.config,
      environment: this.environment,
      logger: this.logger,
      clientFactory: this.clientFactory,
      target,
      ...(profile === undefined ? {} : { profile }),
      ...(context === undefined ? {} : { context }),
      installation: this.#inspectInstallation(),
    });
  }

  #inspectInstallation(): GhidraInstallationInspection {
    const options = {
      environment: this.environment,
      ...(this.config.ghidraInstallDir === undefined
        ? {}
        : { installDir: this.config.ghidraInstallDir }),
      ...(this.config.ghidraJavaHome === undefined
        ? {}
        : { javaHome: this.config.ghidraJavaHome }),
      ...(this.installationHost?.platform === undefined
        ? {}
        : { platform: this.installationHost.platform }),
      ...(this.installationHost?.architecture === undefined
        ? {}
        : { architecture: this.installationHost.architecture }),
    };
    this.#installation ??=
      this.installationHost === undefined
        ? inspectGhidraInstallation(options)
        : inspectGhidraInstallation(options, this.installationHost);
    return this.#installation;
  }
}

const inspectWindowsP0TargetSupport = (
  target: BinaryTarget,
  diagnostics: Readonly<Record<string, JsonValue>>,
): ProviderTargetSupport => {
  if (target.format !== "pe")
    return {
      status: "unsupported",
      code: "target_format_unsupported",
      reason: "Windows Ghidra P0 accepts PE targets only.",
      diagnostics,
    };
  if (target.architecture !== "x86" && target.architecture !== "x86_64")
    return {
      status: "unsupported",
      code: "architecture_unsupported",
      reason: "Windows Ghidra P0 accepts x86 and x86-64 PE targets only.",
      diagnostics,
    };
  if (
    target.executableRole !== "application" &&
    target.executableRole !== "shared-library"
  )
    return {
      status: "unsupported",
      code: "target_role_unsupported",
      reason:
        "Windows Ghidra P0 accepts PE applications and DLLs, not non-executable or unclassified images.",
      diagnostics,
    };
  if (target.managed !== false)
    return {
      status: "unsupported",
      code: "managed_target_unsupported",
      reason:
        "Windows Ghidra P0 accepts native PE applications and DLLs; managed or unclassified PE targets are unsupported.",
      diagnostics,
    };
  return {
    status: "supported",
    code: null,
    reason: null,
    diagnostics,
  };
};
