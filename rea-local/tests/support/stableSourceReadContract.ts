import { PeUnwindRangesProvider } from "../../src/native/pe/PeUnwindRangesProvider.js";
import { PeUnwindRangesService } from "../../src/application/binaryDiagnostics/PeUnwindRangesService.js";
import {
  inspectPeUnwindRangesInputSchema,
  type PeUnwindRanges,
} from "../../src/domain/native/peUnwindRanges.js";
import { PeOverlayProvider } from "../../src/native/pe/PeOverlayProvider.js";
import { PeOverlayService } from "../../src/application/binaryDiagnostics/PeOverlayService.js";
import {
  inspectPeOverlayInputSchema,
  type PeOverlay,
} from "../../src/domain/native/peOverlay.js";
import { MachoFunctionStartsProvider } from "../../src/native/apple/MachoFunctionStartsProvider.js";
import { MachoFunctionStartsService } from "../../src/application/binaryDiagnostics/MachoFunctionStartsService.js";
import {
  inspectMachoFunctionStartsInputSchema,
  type MachoFunctionStarts,
} from "../../src/domain/native/machoFunctionStarts.js";
import { KernelBuildConfigProvider } from "../../src/native/elf/KernelBuildConfigProvider.js";
import { KernelBuildConfigService } from "../../src/application/binaryDiagnostics/KernelBuildConfigService.js";
import {
  inspectKernelBuildConfigInputSchema,
  type KernelBuildConfig,
} from "../../src/domain/native/kernelBuildConfig.js";
import { createHash } from "node:crypto";
import { open as fsOpen, writeFile, type FileHandle } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { ElfUnwindRangesProvider } from "../../src/native/elf/ElfUnwindRangesProvider.js";
import { KernelModuleProvider } from "../../src/native/elf/KernelModuleProvider.js";
import { inspectKernelModuleInputSchema } from "../../src/domain/native/kernelModule.js";
import type { KernelModule } from "../../src/domain/native/kernelModule.js";
import type { ElfUnwindRanges } from "../../src/domain/native/elfUnwindRanges.js";
import type { ExecutionOptions } from "../../src/application/AnalysisProvider.js";
import { KernelModuleService } from "../../src/application/binaryDiagnostics/KernelModuleService.js";
import { ElfUnwindRangesService } from "../../src/application/binaryDiagnostics/ElfUnwindRangesService.js";
import { inspectElfUnwindRangesInputSchema } from "../../src/domain/native/elfUnwindRanges.js";
import { parseEvidence } from "../../src/domain/evidence.js";
import { createTestTempDirectory } from "../fixtures/temporaryDirectory.js";

vi.mock("node:fs/promises", async (original) => {
  const actual = await original<typeof import("node:fs/promises")>();
  return { ...actual, open: vi.fn(actual.open) };
});
type Report =
  | KernelModule
  | ElfUnwindRanges
  | KernelBuildConfig
  | MachoFunctionStarts
  | PeOverlay
  | PeUnwindRanges;

type ReadKind =
  | "unwind"
  | "kernel"
  | "kernel-config"
  | "macho-starts"
  | "pe-overlay"
  | "pe-unwind";
