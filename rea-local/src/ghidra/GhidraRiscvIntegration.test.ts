import { describe, expect, it } from "vitest";
import { parseConfig } from "../config/parseConfig.js";
import type { AppConfig } from "../config/types.js";
import {
  createAnalysisProfile,
  type AnalysisProfileCommitment,
} from "../domain/analysisProfile.js";
import type {
  BinaryTarget,
  RiscvElfMetadata,
} from "../domain/binaryTargetTypes.js";
import { ok } from "../domain/result.js";
import { HopperProvider } from "../hopper/HopperProvider.js";
import { hopperLoaderArgsForTarget } from "../hopper/HopperAnalysisProfile.js";
import { IdaProvider } from "../ida/IdaProvider.js";
import { OfficialIdaProvider } from "../ida/OfficialIdaProvider.js";
import { silentLogger } from "../logger.js";
import { Radare2Provider } from "../radare2/Radare2Provider.js";
import type { GhidraClientOptions } from "./GhidraClientTypes.js";
import type { GhidraInstallationHost } from "./GhidraInstallation.js";
import { GhidraProvider } from "./GhidraProvider.js";
import type { GhidraProviderClientFactory } from "./GhidraProviderClient.js";
import { GHIDRA_SESSION_CAPABILITIES } from "./GhidraSessionValues.js";

// Installation and client ports record the adapter contract, not real Ghidra.
const host: GhidraInstallationHost = {
  platform: "linux",
  architecture: "x64",
  readText: () => "application.version=12.1.4\n",
  executable: () => true,
  probeJava: () => ({
    version: "21.0.11",
    major: 21,
    home: "/jdk-21",
    bits: 64,
    runtime: "jdk",
  }),
};
const configured = (environment: Record<string, string> = {}): AppConfig => {
  const parsed = parseConfig({
    GHIDRA_INSTALL_DIR: "/ghidra",
    ...environment,
  });
  if (!parsed.ok) throw parsed.error;
  return parsed.value;
};
const target = (
  change: Partial<RiscvElfMetadata> = {},
): Extract<BinaryTarget, { architecture: "riscv" }> => ({
  path: "/fixture.elf",
  sha256: "a".repeat(64),
  kind: "executable",
  format: "elf",
  architecture: "riscv",
  availableArchitectures: ["riscv"],
  riscv: {
    elfClass: 32,
    byteOrder: "little",
    type: 2,
    flags: 5,
    ...change,
  },
});
const profileFor = async (
  ghidra: GhidraProvider,
  value: BinaryTarget,
): Promise<AnalysisProfileCommitment> => {
  const resolved = await ghidra.resolveAnalysisProfile(value);
  if (!resolved.ok) throw resolved.error;
  if (resolved.value.profile === null)
    throw new Error("Missing RISC-V profile");
  return resolved.value.profile;
};

const recordingClient = () => {
  const options: GhidraClientOptions[] = [];
  const counts = { starts: 0, calls: 0, closes: 0 };
  const factory: GhidraProviderClientFactory = (input) => {
    options.push(input);
    return {
      start: () => {
        counts.starts++;
        return Promise.resolve(
          ok({
            name: "REA+ Ghidra bridge",
            run_id: "11111111-1111-4111-8111-111111111111",
            profile_digest: input.profileDigest,
            provider: { id: "ghidra", version: input.providerVersion },
            read_only: false,
            analysis_complete: true,
            analysis_timed_out: false,
            capabilities: [...GHIDRA_SESSION_CAPABILITIES],
            target: {
              name: "fixture.elf",
              language_id: input.expectedLanguageId ?? "uncommitted-language",
              compiler_spec_id:
                input.expectedCompilerSpecId ?? "uncommitted-compiler",
              image_base: "0x10000",
              default_address_space: "ram",
              sha256: input.targetSha256,
            },
          }),
        );
      },
      callTool: (operation) => {
        counts.calls++;
        if (operation !== "list_procedures")
          throw new Error(`Unmodeled RISC-V fixture operation: ${operation}`);
        return Promise.resolve(ok([]));
      },
      close: () => {
        counts.closes++;
        return Promise.resolve(ok(null));
      },
    };
  };
  return { options, counts, factory };
};

