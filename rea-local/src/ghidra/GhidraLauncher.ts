import {
  snapshotGhidraMipsSoftFloatModule,
  type GhidraMipsSoftFloatModule,
} from "./GhidraMipsSoftFloat.js";
import {
  snapshotGhidraRiscvSoftFloatModule,
  type GhidraRiscvSoftFloatModule,
} from "./GhidraRiscvSoftFloat.js";
import {
  gamecubeDolAdmissionSchema,
  type GamecubeDolAdmission,
} from "../domain/gamecubeDolAdmission.js";
import {
  ghidraDolSectionFile,
  GHIDRA_GAMECUBE_DOL_LANGUAGE,
} from "./GhidraDolProfile.js";
import {
  rawBinaryAdmissionSchema,
  type RawBinaryAdmission,
} from "../domain/rawBinary.js";
import { ghidraRawBinaryLanguage } from "./GhidraRawBinaryLanguage.js";
import type { GhidraPackedProgram } from "./GhidraCheckpoint.js";
import {
  GHIDRA_SEED_SCRIPT,
  snapshotGhidraAnalysisSeeds,
  type GhidraSeedCommitment,
} from "./GhidraAnalysisSeeds.js";
import { ghidraAnalysisTimeoutValueSchema } from "../config/ghidraStartupTimeout.js";
import type { GhidraLanguageOverride } from "../config/ghidraLanguageOverride.js";
import { snapshotEnvironment } from "../process/snapshotEnvironment.js";
import { mkdir, realpath } from "node:fs/promises";
import { basename, dirname, join, posix, win32 } from "node:path";
import {
  GhidraProjectFiles,
  type GhidraProjectCommitment,
} from "./GhidraProjectSnapshot.js";

import writeFileAtomic from "write-file-atomic";

import { windowsPrivateRuntime } from "../windows/WindowsPrivateRuntime.js";
import {
  quoteWindowsBatchToken,
  windowsBatchCommand,
  WindowsBatchCommandError,
} from "../process/WindowsBatchCommand.js";

import { AnalysisCancelledError } from "../domain/analysisErrorCore.js";
import { err, ok, type Result } from "../domain/result.js";
import {
  type ProviderProcessLaunch,
  spawnOwnedProviderProcess,
  withOwnedProviderProcessCleanup,
} from "../process/ProviderProcess.js";
import { ghidraJavaEnvironment } from "./GhidraInstallation.js";
import { ghidraJavaLaunch } from "./GhidraJavaLaunch.js";
import type { GhidraTransportKind } from "./GhidraTransport.js";
import {
  snapshotGhidraExtensions,
  type GhidraExtension,
} from "./extensions/GhidraExtensions.js";

import {
  inspectGhidraPspExtension,
  type GhidraPspExtension,
} from "./GhidraPspExtension.js";

/** Private paths and identity material for one headless Ghidra import. */
export interface GhidraLaunchSession {
  readonly checkpoint?: true;
  readonly packedProgram?: GhidraPackedProgram;
  readonly runtimeRoot: string;
  readonly transport: GhidraTransportKind;
  readonly endpointPath: string;
  readonly token: string;
  readonly runId: string;
  readonly targetPath: string;
  readonly targetSha256: string;
  readonly providerVersion: string;
  readonly profileDigest: string;
  readonly analysisTimeoutSeconds?: number;
}

/** Process plus private log coordinates returned by a Ghidra launcher. */
export type GhidraLaunch = ProviderProcessLaunch & {
  readonly projectRoot: string;
  readonly ghidraLogPath: string;
  readonly scriptLogPath: string;
};

/** Provider-owned capability that starts one isolated headless analysis. */
export interface GhidraLauncher {
  close?(): Promise<void>;
  launch(
    session: GhidraLaunchSession,
    options?: { readonly signal?: AbortSignal },
  ): Promise<Result<GhidraLaunch, GhidraLaunchError | AnalysisCancelledError>>;
}

/** Local launch failure retained as the cause of a provider-neutral error. */
export class GhidraLaunchError extends Error {
  readonly #partialLaunch: GhidraLaunch | undefined;

