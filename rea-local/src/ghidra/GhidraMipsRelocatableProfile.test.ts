import { createHash } from "node:crypto";
import { describe, expect, it, onTestFinished, vi } from "vitest";

import { parseConfig } from "../config/parseConfig.js";
import { createAnalysisProfile } from "../domain/analysisProfile.js";
import type {
  BinaryTarget,
  MipsAbiFlags,
  MipsElfMetadata,
} from "../domain/binaryTargetTypes.js";
import { parseMipsGnuAttributes } from "../domain/mipsGnuAttributes.js";
import { ok } from "../domain/result.js";
import { silentLogger } from "../logger.js";
import type { GhidraInstallationHost } from "./GhidraInstallation.js";
import {
  ghidraMipsProfileParameters,
  ghidraMipsRelocatableLanguage,
  ghidraMipsRelocatableLimitations,
  ghidraMipsUnsupportedReason,
  isGhidraMipsRelocatableTarget,
} from "./GhidraMipsProfile.js";
import { GhidraProjectFiles } from "./GhidraProjectSnapshot.js";
import { GhidraProvider } from "./GhidraProvider.js";

type MipsTarget = Extract<BinaryTarget, { architecture: "mips" }>;

// Pure policy and adapter commitment checks. Actual relocation/import behavior
// and private compiler-resource admission belong to the separate real corpus.
const relocatable = (
  change: Partial<MipsElfMetadata> = {},
  abiChange: Partial<MipsAbiFlags> = {},
): MipsTarget => ({
  path: "/relocatable.o",
  sha256: "e".repeat(64),
  kind: "executable",
  format: "elf",
  architecture: "mips",
  availableArchitectures: ["mips"],
  mips: {
    elfClass: 32,
    byteOrder: "little",
    type: 1,
    flags: 0x70001001,
    identification: { osAbi: 0, abiVersion: 0 },
    abiFlags: {
      version: 0,
      isaLevel: 32,
      isaRevision: 2,
      gprSize: 1,
      cpr1Size: 1,
      cpr2Size: 0,
      fpAbi: 1,
      isaExtension: 0,
      ases: 0,
      flags1: 1,
      flags2: 0,
      ...abiChange,
    },
    gnuAttributes: {
      status: "complete",
      representation: { capacityBytes: 4096, retainedChargeBytes: 0 },
      tables: [
        {
          kind: "section",
          fileOffset: 256,
          entryBytes: 40,
          declared: 5,
          examined: 5,
          extendedNumbering: false,
        },
        {
          kind: "program",
          fileOffset: 0,
          entryBytes: 32,
          declared: 0,
          examined: 0,
          extendedNumbering: false,
        },
      ],
      sources: [],
      limitations: [],
    },
    ...change,
  },
});

const withGnuFloat = (target: MipsTarget, fpAbi: 1 | 5): MipsTarget => {
  const inspection = target.mips.gnuAttributes;
  if (inspection === undefined) throw Error("Missing fixture inspection");
  const bytes = Buffer.from("410f000000676e750001070000000401", "hex");
  bytes[bytes.length - 1] = fpAbi;
  const parsed = parseMipsGnuAttributes(bytes, "little", {
    fileOffset: 512,
    representationBudgetBytes: 4096,
  });
  if (!parsed.ok) throw Error(parsed.error);
  return {
    ...target,
    mips: {
      ...target.mips,
      gnuAttributes: {
        ...inspection,
        representation: {
          capacityBytes: 4096,
          retainedChargeBytes: parsed.value.representationBytes,
        },
        sources: [
          {
            ...parsed.value.section,
            origin: { kind: "section", index: 2 },
            fileOffset: 512,
            size: bytes.length,
            sourceBytes: bytes.length,
            sha256: createHash("sha256").update(bytes).digest("hex"),
            sectionFlags: "0",
            capture: { kind: "complete", rawHex: bytes.toString("hex") },
          },
        ],
      },
    },
  };
};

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
const recordingProvider = (environment: Record<string, string> = {}) => {
  const parsed = parseConfig({ GHIDRA_INSTALL_DIR: "/ghidra", ...environment });
  if (!parsed.ok) throw parsed.error;
  const start = vi.fn(async () => {
    throw Error("A source test must not start a provider");
  });
  const factory = vi.fn(() => ({
    start,
    callTool: vi.fn(async () => {
      throw Error("No provider calls are authorized");
    }),
    close: vi.fn(async () => ok(null)),
  }));
  return {
    provider: new GhidraProvider(parsed.value, silentLogger, {}, host, factory),
    factory,
    start,
  };
};