describe("RISC-V target admission and profile identity", () => {
  it.each([32, 64] as const)(
    "binds the ELF%d declaration and effective language to every observation",
    async (elfClass) => {
      const recorded = recordingClient();
      const ghidra = new GhidraProvider(
        configured(),
        silentLogger,
        {},
        host,
        recorded.factory,
      );
      const value = target({ elfClass });
      expect(ghidra.inspectTargetSupport(value).status).toBe("supported");
      const profile = await profileFor(ghidra, value);
      expect(profile.parameters).toMatchObject({
        architecture: "riscv",
        language_selection: "riscv-elf-header-v1",
        language_id: `RISCV:LE:${elfClass}:default`,
        compiler_spec_id: "gcc",
        riscv_support_lane: `elf${elfClass}-exec-le-double-float-generic-v1`,
        riscv_elf: {
          elf_class: elfClass,
          byte_order: "little",
          type: 2,
          flags: 5,
          float_abi_double: true,
          rvc_declared: true,
          rve_declared: false,
          tso_declared: false,
        },
        riscv_isa_attributes: "not-inspected",
        riscv_linkage: "not-inspected",
      });
      const client = ghidra.createClient(value, profile);
      try {
        for (const operation of ["health", "list_procedures"] as const) {
          const observed = await client.execute(operation, {});
          if (!observed.ok) throw observed.error;
          expect(observed.value.analysisProfile).toEqual(profile);
          expect(observed.value.limitations).toEqual(
            expect.arrayContaining([
              expect.stringContaining(".riscv.attributes"),
              expect.stringContaining("p-code"),
              expect.stringContaining(
                "ET_EXEC does not establish static linkage",
              ),
            ]),
          );
        }
        expect(recorded.options).toEqual([
          expect.objectContaining({
            targetPath: value.path,
            targetSha256: value.sha256,
            profileDigest: profile.digest,
            expectedLanguageId: `RISCV:LE:${elfClass}:default`,
            expectedCompilerSpecId: "gcc",
          }),
        ]);
      } finally {
        const closed = await client.close();
        if (!closed.ok) throw closed.error;
      }
      expect(recorded.counts).toEqual({ starts: 2, calls: 1, closes: 1 });
    },
  );

  it("keeps CPU class and the RVC declaration in profile identity", async () => {
    const ghidra = new GhidraProvider(configured(), silentLogger, {}, host);
    const profiles = await Promise.all(
      [target(), target({ flags: 4 }), target({ elfClass: 64 })].map((value) =>
        profileFor(ghidra, value),
      ),
    );
    expect(new Set(profiles.map((profile) => profile.digest)).size).toBe(3);
    expect(profiles[1]?.parameters.riscv_elf).toMatchObject({
      flags: 4,
      rvc_declared: false,
    });
  });

  it.each([
    [{ byteOrder: "big" }, "little-endian"],
    [{ type: 3 }, "ET_EXEC"],
    [{ flags: 1 }, "EF_RISCV_FLOAT_ABI_DOUBLE"],
    [{ flags: 0xd }, "EF_RISCV_RVE"],
  ] satisfies [Partial<RiscvElfMetadata>, string][])(
    "preserves the processor-specific refusal through provider admission %j",
    async (change, reason) => {
      const ghidra = new GhidraProvider(configured(), silentLogger, {}, host);
      const value = target(change);
      expect(ghidra.inspectTargetSupport(value)).toMatchObject({
        status: "unsupported",
        reason: expect.stringContaining(reason),
      });
      const resolved = await ghidra.resolveAnalysisProfile(value);
      expect(resolved.ok).toBe(false);
      if (!resolved.ok) expect(resolved.error.message).toContain(reason);
    },
  );
});