  constructor(
    message: string,
    options?: ErrorOptions & { readonly partialLaunch?: GhidraLaunch },
  ) {
    const { partialLaunch, ...errorOptions } = options ?? {};
    super(message, errorOptions);
    this.name = "GhidraLaunchError";
    this.#partialLaunch = partialLaunch;
  }

  /** Process ownership retained for the client to retry an incomplete rollback. */
  get partialLaunch(): GhidraLaunch | undefined {
    return this.#partialLaunch;
  }
}

/** Static coordinates for an extracted Ghidra release and packaged script. */
export interface GhidraHeadlessLauncherOptions {
  readonly existingProject?: GhidraProjectCommitment;
  readonly environment: Readonly<NodeJS.ProcessEnv>;
  readonly analyzeHeadlessPath: string;
  readonly javaHome?: string;
  readonly bridgeScriptPath: string;
  readonly platform?: NodeJS.Platform;
  readonly comSpec?: string;
  /** Select the admitted 16-bit real-mode MZ import instead of auto-detection. */
  readonly dosMz?: true;
  readonly dosCom?: true;
  readonly rawBinary?: RawBinaryAdmission;
  readonly gamecubeDol?: GamecubeDolAdmission;
  /** Forced Dalvik language committed by the DEX-header analysis profile. */
  readonly dex?: string;
  /** Explicit import language committed by the analysis profile. */
  readonly languageOverride?: GhidraLanguageOverride;
  /** Caller seeds committed by the analysis profile, applied before analysis. */
  readonly analysisSeeds?: GhidraSeedCommitment;
  readonly analysisExtensions?: readonly GhidraExtension[];
  readonly pspExtension?: GhidraPspExtension;
  readonly riscvSoftFloatModule?: GhidraRiscvSoftFloatModule;
  readonly mipsSoftFloatModule?: GhidraMipsSoftFloatModule;
  /** Spawn seam for provider-boundary lifecycle tests. */
  readonly spawnProcess?: typeof spawnOwnedProviderProcess;
}

/** Launch Ghidra without copying scripts into or modifying its installation. */
export class GhidraHeadlessLauncher implements GhidraLauncher {
  readonly #projectFiles = new GhidraProjectFiles();
  close(): Promise<void> {
    return this.#projectFiles.close();
  }
  readonly options: GhidraHeadlessLauncherOptions;
  constructor(options: GhidraHeadlessLauncherOptions) {
    this.options = {
      ...options,
      environment: snapshotEnvironment(options.environment, options.platform),
    };
  }