describe("modern MIPS relocatable declaration policy", () => {
  it.each([
    { byteOrder: "little", fpAbi: 1, cpr1Size: 1 },
    { byteOrder: "big", fpAbi: 5, cpr1Size: 1 },
    { byteOrder: "little", fpAbi: 3, cpr1Size: 0 },
    { byteOrder: "big", fpAbi: 3, cpr1Size: 0 },
  ] as const)(
    "pins the $byteOrder FP$fpAbi model without rewriting the relocatable file type",
    ({ byteOrder, fpAbi, cpr1Size }) => {
      const target = relocatable({ byteOrder }, { fpAbi, cpr1Size });
      const soft = fpAbi === 3;
      expect(ghidraMipsUnsupportedReason(target)).toBeNull();
      expect(isGhidraMipsRelocatableTarget(target)).toBe(true);
      expect(ghidraMipsRelocatableLanguage(target)).toEqual({
        languageId: `MIPS:${byteOrder === "little" ? "LE" : "BE"}:32:${soft ? "REA-o32-soft" : "default"}`,
        compilerSpecId: soft ? "rea-o32-soft" : "default",
      });
      expect(ghidraMipsProfileParameters(target)).toMatchObject({
        mips_support_lane: soft
          ? "elf32-rel-o32-arch32r2-soft-private-v1"
          : "elf32-rel-o32-arch32r2-standard-v1",
        mips_abi_basis: "explicit-o32-abi-flags-relocatable-v1",
        mips_relocation_addresses: "provider-assigned-analysis-coordinates-v1",
        mips_elf: {
          type: 1,
          byte_order: byteOrder,
          flags: 0x70001001,
          abi_flags: { fp_abi: fpAbi, cpr1_size: cpr1Size },
        },
        mips_gnu_attributes: target.mips.gnuAttributes,
      });
      expect(target.mips.type).toBe(1);
      const limitations = ghidraMipsRelocatableLimitations(target).join(" ");
      expect(limitations).toMatch(/(?:coordinate|address)/iu);
      expect(limitations).toMatch(/external/iu);
      expect(limitations).toMatch(/relocat/iu);
      expect(limitations).toMatch(
        /(?:unverified|unqualified|uninspected|unknown)/iu,
      );
    },
  );

  it("requires a modern record even when GNU double/FPXX declarations are complete", () => {
    for (const fpAbi of [1, 5] as const) {
      const target = withGnuFloat(relocatable({ abiFlags: null }), fpAbi);
      expect(ghidraMipsUnsupportedReason(target)).not.toBeNull();
      expect(ghidraMipsRelocatableLanguage(target)).toBeUndefined();
    }
    const target = withGnuFloat(relocatable(), 1);
    const mips = { ...target.mips };
    delete mips.abiFlags;
    expect(ghidraMipsUnsupportedReason({ ...target, mips })).not.toBeNull();
    expect(ghidraMipsRelocatableLanguage({ ...target, mips })).toBeUndefined();
  });

  it("refuses header/declaration conflicts without borrowing the executable or inferred-o32 lanes", () => {
    for (const change of [
      { flags: 0x70000001 },
      { flags: 0x50001001 },
      { flags: 0x70001003 },
      { identification: { osAbi: 3, abiVersion: 0 } },
    ]) {
      const target = relocatable(change);
      expect(ghidraMipsUnsupportedReason(target)).not.toBeNull();
      expect(ghidraMipsRelocatableLanguage(target)).toBeUndefined();
    }
    const conflicting = relocatable({}, { fpAbi: 3, cpr1Size: 1 });
    expect(ghidraMipsUnsupportedReason(conflicting)).not.toBeNull();
    expect(ghidraMipsRelocatableLanguage(conflicting)).toBeUndefined();
  });
});

describe("relocatable MIPS inspection authority", () => {
  it("keeps missing identification and GNU inspection unknown rather than assuming zero or absence", () => {
    for (const field of ["identification", "gnuAttributes"] as const) {
      const target = relocatable();
      const mips = { ...target.mips };
      delete mips[field];
      expect(ghidraMipsUnsupportedReason({ ...target, mips })).not.toBeNull();
      expect(
        ghidraMipsRelocatableLanguage({ ...target, mips }),
      ).toBeUndefined();
    }
  });

  it("refuses partial coverage and retained inspection limitations", () => {
    const complete = relocatable().mips.gnuAttributes;
    if (complete === undefined) throw Error("Missing fixture inspection");
    for (const gnuAttributes of [
      {
        ...complete,
        tables: complete.tables.map((table) => ({ ...table, examined: 0 })),
      },
      { ...complete, limitations: ["A source section remains unknown."] },
    ]) {
      const target = relocatable({ gnuAttributes });
      expect(ghidraMipsUnsupportedReason(target)).not.toBeNull();
      expect(ghidraMipsRelocatableLanguage(target)).toBeUndefined();
    }
    expect(
      ghidraMipsRelocatableLanguage(
        relocatable({
          limitations: ["ABI section inspection was incomplete."],
        }),
      ),
    ).toBeUndefined();
  });
});

