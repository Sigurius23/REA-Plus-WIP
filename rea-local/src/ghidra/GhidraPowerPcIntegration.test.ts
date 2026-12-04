import { describe, expect, it } from "vitest";
import { parseConfig } from "../config/parseConfig.js";
import type { AppConfig } from "../config/types.js";
import {
  createAnalysisProfile,
  type AnalysisProfileCommitment,
} from "../domain/analysisProfile.js";
import type {
  BinaryTarget,
  PowerPcElfMetadata,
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

// Ports capture adapter selection and retention, not actual Ghidra behavior.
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
  change: Partial<PowerPcElfMetadata> = {},
): Extract<BinaryTarget, { architecture: "powerpc" }> => ({
  path: "/fixture.elf",
  sha256: "a".repeat(64),
  kind: "executable",
  format: "elf",
  architecture: "powerpc",
  availableArchitectures: ["powerpc"],
  powerpc: {
    elfClass: 32,
    byteOrder: "big",
    type: 2,
    flags: 0,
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
    throw new Error("Missing PowerPC profile");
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
          throw new Error(`Unmodeled PowerPC fixture operation: ${operation}`);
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

describe("PowerPC header pin and observation identity", () => {
  it("retains the declared target and effective convention through health and inventory", async () => {
    const recorded = recordingClient();
    const ghidra = new GhidraProvider(
      configured(),
      silentLogger,
      {},
      host,
      recorded.factory,
    );
    const value = target();
    expect(ghidra.inspectTargetSupport(value).status).toBe("supported");
    const profile = await profileFor(ghidra, value);
    expect(profile.parameters).toMatchObject({
      architecture: "powerpc",
      language_selection: "powerpc-elf-header-v1",
      language_id: "PowerPC:BE:32:default",
      compiler_spec_id: "default",
      powerpc_support_lane: "elf32-be-exec-generic-v1",
      powerpc_elf: { elf_class: 32, byte_order: "big", type: 2, flags: 0 },
      powerpc_isa_attributes: "not-inspected",
      powerpc_abi: "analysis-convention-not-producer-identity",
      powerpc_linkage: "not-inspected",
    });
    const client = ghidra.createClient(value, profile);
    try {
      for (const operation of ["health", "list_procedures"] as const) {
        const observed = await client.execute(operation, {});
        if (!observed.ok) throw observed.error;
        expect(observed.value.analysisProfile).toEqual(profile);
        expect(observed.value.limitations).toEqual(
          expect.arrayContaining([
            expect.stringContaining(".gnu.attributes"),
            expect.stringContaining("analysis convention"),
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
          expectedLanguageId: "PowerPC:BE:32:default",
          expectedCompilerSpecId: "default",
        }),
      ]);
    } finally {
      const closed = await client.close();
      if (!closed.ok) throw closed.error;
    }
    expect(recorded.counts).toEqual({ starts: 2, calls: 1, closes: 1 });
  });

  it.each([
    [{ byteOrder: "little" }, "big-endian"],
    [{ elfClass: 64 }, "ELF32"],
    [{ type: 3 }, "ET_EXEC"],
    [{ flags: 0x80000000 }, "EF_PPC_EMB"],
  ] satisfies [Partial<PowerPcElfMetadata>, string][])(
    "routes recognized but unqualified declarations through provider refusal: %j",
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

describe("PowerPC unqualified configuration and provider routes", () => {
  it.each([
    { REA_GHIDRA_LANGUAGE_ID: "PowerPC:BE:32:default" },
    {
      REA_GHIDRA_LANGUAGE_ID: "PowerPC:BE:32:default",
      REA_GHIDRA_COMPILER_SPEC_ID: "default",
    },
    { REA_GHIDRA_LANGUAGE_ID: "PowerPC:BE:32:e500" },
    { REA_GHIDRA_LANGUAGE_ID: "PowerPC:LE:32:default" },
  ])(
    "refuses caller overrides while preserving the original configuration: %j",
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
    "refuses unqualified modes both at resolution and after configuration drift: %j",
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
        expect(resolved.error.message).toContain("PowerPC");
      }
      const client = ghidra.createClient(value, profile);
      const failed = await client.execute("health", {});
      expect(failed.ok).toBe(false);
      expect(recorded.options).toEqual([]);
      const closed = await client.close();
      if (!closed.ok) throw closed.error;
    },
  );

  it("does not silently widen other adapters or Windows P0", () => {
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
    const value = target();
    for (const adapter of adapters)
      expect(adapter.inspectTargetSupport(value).status).toBe("unsupported");
    expect(hopperLoaderArgsForTarget(value).ok).toBe(false);
  });
});

describe("PowerPC committed profile integrity", () => {
  it("keeps recognized but unqualified targets out of the generic client path", async () => {
    const recorded = recordingClient();
    const ghidra = new GhidraProvider(
      configured(),
      silentLogger,
      {},
      host,
      recorded.factory,
    );
    const profile = await profileFor(ghidra, target());
    const client = ghidra.createClient(target({ flags: 0x80000000 }), profile);
    const failed = await client.execute("health", {});
    expect(failed.ok).toBe(false);
    expect(recorded.options).toEqual([]);
    const closed = await client.close();
    if (!closed.ok) throw closed.error;
  });

  it.each([
    { language_selection: "configured-v1" },
    { language_id: "PowerPC:BE:32:e500" },
    { compiler_spec_id: "macosx" },
    { powerpc_support_lane: "elf32-le-exec-generic-v1" },
    { powerpc_isa_attributes: "complete" },
    { powerpc_abi: "original-compiler-established" },
    { powerpc_linkage: "static" },
    {
      powerpc_elf: {
        elf_class: 32,
        byte_order: "big",
        type: 2,
        flags: 0x10000,
      },
    },
  ])(
    "refuses validly digested but inapplicable processor commitments before client creation: %j",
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

  it("refuses an override introduced after profile resolution without normalizing it", async () => {
    const value = target();
    const profile = await profileFor(
      new GhidraProvider(configured(), silentLogger, {}, host),
      value,
    );
    const recorded = recordingClient();
    const config = configured({
      REA_GHIDRA_LANGUAGE_ID: "PowerPC:BE:32:default",
    });
    const ghidra = new GhidraProvider(
      config,
      silentLogger,
      {},
      host,
      recorded.factory,
    );
    const client = ghidra.createClient(value, profile);
    const failed = await client.execute("health", {});
    expect(failed.ok).toBe(false);
    expect(recorded.options).toEqual([]);
    expect(config.ghidraLanguageOverride).toEqual({
      languageId: "PowerPC:BE:32:default",
    });
    const closed = await client.close();
    if (!closed.ok) throw closed.error;
  });
});