  async launch(
    session: GhidraLaunchSession,
    options: { readonly signal?: AbortSignal } = {},
  ): Promise<Result<GhidraLaunch, GhidraLaunchError | AnalysisCancelledError>> {
    if (isAborted(options.signal))
      return err(new AnalysisCancelledError("open_binary"));
    const paths = ghidraRuntimePaths(session.runtimeRoot);
    const platform = this.options.platform ?? process.platform;
    let started: ReturnType<typeof withOwnedProviderProcessCleanup> | undefined;
    try {
      if (
        this.options.existingProject !== undefined &&
        (this.options.analysisSeeds !== undefined ||
          (this.options.analysisExtensions?.length ?? 0) > 0)
      )
        throw new GhidraLaunchError(
          "Existing projects cannot apply fresh seed or extension settings",
        );
      const psp = this.options.pspExtension;
      if (psp !== undefined) {
        const installedRoot = await realpath(
          join(
            dirname(this.options.analyzeHeadlessPath),
            "..",
            "Ghidra",
            "Extensions",
            "ghidra-allegrex",
          ),
        );
        if (installedRoot !== psp.root)
          throw new GhidraLaunchError(
            "Allegrex profile does not belong to the selected Ghidra installation.",
          );
        const inspected = await inspectGhidraPspExtension(
          psp.root,
          psp.ghidra_version,
          options.signal,
        );
        if (inspected.sha256 !== psp.sha256)
          throw new GhidraLaunchError(
            "Installed Allegrex content changed since profile resolution; reopen the target to resolve a fresh profile.",
          );
      }
      await createGhidraRuntimeDirectories(paths, platform);
      const riscvSoftFloatModule = this.options.riscvSoftFloatModule;
      const mipsSoftFloatModule = this.options.mipsSoftFloatModule;
      if (
        riscvSoftFloatModule !== undefined &&
        mipsSoftFloatModule !== undefined
      )
        throw new GhidraLaunchError(
          "Only one private soft-float processor module may own the import convention",
        );
      const softFloatModule = riscvSoftFloatModule ?? mipsSoftFloatModule;
      const softFloatName =
        riscvSoftFloatModule === undefined ? "MIPS o32" : "RV32";
      if (
        softFloatModule !== undefined &&
        (platform === "win32" ||
          session.packedProgram !== undefined ||
          this.options.existingProject !== undefined ||
          this.options.rawBinary !== undefined ||
          this.options.gamecubeDol !== undefined ||
          this.options.dosMz ||
          this.options.dosCom ||
          this.options.dex !== undefined ||
          this.options.pspExtension !== undefined ||
          (this.options.analysisExtensions?.length ?? 0) > 0 ||
          this.options.languageOverride?.languageId !==
            softFloatModule.language_id ||
          this.options.languageOverride.compilerSpecId !==
            softFloatModule.compiler_spec_id)
      )
        throw new GhidraLaunchError(
          `Private ${softFloatName} soft-float import cannot combine another loader, project, checkpoint, extension or compiler convention`,
        );
      if (
        softFloatModule !== undefined &&
        (await realpath(dirname(dirname(this.options.analyzeHeadlessPath)))) !==
          softFloatModule.installation_root
      )
        throw new GhidraLaunchError(
          `The ${softFloatName} compiler module does not belong to the selected Ghidra installation`,
        );
      const externalModulePath =
        riscvSoftFloatModule !== undefined
          ? await snapshotGhidraRiscvSoftFloatModule(
              riscvSoftFloatModule,
              session.runtimeRoot,
              options.signal,
            )
          : mipsSoftFloatModule !== undefined
            ? await snapshotGhidraMipsSoftFloatModule(
                mipsSoftFloatModule,
                session.runtimeRoot,
                options.signal,
              )
            : undefined;

      if (this.options.existingProject !== undefined)
        await this.#projectFiles.copy(
          this.options.existingProject,
          paths.projectRoot,
          options.signal,
        );
      const seedPath =
        this.options.analysisSeeds === undefined ||
        session.packedProgram !== undefined
          ? undefined
          : await snapshotGhidraAnalysisSeeds(
              this.options.analysisSeeds,
              session.runtimeRoot,
            );
      const extensions = await snapshotGhidraExtensions(
        this.options.analysisExtensions ?? [],
        session.runtimeRoot,
      );
      const dolPath =
        this.options.gamecubeDol === undefined
          ? undefined
          : join(session.runtimeRoot, "dol-sections.txt");
      if (dolPath !== undefined && this.options.gamecubeDol !== undefined)
        await writeGhidraRuntimeFile(
          dolPath,
          ghidraDolSectionFile(
            gamecubeDolAdmissionSchema.parse(this.options.gamecubeDol).header,
          ),
          platform,
        );
      await writeGhidraRuntimeFile(
        paths.descriptorPath,
        `${JSON.stringify({
          transport: session.transport,
          endpoint_path: session.endpointPath,
          token: session.token,
          run_id: session.runId,
          target_sha256: session.targetSha256,
          provider_version: session.providerVersion,
          profile_digest: session.profileDigest,
          ...(session.checkpoint === undefined
            ? {}
            : { checkpoint_enabled: true }),
          ...(session.packedProgram === undefined
            ? {}
            : {
                restored_analysis_complete:
                  session.packedProgram.analysis_complete,
              }),
          ...(this.options.existingProject === undefined
            ? {}
            : { existing_project: true }),
          ...(session.analysisTimeoutSeconds === undefined
            ? {}
            : { analysis_timeout_seconds: session.analysisTimeoutSeconds }),
          ...(extensions.length === 0
            ? {}
            : { analysis_extensions: extensions }),
        })}\n`,
        platform,
      );
      if (isAborted(options.signal))
        return err(new AnalysisCancelledError("open_binary"));
      const headlessArguments = ghidraHeadlessArguments({
        ...(session.packedProgram === undefined
          ? {}
          : { packedProgramPath: session.packedProgram.path }),
        ...(session.analysisTimeoutSeconds === undefined
          ? {}
          : { analysisTimeoutSeconds: session.analysisTimeoutSeconds }),
        platform,
        ...(this.options.existingProject === undefined
          ? {}
          : { existingProject: this.options.existingProject }),
        ...(psp === undefined ? {} : { psp: true as const }),
        projectRoot: paths.projectRoot,
        targetPath: session.targetPath,
        bridgeScriptPath: this.options.bridgeScriptPath,
        descriptorPath: paths.descriptorPath,
        ghidraLogPath: paths.ghidraLogPath,
        scriptLogPath: paths.scriptLogPath,
        ...(this.options.rawBinary === undefined
          ? {}
          : { rawBinary: this.options.rawBinary }),
        ...(this.options.gamecubeDol === undefined
          ? {}
          : { gamecubeDol: this.options.gamecubeDol }),
        ...(dolPath === undefined ? {} : { dolPath }),
        ...(this.options.dosCom === undefined
          ? {}
          : { dosCom: this.options.dosCom }),
        ...(this.options.dosMz === undefined
          ? {}
          : { dosMz: this.options.dosMz }),
        ...(this.options.dex === undefined ? {} : { dex: this.options.dex }),
        ...(this.options.languageOverride === undefined
          ? {}
          : { languageOverride: this.options.languageOverride }),
        ...(seedPath === undefined ? {} : { seedPath }),
      });
      const scriptCommand = ghidraHeadlessCommand({
        environment: this.options.environment,
        platform,
        analyzeHeadlessPath: this.options.analyzeHeadlessPath,
        arguments: headlessArguments,
        ...(this.options.comSpec === undefined
          ? {}
          : { comSpec: this.options.comSpec }),
      });
      const environment = ghidraLaunchEnvironment(
        paths,
        this.options.javaHome,
        platform,
        scriptCommand.command,
        this.options.environment,
      );
      if (platform !== "win32" && this.options.javaHome === undefined)
        throw new GhidraLaunchError(
          "POSIX Ghidra requires its inspected JDK home",
        );
      const command =
        platform !== "win32" && this.options.javaHome !== undefined
          ? await ghidraJavaLaunch({
              platform,
              analyzeHeadlessPath: this.options.analyzeHeadlessPath,
              javaHome: this.options.javaHome,
              homeRoot: paths.homeRoot,
              tempRoot: paths.tempRoot,
              arguments: headlessArguments,
              ...(externalModulePath === undefined
                ? {}
                : { externalModulePath }),
              environment,
              ...(options.signal === undefined
                ? {}
                : { signal: options.signal }),
            })
          : { ...scriptCommand, environment };
      started = withOwnedProviderProcessCleanup(
        await (this.options.spawnProcess ?? spawnOwnedProviderProcess)({
          command: command.command,
          arguments: command.arguments,
          runId: session.runId,
          // POSIX launches the inspected JVM directly; script wrappers cannot
          // preserve JVM property paths containing spaces as single arguments.
          expectedCommand: platform !== "win32" ? command.command : null,
          windowsVerbatimArguments: platform === "win32",
          platform,
          env: command.environment,
          hostEnvironment: {},
          ...(options.signal === undefined ? {} : { signal: options.signal }),
        }),
        platform,
      );
      const partialLaunch = ownedGhidraLaunch(started, paths);
      await writeGhidraRuntimeFile(
        paths.ownershipPath,
        `${JSON.stringify({
          run_id: session.runId,
          transport: session.transport,
          endpoint_path: session.endpointPath,
          pid: started.ownership.leaderPid,
          process_group_id: started.ownership.processGroupId,
          parent_pid: process.pid,
          ownership_kind:
            platform === "win32" ? "windows-job-object" : "posix-process-group",
          launcher: command.command,
          headless_script: this.options.analyzeHeadlessPath,
          created_at: new Date().toISOString(),
        })}\n`,
        platform,
      );
      if (isAborted(options.signal)) {
        throw new AnalysisCancelledError("open_binary");
      }
      return ok(partialLaunch);
    } catch (cause: unknown) {
      const primary = isAborted(options.signal)
        ? new AnalysisCancelledError("open_binary", { cause })
        : new GhidraLaunchError("Ghidra headless launch failed", { cause });
      if (started === undefined) return err(primary);

      let cleanupFailure: unknown;
      try {
        const cleanup = await started.cleanup();
        if (!cleanup.cleaned)
          cleanupFailure = new Error(
            `Ghidra process cleanup was incomplete: ${cleanup.reason}`,
          );
      } catch (failure: unknown) {
        cleanupFailure = failure;
      }
      if (cleanupFailure !== undefined) {
        const partialLaunch = ownedGhidraLaunch(started, paths);
        const primaryMessage = isAborted(options.signal)
          ? primary.message
          : `Ghidra headless launch failed: ${cause instanceof Error ? cause.message : String(cause)}`;
        return err(
          new GhidraLaunchError(
            `${primaryMessage}; process cleanup remains incomplete`,
            {
              cause: new AggregateError(
                [primary, cleanupFailure],
                "Ghidra launch rollback did not release its process",
                { cause: primary },
              ),
              partialLaunch,
            },
          ),
        );
      }
      return err(primary);
    }
  }
}