describe("RISC-V unqualified configuration and provider routes", () => {
  it.each([
    { REA_GHIDRA_LANGUAGE_ID: "RISCV:LE:32:default" },
    {
      REA_GHIDRA_LANGUAGE_ID: "RISCV:LE:32:default",
      REA_GHIDRA_COMPILER_SPEC_ID: "gcc",
    },
    { REA_GHIDRA_LANGUAGE_ID: "RISCV:LE:32:AndeStar_v5" },
    { REA_GHIDRA_LANGUAGE_ID: "RISCV:LE:64:default" },
  ])(
    "refuses every caller language override without replacing it: %j",
    async (environment) => {
      const config = configured(environment);
      const requested = structuredClone(config.ghidraLanguageOverride);
      const ghidra = new GhidraProvider(config, silentLogger, {}, host);
      const resolved = await ghidra.resolveAnalysisProfile(target());
      expect(resolved.ok).toBe(false);
      if (!resolved.ok) expect(resolved.error.message).toContain("override");
      expect(config.ghidraLanguageOverride).toEqual(requested);
    },
  );

  it.each([
    { REA_GHIDRA_PROJECT_PATH: "/unopened/project.gpr" },
    { REA_GHIDRA_CHECKPOINT_DIR: "/unopened/checkpoints" },
    { REA_GHIDRA_NATIVEAOT_JAR: "/unopened/nativeaot.jar" },
  ])(
    "refuses unqualified project, checkpoint and extension modes before reading them: %j",
    async (environment) => {
      const value = target();
      const profile = await profileFor(
        new GhidraProvider(configured(), silentLogger, {}, host),
        value,
      );
      const recorded = recordingClient();
      const ghidra = new GhidraProvider(
        configured(environment),
        silentLogger,
        {},
        host,
        recorded.factory,
      );
      const resolved = await ghidra.resolveAnalysisProfile(value);
      expect(resolved.ok).toBe(false);
      if (!resolved.ok) {
        expect(resolved.error._tag).toBe("ConfigurationError");
        expect(resolved.error.message).toContain("RISC-V");
      }
      const client = ghidra.createClient(value, profile);
      const failed = await client.execute("health", {});
      expect(failed.ok).toBe(false);
      expect(recorded.options).toEqual([]);
      const closed = await client.close();
      if (!closed.ok) throw closed.error;
    },
  );

  it("keeps recognized RISC-V outside other adapters and Windows P0", () => {
    const config = configured();
    const adapters = [
      new HopperProvider(config, silentLogger, {}, "linux"),
      new IdaProvider(config, {}),
      new OfficialIdaProvider(config, {}),
      new Radare2Provider(config, {}),
      new GhidraProvider(
        config,
        silentLogger,
        {},
        { ...host, platform: "win32" },
      ),
    ];
    for (const elfClass of [32, 64] as const) {
      const value = target({ elfClass });
      for (const adapter of adapters)
        expect(adapter.inspectTargetSupport(value).status).toBe("unsupported");
      expect(hopperLoaderArgsForTarget(value).ok).toBe(false);
    }
  });
});

describe("RISC-V committed profile integrity", () => {
  it.each([
    { language_selection: "configured-v1" },
    { language_id: "RISCV:LE:32:AndeStar_v5" },
    { compiler_spec_id: "default" },
    { riscv_support_lane: "elf64-exec-le-double-float-generic-v1" },
    { riscv_isa_attributes: "complete" },
    {
      riscv_elf: {
        elf_class: 32,
        byte_order: "little",
        type: 2,
        flags: 4,
        float_abi_double: true,
        rvc_declared: false,
        rve_declared: false,
        tso_declared: false,
      },
    },
  ])(
    "rejects a validly digested profile with incompatible RISC-V commitments: %j",
    async (change) => {
      const recorded = recordingClient();
      const ghidra = new GhidraProvider(
        configured(),
        silentLogger,
        {},
        host,
        recorded.factory,
      );
      const value = target();
      const profile = await profileFor(ghidra, value);
      const tampered = createAnalysisProfile(profile.provider, {
        ...profile.parameters,
        ...change,
      });
      const client = ghidra.createClient(value, tampered);
      const failed = await client.execute("health", {});
      expect(failed.ok).toBe(false);
      expect(recorded.options).toEqual([]);
      expect(recorded.counts).toEqual({ starts: 0, calls: 0, closes: 0 });
      const closed = await client.close();
      if (!closed.ok) throw closed.error;
    },
  );

  it("rejects a caller override introduced after profile resolution before constructing the client", async () => {
    const value = target();
    const profile = await profileFor(
      new GhidraProvider(configured(), silentLogger, {}, host),
      value,
    );
    const recorded = recordingClient();
    const ghidra = new GhidraProvider(
      configured({ REA_GHIDRA_LANGUAGE_ID: "RISCV:LE:32:default" }),
      silentLogger,
      {},
      host,
      recorded.factory,
    );
    const client = ghidra.createClient(value, profile);
    const failed = await client.execute("health", {});
    expect(failed.ok).toBe(false);
    expect(recorded.options).toEqual([]);
    const closed = await client.close();
    if (!closed.ok) throw closed.error;
  });
});