const readContractFixture = (kind: ReadKind): Buffer => {
  const bytes = Buffer.alloc(64 + 320 * 56);
  bytes.set([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1]);
  bytes.writeUInt16LE(3, 16);
  bytes.writeUInt16LE(62, 18);
  bytes.writeUInt32LE(1, 20);
  bytes.writeBigUInt64LE(64n, 32);
  bytes.writeUInt16LE(64, 52);
  bytes.writeUInt16LE(56, 54);
  bytes.writeUInt16LE(320, 56);
  if (kind === "kernel") {
    bytes.writeUInt16LE(1, 16);
    bytes.writeBigUInt64LE(0n, 32);
    bytes.writeUInt16LE(0, 56);
    bytes.writeBigUInt64LE(64n, 40);
    bytes.writeUInt16LE(64, 58);
    bytes.writeUInt16LE(280, 60);
  }
  if (kind === "macho-starts") {
    bytes.fill(0);
    bytes.writeUInt32LE(0xfeedfacf, 0);
    bytes.writeUInt32LE(0x1000007, 4);
    bytes.writeUInt32LE(3, 8);
    bytes.writeUInt32LE(6, 12);
  }
  if (kind === "pe-overlay" || kind === "pe-unwind") {
    bytes.fill(0);
    bytes.writeUInt16LE(0x5a4d, 0);
    bytes.writeUInt32LE(128, 60);
    bytes.writeUInt32LE(0x4550, 128);
    bytes.writeUInt16LE(0x8664, 132);
    bytes.writeUInt16LE(240, 148);
    bytes.writeUInt16LE(0x20b, 152);
    bytes.writeUInt32LE(4096, 184);
    bytes.writeUInt32LE(512, 188);
    bytes.writeUInt32LE(512, 212);
    bytes.writeUInt32LE(16, 260);
  }
  if (kind === "pe-unwind") {
    bytes.writeUInt16LE(1, 134);
    bytes.writeUInt32LE(4096, 392 + 12);
    bytes.writeUInt32LE(bytes.length - 512, 392 + 8);
    bytes.writeUInt32LE(bytes.length - 512, 392 + 16);
    bytes.writeUInt32LE(512, 392 + 20);
    bytes.writeUInt32LE(0x40000040, 392 + 36);
    bytes.writeUInt32LE(4096, 288);
    bytes.writeUInt32LE(12, 292);
    bytes.writeUInt32LE(0x1100, 512);
    bytes.writeUInt32LE(0x1110, 516);
    bytes.writeUInt32LE(0x1200, 520);
    bytes[1024] = 1;
  }
  return bytes;
};

const installForeignReadGuard = async (kind: ReadKind) => {
  if (kind === "pe-unwind") {
    const p = await import("../../src/native/pe/PeUnwindRangesParser.js"),
      real = p.parsePeUnwindRanges;
    vi.spyOn(p, "parsePeUnwindRanges").mockImplementation(async (...args) => {
      await args[0].readRange(args[0].size + 1, 1);
      return real(...args);
    });
  } else if (kind === "pe-overlay") {
    const p = await import("../../src/native/pe/PeOverlayParser.js"),
      real = p.parsePeOverlay;
    vi.spyOn(p, "parsePeOverlay").mockImplementation(async (...args) => {
      await args[0].readRange(args[0].size + 1, 1);
      return real(...args);
    });
  } else if (kind === "macho-starts") {
    const p = await import("../../src/native/apple/MachoFunctionStarts.js"),
      real = p.parseMachoFunctionStarts;
    vi.spyOn(p, "parseMachoFunctionStarts").mockImplementation(
      async (...args) => {
        await args[0].readRange(args[0].size + 1, 1);
        return real(...args);
      },
    );
  } else if (kind === "kernel-config") {
    const p = await import("../../src/native/elf/KernelBuildConfig.js"),
      real = p.parseKernelBuildConfigFromHandle;
    vi.spyOn(p, "parseKernelBuildConfigFromHandle").mockImplementation(
      async (...args) => {
        await args[0].readRange(args[0].size + 1, 1);
        return real(...args);
      },
    );
  }
};