const ownedGhidraLaunch = (
  spawned: ReturnType<typeof withOwnedProviderProcessCleanup>,
  paths: ReturnType<typeof ghidraRuntimePaths>,
): GhidraLaunch => ({
  ...ownedGhidraProcess(spawned),
  projectRoot: paths.projectRoot,
  ghidraLogPath: paths.ghidraLogPath,
  scriptLogPath: paths.scriptLogPath,
});

const ownedGhidraProcess = (
  spawned: ReturnType<typeof withOwnedProviderProcessCleanup>,
): Pick<
  Extract<ProviderProcessLaunch, { readonly ownsProcessLifetime: true }>,
  "process" | "ownsProcessLifetime" | "ownership" | "cleanup"
> => ({
  process: spawned.process,
  ownsProcessLifetime: true,
  ownership: spawned.ownership,
  cleanup: spawned.cleanup,
});

/** Exact executable and argv passed to shell-free process creation. */
export interface GhidraHeadlessCommand {
  readonly command: string;
  readonly arguments: readonly string[];
}

/** Build a direct POSIX launch or a conservatively quoted Windows batch call. */
export const ghidraHeadlessCommand = (options: {
  readonly environment: Readonly<NodeJS.ProcessEnv>;
  readonly platform: NodeJS.Platform;
  readonly analyzeHeadlessPath: string;
  readonly arguments: readonly string[];
  readonly comSpec?: string;
}): GhidraHeadlessCommand => {
  if (options.platform !== "win32")
    return {
      command: options.analyzeHeadlessPath,
      arguments: [...options.arguments],
    };
  const command = ghidraBatchStep(() =>
    windowsBatchCommand({
      environment: options.environment,
      batchPath: options.analyzeHeadlessPath,
      arguments: options.arguments,
      ...(options.comSpec === undefined ? {} : { comSpec: options.comSpec }),
    }),
  );
  if ((command.arguments.at(-1)?.length ?? 0) > 30_000)
    throw new GhidraLaunchError(
      "Windows Ghidra command exceeds the P0 length limit",
    );
  return command;
};

