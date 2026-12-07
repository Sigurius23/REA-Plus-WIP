import { expect, it } from "vitest";
import { parseConfig } from "../config/parseConfig.js";
import { createAnalysisProfile } from "../domain/analysisProfile.js";
import type { BinaryTarget } from "../domain/binaryTargetTypes.js";
import { silentLogger } from "../logger.js";
import {
  ghidraMipsOlderLanguage,
  ghidraMipsUnsupportedReason,
} from "./GhidraMipsProfile.js";
import { GhidraProvider } from "./GhidraProvider.js";

type Target = Extract<BinaryTarget, { architecture: "mips" }>;
const target = (): Target => ({
  kind: "executable",
  format: "elf",
  architecture: "mips",
  availableArchitectures: ["mips"],
  path: "/older.elf",
  sha256: "c".repeat(64),
  mips: {
    elfClass: 32,
    byteOrder: "little",
    type: 2,
    flags: 0x50001001,
    identification: { osAbi: 0, abiVersion: 0 },
    abiFlags: {
      version: 0,
      isaLevel: 32,
      isaRevision: 1,
      gprSize: 1,
      cpr1Size: 1,
      cpr2Size: 0,
      fpAbi: 1,
      isaExtension: 0,
      ases: 0,
      flags1: 1,
      flags2: 0,
    },
    gnuAttributes: {
      status: "complete",
      representation: { capacityBytes: 4096, retainedChargeBytes: 0 },
      tables: [
        {
          kind: "section",
          fileOffset: 256,
          entryBytes: 40,
          declared: 3,
          examined: 3,
          extendedNumbering: false,
        },
      ],
      sources: [],
      limitations: [],
    },
  },
});

// Header-only/retained-profile states cannot all be produced by an ELF file.
// Real public imports and source-byte semantics are checked in the field lane.
it("keeps missing identity and inspection coverage unknown", () => {
  for (const field of [
    "identification",
    "gnuAttributes",
    "abiFlags",
  ] as const) {
    const current = target();
    const mips = { ...current.mips };
    delete mips[field];
    expect(ghidraMipsUnsupportedReason({ ...current, mips })).not.toBeNull();
    expect(ghidraMipsOlderLanguage({ ...current, mips })).toBeUndefined();
  }
  const current = target();
  const gnu = current.mips.gnuAttributes;
  if (gnu === undefined) throw Error("Missing fixture inspection");
  for (const gnuAttributes of [
    { ...gnu, tables: gnu.tables.map((table) => ({ ...table, examined: 0 })) },
    { ...gnu, limitations: ["An unavailable declaration remains unknown."] },
  ])
    expect(
      ghidraMipsOlderLanguage({
        ...current,
        mips: { ...current.mips, gnuAttributes },
      }),
    ).toBeUndefined();
});

const provider = (environment: Record<string, string> = {}) => {
  const config = parseConfig({ GHIDRA_INSTALL_DIR: "/ghidra", ...environment });
  if (!config.ok) throw config.error;
  return new GhidraProvider(
    config.value,
    silentLogger,
    {},
    {
      platform: "linux",
      architecture: "x64",
      executable: () => true,
      readText: () => "application.version=12.1.4\n",
      probeJava: () => ({
        version: "21.0.11",
        major: 21,
        home: "/jdk",
        bits: 64,
        runtime: "jdk",
      }),
    },
    () => {
      throw Error("No native client construction is authorized");
    },
  );
};

it("rejects retained-profile replay onto a supported unpinned modern target and altered ABI commitments", async () => {
  const p = provider();
  const current = target();
  const resolved = await p.resolveAnalysisProfile(current);
  if (!resolved.ok) throw resolved.error;
  const profile = resolved.value.profile;
  if (profile === null) throw Error("Missing profile");
  const modern: Target = {
    ...current,
    mips: {
      ...current.mips,
      flags: 0x70001001,
      abiFlags: { ...current.mips.abiFlags!, isaRevision: 2 },
    },
  };
  expect(p.inspectTargetSupport(modern).status).toBe("supported");
  for (const [receiver, retained] of [
    [modern, profile],
    [
      current,
      createAnalysisProfile(profile.provider, {
        ...profile.parameters,
        mips_abi_basis: "inferred-o32-elf32-exec-assumption-v1",
      }),
    ],
  ] as const) {
    const client = p.createClient(receiver, retained);
    try {
      expect((await client.execute("health", {})).ok).toBe(false);
    } finally {
      const closed = await client.close();
      if (!closed.ok) throw closed.error;
    }
  }
});

it.each([
  { REA_GHIDRA_PROJECT_PATH: "/unopened/project.gpr" },
  { REA_GHIDRA_CHECKPOINT_DIR: "/unopened/checkpoints" },
  {
    REA_GHIDRA_LANGUAGE_ID: "MIPS:LE:32:default",
    REA_GHIDRA_COMPILER_SPEC_ID: "default",
  },
])(
  "refuses unqualified import configuration before native construction: %j",
  async (environment) => {
    expect(
      (await provider(environment).resolveAnalysisProfile(target())).ok,
    ).toBe(false);
  },
);
