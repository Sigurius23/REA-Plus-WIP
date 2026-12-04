import { describe, expect, it } from "vitest";
import { parseConfig } from "../config/parseConfig.js";
import { createAnalysisProfile } from "../domain/analysisProfile.js";
import type { BinaryTarget } from "../domain/binaryTargetTypes.js";
import { buildDolFixture } from "../domain/gamecubeDol.fixture.js";
import { admitGamecubeDol } from "../domain/gamecubeDolAdmission.js";
import { silentLogger } from "../logger.js";
import type { GhidraInstallationHost } from "./GhidraInstallation.js";
import { GhidraProvider } from "./GhidraProvider.js";
import { ghidraHeadlessArguments } from "./GhidraLauncher.js";

const host: GhidraInstallationHost = {
  platform: "linux",
  architecture: "x64",
  readText: () => "application.version=12.1.4\n",
  executable: () => true,
  probeJava: () => ({
    version: "21.0.11",
    major: 21,
    home: "/jdk",
    bits: 64,
    runtime: "jdk",
  }),
};
const configured = (environment: Record<string, string> = {}) => {
  const parsed = parseConfig({ GHIDRA_INSTALL_DIR: "/ghidra", ...environment });
  if (!parsed.ok) throw parsed.error;
  return parsed.value;
};
const target = (): Extract<BinaryTarget, { format: "gamecube-dol" }> => {
  const admitted = admitGamecubeDol({ bytes: buildDolFixture() });
  if (!admitted.ok) throw Error(admitted.error.reason);
  return {
    path: "/owned/control.dol",
    sha256: "a".repeat(64),
    kind: "executable",
    format: "gamecube-dol",
    architecture: "powerpc",
    availableArchitectures: ["powerpc"],
    gamecubeDol: admitted.value,
  };
};

describe("DOL fixed import commitment", () => {
  it("pins the private import before seeds and rejects incompatible launch selections", () => {
    const options = {
      projectRoot: "/owned/project",
      targetPath: "/owned/control.dol",
      bridgeScriptPath: "/bridge/ReaGhidraBridge.java",
      descriptorPath: "/owned/descriptor.json",
      ghidraLogPath: "/owned/ghidra.log",
      scriptLogPath: "/owned/script.log",
      gamecubeDol: target().gamecubeDol,
      dolPath: "/owned/dol-sections.txt",
      seedPath: "/owned/seeds.tsv",
    };
    const args = ghidraHeadlessArguments(options);
    expect(args).toEqual(
      expect.arrayContaining([
        "BinaryLoader",
        "PowerPC:BE:32:default",
        "default",
      ]),
    );
    expect(args.indexOf("/bridge/ReaGhidraPrepareDol.java")).toBeLessThan(
      args.indexOf("/bridge/ReaGhidraApplySeeds.java"),
    );
    const { dolPath: _dolPath, ...missingPlan } = options;
    expect(() => ghidraHeadlessArguments(missingPlan)).toThrow();
    for (const extra of [
      { platform: "win32" },
      { packedProgramPath: "/owned/program.gzf" },
      { dosMz: true },
      { languageOverride: { languageId: "PowerPC:BE:32:default" } },
    ] as const)
      expect(() => ghidraHeadlessArguments({ ...options, ...extra })).toThrow();
  });

  it.each([
    { REA_GHIDRA_LANGUAGE_ID: "PowerPC:BE:32:default" },
    { REA_GHIDRA_CHECKPOINT_DIR: "/unopened/checkpoints" },
    { REA_GHIDRA_PROJECT_PATH: "/unopened/project.gpr" },
    { REA_GHIDRA_NATIVEAOT_JAR: "/unopened/extension.jar" },
  ])(
    "rejects unqualified configuration before client creation: %j",
    async (environment) => {
      let created = 0;
      const provider = new GhidraProvider(
        configured(environment),
        silentLogger,
        {},
        host,
        () => {
          created++;
          throw Error("Client factory must not run");
        },
      );
      const resolved = await provider.resolveAnalysisProfile(target());
      expect(resolved.ok).toBe(false);
      expect(created).toBe(0);
    },
  );

  it.each([
    { language_selection: "configured-v1" },
    { loader: "ElfLoader" },
    { dol_section_plan: "unverified" },
    { dol_section_permissions: "hardware-proven" },
    { gamecube_dol: null },
  ])(
    "rejects a validly digested but inapplicable profile: %j",
    async (change) => {
      let created = 0;
      const provider = new GhidraProvider(
        configured(),
        silentLogger,
        {},
        host,
        () => {
          created++;
          throw Error("Client factory must not run");
        },
      );
      const value = target();
      const resolved = await provider.resolveAnalysisProfile(value);
      if (!resolved.ok) throw resolved.error;
      const profile = resolved.value.profile;
      if (profile === null) throw Error("Missing DOL profile");
      const tampered = createAnalysisProfile(profile.provider, {
        ...profile.parameters,
        ...change,
      });
      const client = provider.createClient(value, tampered);
      try {
        expect((await client.execute("health", {})).ok).toBe(false);
      } finally {
        const closed = await client.close();
        if (!closed.ok) throw closed.error;
      }
      expect(created).toBe(0);
    },
  );
});