/** Keep Ghidra's launch error type and P0 wording for shared batch checks. */
const ghidraBatchStep = <T>(step: () => T): T => {
  try {
    return step();
  } catch (cause: unknown) {
    if (!(cause instanceof WindowsBatchCommandError)) throw cause;
    throw new GhidraLaunchError(
      cause.reason === "metacharacter"
        ? "Windows Ghidra P0 paths cannot contain command-interpreter metacharacters"
        : cause.message,
      { cause },
    );
  }
};

/** Paths encoded into one bounded analyzeHeadless invocation. */
export interface GhidraHeadlessArgumentOptions {
  readonly packedProgramPath?: string;
  readonly existingProject?: GhidraProjectCommitment;
  readonly analysisTimeoutSeconds?: number;
  readonly platform?: NodeJS.Platform;
  readonly projectRoot: string;
  readonly targetPath: string;
  readonly bridgeScriptPath: string;
  readonly descriptorPath: string;
  readonly ghidraLogPath: string;
  readonly scriptLogPath: string;
  readonly psp?: true;
  readonly dosMz?: true;
  readonly dosCom?: true;
  readonly rawBinary?: RawBinaryAdmission;
  readonly gamecubeDol?: GamecubeDolAdmission;
  /** Forced Dalvik language id for a DEX import, committed from the header version. */
  readonly dex?: string;
  readonly languageOverride?: GhidraLanguageOverride;
  /** Canonical seed snapshot passed to the pre-analysis seed script. */
  readonly seedPath?: string;
  readonly dolPath?: string;
}