const interceptSourceReport = async (
  kind: ReadKind,
  mapping: (r: Report) => Report = (r) => r,
  onYield?: () => void,
) => {
  function* wrap<T extends Report>(
    steps: Generator<void, T>,
  ): Generator<void, T> {
    let next = steps.next();
    while (!next.done) {
      onYield?.();
      yield;
      next = steps.next();
    }
    return mapping(next.value) as T;
  }
  if (kind === "pe-unwind") {
    const p = await import("../../src/native/pe/PeUnwindRangesParser.js"),
      real = p.parsePeUnwindRanges;
    vi.spyOn(p, "parsePeUnwindRanges").mockImplementation(async (...args) => {
      onYield?.();
      return mapping(await real(...args)) as PeUnwindRanges;
    });
  } else if (kind === "pe-overlay") {
    const parser = await import("../../src/native/pe/PeOverlayParser.js"),
      real = parser.parsePeOverlay;
    vi.spyOn(parser, "parsePeOverlay").mockImplementation(async (...args) => {
      onYield?.();
      return mapping(await real(...args)) as PeOverlay;
    });
  } else if (kind === "macho-starts") {
    const parser =
        await import("../../src/native/apple/MachoFunctionStarts.js"),
      real = parser.parseMachoFunctionStarts;
    vi.spyOn(parser, "parseMachoFunctionStarts").mockImplementation(
      async (...args) => {
        onYield?.();
        return mapping(await real(...args)) as MachoFunctionStarts;
      },
    );
  } else if (kind === "kernel-config") {
    const parser = await import("../../src/native/elf/KernelBuildConfig.js"),
      real = parser.parseKernelBuildConfigFromHandle;
    vi.spyOn(parser, "parseKernelBuildConfigFromHandle").mockImplementation(
      async (...args) => {
        onYield?.();
        return mapping(await real(...args)) as KernelBuildConfig;
      },
    );
  } else if (kind === "kernel") {
    const parser = await import("../../src/native/elf/KernelModuleParser.js"),
      real = parser.readKernelModuleSteps;
    vi.spyOn(parser, "readKernelModuleSteps").mockImplementation((...args) =>
      wrap(real(...args)),
    );
  } else {
    const parser = await import("../../src/native/elf/ElfUnwindTables.js"),
      real = parser.readElfUnwindRangesSteps;
    vi.spyOn(parser, "readElfUnwindRangesSteps").mockImplementation((...args) =>
      wrap(real(...args)),
    );
  }
};