describe("relocatable MIPS adapter commitments", () => {
  it("commits the stock hard model and constructs only the matching target without starting a session", async () => {
    const recorded = recordingProvider();
    const target = relocatable();
    const resolved = await recorded.provider.resolveAnalysisProfile(target);
    if (!resolved.ok) throw resolved.error;
    expect(resolved.value.profile?.parameters).toMatchObject({
      language_selection: "mips-relocatable-elf-declarations-v1",
      language_id: "MIPS:LE:32:default",
      compiler_spec_id: "default",
      mips_elf: { type: 1 },
      mips_relocation_addresses: "provider-assigned-analysis-coordinates-v1",
    });
    if (resolved.value.profile === null)
      throw Error("Missing relocatable profile");
    const client = recorded.provider.createClient(
      target,
      resolved.value.profile,
    );
    onTestFinished(async () => {
      const closed = await client.close();
      if (!closed.ok) throw closed.error;
    });
    expect(recorded.factory).toHaveBeenCalledOnce();
    expect(recorded.start).not.toHaveBeenCalled();
  });

  it("rejects recomputed coordinate/type commitments and replay onto an otherwise supported executable", async () => {
    const recorded = recordingProvider();
    const target = relocatable();
    const resolved = await recorded.provider.resolveAnalysisProfile(target);
    if (!resolved.ok) throw resolved.error;
    const profile = resolved.value.profile;
    if (profile === null) throw Error("Missing relocatable profile");
    const elf = profile.parameters.mips_elf;
    if (elf === null || typeof elf !== "object" || Array.isArray(elf))
      throw Error("Missing retained ELF metadata");
    for (const change of [
      { mips_relocation_addresses: "linked-runtime-addresses" },
      { mips_abi_basis: "inferred-o32-elf32-exec-assumption-v1" },
      { mips_support_lane: "elf32-exec-o32-arch32r2-standard-v3" },
      { mips_elf: { ...elf, type: 2 } },
    ]) {
      const client = recorded.provider.createClient(
        target,
        createAnalysisProfile(profile.provider, {
          ...profile.parameters,
          ...change,
        }),
      );
      onTestFinished(async () => {
        const closed = await client.close();
        if (!closed.ok) throw closed.error;
      });
      expect((await client.execute("health", {})).ok).toBe(false);
    }
    const executable = relocatable({ type: 2 });
    expect(recorded.provider.inspectTargetSupport(executable).status).toBe(
      "supported",
    );
    const replay = recorded.provider.createClient(executable, profile);
    onTestFinished(async () => {
      const closed = await replay.close();
      if (!closed.ok) throw closed.error;
    });
    expect((await replay.execute("health", {})).ok).toBe(false);
    expect(recorded.factory).not.toHaveBeenCalled();
    expect(recorded.start).not.toHaveBeenCalled();
  });
});

it.each([
  {
    REA_GHIDRA_LANGUAGE_ID: "MIPS:LE:32:default",
    REA_GHIDRA_COMPILER_SPEC_ID: "default",
  },
  { REA_GHIDRA_PROJECT_PATH: "/unopened/project.gpr" },
  { REA_GHIDRA_CHECKPOINT_DIR: "/unopened/checkpoints" },
])(
  "refuses unqualified relocatable import configuration before file authority or client construction: %j",
  async (environment) => {
    const project = vi
      .spyOn(GhidraProjectFiles.prototype, "resolve")
      .mockRejectedValue(
        Error("The selected-project boundary must remain untouched"),
      );
    const bridge = vi
      .spyOn(GhidraProjectFiles.prototype, "bridgeDigest")
      .mockRejectedValue(
        Error("The checkpoint bridge boundary must remain untouched"),
      );
    onTestFinished(() => {
      project.mockRestore();
      bridge.mockRestore();
    });
    const recorded = recordingProvider(environment);
    expect(
      (await recorded.provider.resolveAnalysisProfile(relocatable())).ok,
    ).toBe(false);
    expect(project).not.toHaveBeenCalled();
    expect(bridge).not.toHaveBeenCalled();
    expect(recorded.factory).not.toHaveBeenCalled();
    expect(recorded.start).not.toHaveBeenCalled();
  },
);