/** Build the complete read-only headless invocation in deterministic order. */
export const ghidraHeadlessArguments = (
  options: GhidraHeadlessArgumentOptions,
): readonly string[] => {
  // Bridge script paths use the target platform's syntax, which differs from
  // the host when building a cross-platform invocation.
  const scriptPath =
    (options.platform ?? process.platform) === "win32" ? win32 : posix;
  const bridgeDirectory = scriptPath.dirname(options.bridgeScriptPath);
  const override = options.languageOverride;
  const dol =
    options.gamecubeDol === undefined
      ? undefined
      : gamecubeDolAdmissionSchema.parse(options.gamecubeDol);
  if ((dol === undefined) !== (options.dolPath === undefined))
    throw new GhidraLaunchError(
      "DOL admission and its private section plan must be supplied together",
    );
  if (
    dol !== undefined &&
    (options.packedProgramPath !== undefined ||
      options.existingProject !== undefined ||
      options.rawBinary !== undefined ||
      options.dosMz ||
      options.dosCom ||
      options.psp ||
      options.dex !== undefined ||
      override !== undefined ||
      (options.platform ?? process.platform) === "win32")
  )
    throw new GhidraLaunchError(
      "DOL import cannot combine another loader, project, checkpoint, language override or Windows import",
    );
  const raw =
    options.rawBinary === undefined
      ? undefined
      : rawBinaryAdmissionSchema.parse(options.rawBinary);
  const rawLanguage =
    raw === undefined ? undefined : ghidraRawBinaryLanguage(raw.architecture);
  if (
    raw !== undefined &&
    (options.packedProgramPath !== undefined ||
      options.dosMz ||
      options.dosCom ||
      options.psp ||
      options.dex !== undefined ||
      override !== undefined)
  )
    throw new GhidraLaunchError(
      "Raw import cannot combine another loader, checkpoint or language override",
    );
  const existing = options.existingProject;
  if (existing !== undefined) {
    if (
      (options.platform ?? process.platform) === "win32" ||
      options.psp ||
      options.dosMz ||
      options.dosCom ||
      options.rawBinary !== undefined ||
      options.dex !== undefined ||
      override !== undefined ||
      options.seedPath !== undefined ||
      options.analysisTimeoutSeconds !== undefined
    )
      throw new GhidraLaunchError(
        "Existing projects cannot apply fresh import or analysis settings",
      );
    return [
      options.projectRoot,
      existing.project_name,
      "-process",
      existing.program_name,
      "-noanalysis",
      "-readOnly",
      "-log",
      options.ghidraLogPath,
      "-scriptlog",
      options.scriptLogPath,
      "-scriptPath",
      bridgeDirectory,
      "-postScript",
      options.bridgeScriptPath,
      options.descriptorPath,
    ];
  }
  ghidraAnalysisTimeoutValueSchema
    .optional()
    .parse(options.analysisTimeoutSeconds);
  if (
    options.psp === true &&
    (options.dosMz === true ||
      options.dosCom === true ||
      override !== undefined)
  )
    throw new Error(
      "A PSP ELF import cannot be combined with DOS or a generic Ghidra language override.",
    );
  if (
    override !== undefined &&
    (options.dosMz === true ||
      options.dosCom === true ||
      options.dex !== undefined)
  )
    throw new Error(
      "A Ghidra language override cannot be combined with a DOS or DEX import.",
    );
  if (
    options.dex !== undefined &&
    (options.psp === true || options.dosMz === true || options.dosCom === true)
  )
    throw new Error(
      "A DEX import cannot be combined with a PSP or DOS import.",
    );
  return [
    options.projectRoot,
    "rea-project",
    "-import",
    options.packedProgramPath ?? options.targetPath,
    ...(options.packedProgramPath !== undefined ? ["-noanalysis"] : []),
    ...(options.packedProgramPath !== undefined
      ? []
      : dol !== undefined
        ? [
            "-loader",
            "BinaryLoader",
            "-loader-baseAddr",
            "0",
            "-processor",
            GHIDRA_GAMECUBE_DOL_LANGUAGE.languageId,
            "-cspec",
            GHIDRA_GAMECUBE_DOL_LANGUAGE.compilerSpecId,
          ]
        : raw !== undefined && rawLanguage !== undefined
          ? [
              "-loader",
              "BinaryLoader",
              "-loader-baseAddr",
              raw.loadAddress.slice(2),
              "-processor",
              rawLanguage.languageId,
              "-cspec",
              rawLanguage.compilerSpecId,
            ]
          : options.dosMz === true
            ? [
                "-loader",
                "MzLoader",
                "-processor",
                "x86:LE:16:Real Mode",
                "-cspec",
                "default",
              ]
            : options.dosCom === true
              ? [
                  "-loader",
                  "BinaryLoader",
                  "-loader-baseAddr",
                  "1000:0100",
                  "-processor",
                  "x86:LE:16:Real Mode",
                  "-cspec",
                  "default",
                ]
              : options.psp === true
                ? [
                    "-loader",
                    "PspElfLoader",
                    "-processor",
                    "Allegrex:LE:32:default",
                    "-cspec",
                    "default",
                  ]
                : options.dex !== undefined
                  ? [
                      "-loader",
                      "DexLoader",
                      "-processor",
                      options.dex,
                      "-cspec",
                      "default",
                    ]
                  : override !== undefined
                    ? [
                        "-processor",
                        override.languageId,
                        ...(override.compilerSpecId === undefined
                          ? []
                          : ["-cspec", override.compilerSpecId]),
                      ]
                    : []),
    ...(options.analysisTimeoutSeconds === undefined
      ? []
      : ["-analysisTimeoutPerFile", String(options.analysisTimeoutSeconds)]),
    "-readOnly",
    "-deleteProject",
    "-log",
    options.ghidraLogPath,
    "-scriptlog",
    options.scriptLogPath,
    "-scriptPath",
    bridgeDirectory,
    ...(options.dosCom === true
      ? [
          "-preScript",
          scriptPath.join(bridgeDirectory, "ReaGhidraPrepareCom.java"),
        ]
      : []),
    ...(raw === undefined || rawLanguage === undefined
      ? []
      : [
          "-preScript",
          scriptPath.join(bridgeDirectory, "ReaGhidraPrepareRaw.java"),
          rawLanguage.languageId,
          raw.loadAddress,
          raw.entryPoint,
          String(raw.fileBytes),
        ]),
    ...(options.dolPath === undefined
      ? []
      : [
          "-preScript",
          scriptPath.join(bridgeDirectory, "ReaGhidraPrepareDol.java"),
          options.dolPath,
        ]),
    // Seeds follow any loader preparation and precede default auto-analysis.
    ...(options.seedPath === undefined
      ? []
      : [
          "-preScript",
          scriptPath.join(bridgeDirectory, GHIDRA_SEED_SCRIPT),
          options.seedPath,
        ]),
    // Ghidra creates Dalvik methods during auto-analysis; redefining the
    // string pool before analysis would erase its function discovery. Pool
    // definition therefore runs after analysis, before the session serves.
    ...(options.dex === undefined
      ? []
      : [
          "-postScript",
          scriptPath.join(bridgeDirectory, "ReaGhidraPrepareDex.java"),
        ]),
    ...((options.platform ?? process.platform) === "win32" ||
    options.packedProgramPath !== undefined
      ? []
      : [
          "-postScript",
          scriptPath.join(bridgeDirectory, "ReaGhidraNoReturnFix.java"),
        ]),
    "-postScript",
    // Ghidra checks the caller's cwd before scriptPath for a basename. Select
    // the packaged source explicitly so unrelated entries cannot shadow it.
    options.bridgeScriptPath,
    options.descriptorPath,
  ];
};