/** Shared stable-file ownership assertions for independently shaped ELF/Mach-O decoders. */
const createStableSourceHarness = (kind: ReadKind) => {
  const sourcePredicate =
    kind === "pe-unwind"
      ? "rea.pe-unwind-source-read"
      : kind === "pe-overlay"
        ? "rea.pe-overlay-source-read"
        : kind === "macho-starts"
          ? "rea.macho-function-starts-source-read"
          : kind === "kernel-config"
            ? "rea.kernel-config-source-read"
            : kind === "kernel"
              ? "rea.kernel-module-source-read"
              : "rea.elf-unwind-source-read";
  const intercept = (mapping?: (r: Report) => Report, onYield?: () => void) =>
    interceptSourceReport(kind, mapping, onYield);
  const openMock = vi.mocked(fsOpen);
  let actual: typeof import("node:fs/promises");
  beforeEach(async () => {
    actual =
      await vi.importActual<typeof import("node:fs/promises")>(
        "node:fs/promises",
      );
    openMock.mockImplementation((...args) => actual.open(...args));
  });
  afterEach(() => {
    openMock.mockReset();
    vi.restoreAllMocks();
  });
  const setup = async () => {
    const root = await createTestTempDirectory("rea-elf-unwind-read-");
    const path = join(root, "image.elf");
    const bytes = readContractFixture(kind);
    await writeFile(path, bytes);
    const provider =
      kind === "pe-unwind"
        ? new PeUnwindRangesProvider()
        : kind === "pe-overlay"
          ? new PeOverlayProvider()
          : kind === "macho-starts"
            ? new MachoFunctionStartsProvider()
            : kind === "kernel-config"
              ? new KernelBuildConfigProvider()
              : kind === "kernel"
                ? new KernelModuleProvider()
                : new ElfUnwindRangesProvider();
    onTestFinished(() => provider.close());
    const inspect = (
      extra: { max_decoded_bytes?: number; max_compressed_bytes?: number } = {},
      options?: ExecutionOptions,
    ) => {
      if (provider instanceof PeUnwindRangesProvider)
        return provider.inspect(
          inspectPeUnwindRangesInputSchema.parse({
            path,
            ...(extra.max_decoded_bytes === undefined
              ? {}
              : { max_output_bytes: extra.max_decoded_bytes }),
          }),
          options,
        );
      if (provider instanceof PeOverlayProvider)
        return provider.inspect(
          inspectPeOverlayInputSchema.parse({ path }),
          options,
        );
      if (provider instanceof MachoFunctionStartsProvider)
        return provider.inspect(
          inspectMachoFunctionStartsInputSchema.parse({
            path,
            ...(extra.max_decoded_bytes === undefined
              ? {}
              : { max_output_bytes: extra.max_decoded_bytes }),
          }),
          options,
        );
      if (provider instanceof KernelBuildConfigProvider)
        return provider.inspect(
          inspectKernelBuildConfigInputSchema.parse({ path, ...extra }),
          options,
        );
      if (provider instanceof KernelModuleProvider)
        return provider.inspect(
          inspectKernelModuleInputSchema.parse({ path, ...extra }),
          options,
        );
      return provider.inspect(
        inspectElfUnwindRangesInputSchema.parse({ path, ...extra }),
        options,
      );
    };
    const serviceInspect = () =>
      provider instanceof PeUnwindRangesProvider
        ? new PeUnwindRangesService(provider).inspect({ path })
        : provider instanceof PeOverlayProvider
          ? new PeOverlayService(provider).inspect({ path })
          : provider instanceof MachoFunctionStartsProvider
            ? new MachoFunctionStartsService(provider).inspect({ path })
            : provider instanceof KernelBuildConfigProvider
              ? new KernelBuildConfigService(provider).inspect({ path })
              : provider instanceof KernelModuleProvider
                ? new KernelModuleService(provider).inspect({ path })
                : new ElfUnwindRangesService(provider).inspect({ path });
    return {
      provider,
      inspect,
      serviceInspect,
      path,
      bytes,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    };
  };
  return {
    kind,
    refuseForeignRead: () => installForeignReadGuard(kind),
    setup,
    intercept,
    sourcePredicate,
    openMock,
    get actual() {
      return actual;
    },
  };
};
type StableSourceHarness = ReturnType<typeof createStableSourceHarness>;
const defineReadOwnershipCases = (h: StableSourceHarness): void => {
  const { setup, intercept, sourcePredicate, openMock } = h;
  if (
    h.kind === "macho-starts" ||
    h.kind === "kernel-config" ||
    h.kind === "pe-overlay" ||
    h.kind === "pe-unwind"
  )
    it("refuses a producer's out-of-source read with the invoking operation and source-only evidence", async () => {
      const f = await setup();
      await h.refuseForeignRead();
      const result = await f.inspect();
      if (result.ok) throw Error("Foreign read became inventory");
      expect(result.error).toMatchObject({
        _tag: "AnalysisOutputError",
        operation:
          h.kind === "pe-unwind"
            ? "inspect_pe_unwind_ranges"
            : h.kind === "pe-overlay"
              ? "inspect_pe_overlay"
              : h.kind === "macho-starts"
                ? "inspect_macho_function_starts"
                : "inspect_kernel_build_config",
      });
      expect(
        parseEvidence(result.error.partialObservation).normalized_result,
      ).toMatchObject({ inventory_status: "unavailable" });
    });
  if (h.kind !== "pe-overlay")
    it("retains only completed source-read facts on decoded-budget refusal", async () => {
      const f = await setup();
      const result = await f.inspect({ max_decoded_bytes: 1 });
      if (result.ok) throw Error("Refusal became inventory");
      expect(result.error).toMatchObject({
        _tag: "AnalysisResourceConstraintError",
      });
      const partial = parseEvidence(result.error.partialObservation);
      expect(partial.predicate_type).toBe(sourcePredicate);
      expect(partial.subject?.digest.sha256).toBe(f.sha256);
      expect(partial.normalized_result).toEqual({
        phase: "source-read-complete",
        artifact: { path: f.path, sha256: f.sha256, bytes: f.bytes.length },
        inventory_status: "unavailable",
      });
    });
  it("preserves real read EIO, closes its descriptor and invents no completed source", async () => {
    const f = await setup();
    const failure = Object.assign(new Error("source actual-read EIO"), {
      code: "EIO",
    });
    let handle: FileHandle | undefined,
      observed = 0;
    openMock.mockImplementation(async (...args) => {
      handle = await h.actual.open(...args);
      const read = handle.read.bind(handle);
      vi.spyOn(handle, "read").mockImplementation(async (...a) => {
        if (observed > 0) throw failure;
        const result = await read(...a);
        observed += result.bytesRead;
        return result;
      });
      return handle;
    });
    const result = await f.inspect();
    if (result.ok) throw Error("EIO became inventory");
    expect(observed).toBeGreaterThan(0);
    expect(handle?.fd).toBe(-1);
    expect(result.error).toMatchObject({
      _tag: "AnalysisOutputError",
      cause: failure,
    });
    expect(result.error.partialObservation).toBeUndefined();
  });
  it("keeps native permission attribution before any read", async () => {
    const f = await setup();
    const failure = Object.assign(new Error("permission"), { code: "EACCES" });
    openMock.mockRejectedValue(failure);
    const result = await f.inspect();
    if (result.ok) throw Error("Denied source became inventory");
    expect(result.error).toMatchObject({ _tag: "AnalysisAccessDeniedError" });
    expect(result.error.partialObservation).toBeUndefined();
  });
  it("cancels cooperative parsing with the exact null reason and valid source-only Evidence", async () => {
    const f = await setup(),
      abort = new AbortController();
    await intercept(undefined, () => setImmediate(() => abort.abort(null)));
    const result = await f.inspect({}, { signal: abort.signal });
    if (result.ok) throw Error("Cancelled scan became inventory");
    expect(result.error).toMatchObject({
      _tag: "AnalysisCancelledError",
      cause: null,
    });
    expect(
      parseEvidence(result.error.partialObservation).subject?.digest.sha256,
    ).toBe(f.sha256);
  });
  it("retains failed-close ownership and blocks another read until explicit cleanup", async () => {
    const f = await setup();
    let blocked = true,
      opens = 0;
    const failure = Object.assign(new Error("close EIO"), { code: "EIO" });
    openMock.mockImplementation(async (...args) => {
      opens++;
      const handle = await h.actual.open(...args);
      const close = handle.close.bind(handle);
      vi.spyOn(handle, "close").mockImplementation(async () => {
        if (blocked) throw failure;
        await close();
      });
      return handle;
    });
    try {
      const first = await f.inspect();
      if (first.ok) throw Error("Failed close became inventory");
      expect(first.error.cleanupIncomplete).toBe(true);
      if (h.kind === "kernel-config")
        expect(
          parseEvidence(first.error.partialObservation).normalized_result,
        ).toMatchObject({ profile: "linux-ikconfig-gzip-v1" });
      else if (h.kind === "pe-overlay" || h.kind === "pe-unwind")
        expect(
          parseEvidence(first.error.partialObservation).normalized_result,
        ).toMatchObject({ format: "pe32-plus" });
      else if (h.kind === "macho-starts")
        expect(
          parseEvidence(first.error.partialObservation).normalized_result,
        ).toMatchObject({ format: "mach-o" });
      else expect(first.error.partialObservation).toBeUndefined();
      const prior = opens;
      const second = await f.inspect();
      if (second.ok) throw Error("Retained owner admitted read");
      expect(opens).toBe(prior);
      expect(second.error.cleanupIncomplete).toBe(true);
    } finally {
      blocked = false;
      await f.provider.close();
    }
  });
};
const defineProducerCases = (h: StableSourceHarness): void => {
  const { setup, intercept } = h;
  it.each(["schema", "identity"] as const)(
    "keeps source identity when producer %s is invalid",
    async (mode) => {
      const f = await setup();
      await intercept((report) =>
        mode === "schema"
          ? ({ ...report, artifact: null } as unknown as Report)
          : {
              ...report,
              artifact: { ...report.artifact, sha256: "f".repeat(64) },
            },
      );
      const result = await f.inspect();
      if (result.ok) throw Error("Invalid producer became inventory");
      expect(result.error).toMatchObject({ _tag: "AnalysisOutputError" });
      const partial = parseEvidence(result.error.partialObservation);
      expect(partial.subject?.digest.sha256).toBe(f.sha256);
      expect(partial.normalized_result).toMatchObject({
        phase: "source-read-complete",
        inventory_status: "unavailable",
      });
    },
  );

  it("rejects out-of-source spans at the shared service boundary without publishing inventory Evidence", async () => {
    const f = await setup();
    await intercept((report) =>
      "exception_directory" in report
        ? {
            ...report,
            exception_directory: {
              ...report.exception_directory,
              file_offset: f.bytes.length + 1,
            },
          }
        : "image_end" in report
          ? {
              ...report,
              ranges: report.ranges.map((r) => ({
                ...r,
                offset: f.bytes.length + 1,
              })),
            }
          : "function_starts" in report
            ? {
                ...report,
                function_starts: {
                  ...report.function_starts,
                  location: { offset: f.bytes.length + 1, bytes: 0 },
                },
              }
            : "eh_frame" in report
              ? {
                  ...report,
                  eh_frame: {
                    ...report.eh_frame,
                    location: { offset: f.bytes.length + 1, bytes: 0 },
                  },
                }
              : "config" in report
                ? {
                    ...report,
                    config: {
                      ...report.config,
                      marker: {
                        space: "file",
                        offset: f.bytes.length + 1,
                        bytes: 8,
                      },
                    },
                  }
                : {
                    ...report,
                    section_declarations: [
                      {
                        index: 1,
                        name: ".modinfo",
                        name_location: null,
                        type: 1,
                        flags_hex: "0000000000000002",
                        declared_offset: "0",
                        declared_bytes: "0",
                        location: { offset: f.bytes.length + 1, bytes: 0 },
                        sha256: "f".repeat(64),
                        compressed: false,
                      },
                    ],
                  },
    );
    const result = await f.serviceInspect();
    if (result.ok) throw Error("A foreign range became inventory Evidence");
    expect(result.error).toMatchObject({ _tag: "AnalysisOutputError" });
    if (
      h.kind === "kernel-config" ||
      h.kind === "macho-starts" ||
      h.kind === "pe-overlay" ||
      h.kind === "pe-unwind"
    )
      expect(
        parseEvidence(result.error.partialObservation).normalized_result,
      ).toMatchObject({ inventory_status: "unavailable" });
    else expect(result.error.partialObservation).toBeUndefined();
  });
};
const defineKernelConfigStreamingCases = (h: StableSourceHarness): void => {
  it("bounds actual bzImage stored reads independently of its declared padded payload", async () => {
    const f = await h.setup();
    const { gzipSync } = await import("node:zlib");
    const inner = Buffer.concat([
      Buffer.from("IKCFG_ST"),
      gzipSync(Buffer.from("CONFIG_X=y\n")),
      Buffer.from("IKCFG_ED"),
    ]);
    const member = gzipSync(inner),
      at = 5 * 512 + 19,
      payloadBytes = 2 * 1024 * 1024;
    const source = Buffer.alloc(at + payloadBytes);
    source.write("HdrS", 0x202, "latin1");
    source.writeUInt16LE(0x0208, 0x206);
    source.writeUInt32LE(19, 0x248);
    source.writeUInt32LE(payloadBytes, 0x24c);
    member.copy(source, at);
    await h.actual.writeFile(f.path, source);
    let parsing = false,
      largest = 0;
    h.openMock.mockImplementation(async (...args) => {
      const handle = await h.actual.open(...args),
        read = handle.read.bind(handle);
      vi.spyOn(handle, "read").mockImplementation(async (...argv) => {
        const observed: readonly unknown[] = argv;
        if (parsing && typeof observed[2] === "number")
          largest = Math.max(largest, observed[2]);
        return read(...argv);
      });
      return handle;
    });
    const parser = await import("../../src/native/elf/KernelBuildConfig.js"),
      real = parser.parseKernelBuildConfigFromHandle;
    vi.spyOn(parser, "parseKernelBuildConfigFromHandle").mockImplementation(
      async (...args) => {
        parsing = true;
        return real(...args);
      },
    );
    const result = await f.inspect({ max_compressed_bytes: 4096 });
    if (!result.ok) throw result.error;
    expect(largest).toBe(4096);
    expect(result.value.result).toMatchObject({
      payload: { bytes: payloadBytes, status: "inflated" },
      config: { status: "present", option_count: 1 },
    });
  });
  it("rejects an actual source mutation after the completed hash pass", async () => {
    const f = await h.setup();
    const parser = await import("../../src/native/elf/KernelBuildConfig.js"),
      real = parser.parseKernelBuildConfigFromHandle;
    vi.spyOn(parser, "parseKernelBuildConfigFromHandle").mockImplementation(
      async (...args) => {
        const changed = Buffer.from(f.bytes);
        changed[changed.length - 1] = 1;
        await h.actual.writeFile(f.path, changed);
        return real(...args);
      },
    );
    const result = await f.inspect();
    if (result.ok) throw Error("Changed source became inventory");
    expect(result.error).toMatchObject({
      _tag: "AnalysisArtifactChangedError",
    });
    const partial = parseEvidence(result.error.partialObservation);
    expect(partial.subject?.digest.sha256).toBe(f.sha256);
    expect(partial.normalized_result).toMatchObject({
      inventory_status: "unavailable",
    });
  });
  it("keeps completed hash identity when a later positional read raises native EIO", async () => {
    const f = await h.setup();
    let parsing = false,
      handle: FileHandle | undefined;
    const failure = Object.assign(new Error("post-hash range EIO"), {
      code: "EIO",
    });
    h.openMock.mockImplementation(async (...args) => {
      handle = await h.actual.open(...args);
      const read = handle.read.bind(handle);
      vi.spyOn(handle, "read").mockImplementation(async (...argv) => {
        if (parsing) throw failure;
        return read(...argv);
      });
      return handle;
    });
    const parser = await import("../../src/native/elf/KernelBuildConfig.js"),
      real = parser.parseKernelBuildConfigFromHandle;
    vi.spyOn(parser, "parseKernelBuildConfigFromHandle").mockImplementation(
      async (...args) => {
        parsing = true;
        return real(...args);
      },
    );
    const result = await f.inspect();
    if (result.ok) throw Error("Range EIO became inventory");
    expect(handle?.fd).toBe(-1);
    expect(result.error).toMatchObject({
      _tag: "AnalysisOutputError",
      cause: failure,
    });
    expect(
      parseEvidence(result.error.partialObservation).subject?.digest.sha256,
    ).toBe(f.sha256);
  });
  it("retains source-only facts when invalid producer spans and close failure coincide", async () => {
    const f = await h.setup();
    let blocked = true;
    h.openMock.mockImplementation(async (...args) => {
      const handle = await h.actual.open(...args),
        close = handle.close.bind(handle);
      vi.spyOn(handle, "close").mockImplementation(async () => {
        if (blocked) throw Error("close unconfirmed");
        await close();
      });
      return handle;
    });
    await h.intercept((report) =>
      "config" in report
        ? {
            ...report,
            config: {
              ...report.config,
              marker: { space: "file", offset: f.bytes.length + 1, bytes: 8 },
            },
          }
        : report,
    );
    try {
      const result = await f.inspect();
      if (result.ok) throw Error("Invalid report/close became inventory");
      expect(result.error.cleanupIncomplete).toBe(true);
      const partial = parseEvidence(result.error.partialObservation);
      expect(partial.predicate_type).toBe("rea.kernel-config-source-read");
      expect(partial.normalized_result).toMatchObject({
        inventory_status: "unavailable",
      });
    } finally {
      blocked = false;
      await f.provider.close();
    }
  });
};
export const defineStableSourceReadContract = (kind: ReadKind): void => {
  const harness = createStableSourceHarness(kind);
  defineReadOwnershipCases(harness);
  defineProducerCases(harness);
  if (kind === "kernel-config") defineKernelConfigStreamingCases(harness);
};