const ghidraRuntimePaths = (runtimeRoot: string) => ({
  projectRoot: join(runtimeRoot, "project"),
  homeRoot: join(runtimeRoot, "home"),
  tempRoot: join(runtimeRoot, "tmp"),
  cacheRoot: join(runtimeRoot, "cache"),
  configRoot: join(runtimeRoot, "config"),
  dataRoot: join(runtimeRoot, "data"),
  descriptorPath: join(runtimeRoot, "session.json"),
  ownershipPath: join(runtimeRoot, "ownership.json"),
  ghidraLogPath: join(runtimeRoot, "ghidra.log"),
  scriptLogPath: join(runtimeRoot, "script.log"),
});

const createGhidraRuntimeDirectories = async (
  paths: ReturnType<typeof ghidraRuntimePaths>,
  platform: NodeJS.Platform,
): Promise<void> => {
  if (platform === "win32") {
    const runtime = windowsPrivateRuntime(dirname(paths.projectRoot));
    for (const path of [
      paths.projectRoot,
      paths.homeRoot,
      paths.tempRoot,
      paths.cacheRoot,
      paths.configRoot,
      paths.dataRoot,
    ])
      runtime.mkdir(basename(path));
    return;
  }
  await Promise.all(
    [
      paths.projectRoot,
      paths.homeRoot,
      paths.tempRoot,
      paths.cacheRoot,
      paths.configRoot,
      paths.dataRoot,
    ].map((path) => mkdir(path, { recursive: true, mode: 0o700 })),
  );
};

const writeGhidraRuntimeFile = async (
  path: string,
  content: string,
  platform: NodeJS.Platform,
): Promise<void> => {
  if (platform === "win32") {
    windowsPrivateRuntime(dirname(path)).writeFile(basename(path), content);
    return;
  }
  await writeFileAtomic(path, content, { encoding: "utf8", mode: 0o600 });
};

const ghidraLaunchEnvironment = (
  paths: ReturnType<typeof ghidraRuntimePaths>,
  javaHome: string | undefined,
  platform: NodeJS.Platform,
  executable: string,
  selectedEnvironment: Readonly<NodeJS.ProcessEnv>,
): NodeJS.ProcessEnv => {
  return {
    ...ghidraJavaEnvironment(javaHome, selectedEnvironment, platform),
    ...ghidraHeadlessJavaOptions(paths.homeRoot, paths.tempRoot, platform),
    HOME: paths.homeRoot,
    TMPDIR: paths.tempRoot,
    ...(platform === "win32"
      ? {
          // Batch FOR /F launches another command interpreter through ComSpec.
          // Use the same executable with the spelling consumed by cmd.exe.
          ComSpec: executable.replaceAll("/", "\\"),
          USERPROFILE: paths.homeRoot,
          APPDATA: paths.configRoot,
          LOCALAPPDATA: paths.cacheRoot,
          TEMP: paths.tempRoot,
          TMP: paths.tempRoot,
        }
      : {}),
    XDG_CACHE_HOME: paths.cacheRoot,
    XDG_CONFIG_HOME: paths.configRoot,
    XDG_DATA_HOME: paths.dataRoot,
  };
};

/** Encode provider-owned JVM paths for the platform launcher that consumes them. */
export const ghidraHeadlessJavaOptions = (
  homeRoot: string,
  tempRoot: string,
  platform: NodeJS.Platform,
): Pick<
  NodeJS.ProcessEnv,
  "JDK_JAVA_OPTIONS" | "GHIDRA_HEADLESS_JAVA_OPTIONS"
> => {
  const options = [`-Duser.home=${homeRoot}`, `-Djava.io.tmpdir=${tempRoot}`];
  if (platform === "win32")
    return {
      JDK_JAVA_OPTIONS: [...options, "-XX:-UsePerfData"]
        .map((option) => ghidraBatchStep(() => quoteWindowsBatchToken(option)))
        .join(" "),
      GHIDRA_HEADLESS_JAVA_OPTIONS: "",
    };
  // POSIX launches the JVM directly, so these properties travel as separate
  // argv items instead of the shell-split analyzeHeadless option list.
  return { JDK_JAVA_OPTIONS: "", GHIDRA_HEADLESS_JAVA_OPTIONS: "" };
};

const isAborted = (signal?: AbortSignal): boolean => signal?.aborted === true;
