import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import { parseConfig } from "../config/parseConfig.js";
import { createAnalysisProfile } from "../domain/analysisProfile.js";
import type {
  BinaryTarget,
  MipsElfMetadata,
} from "../domain/binaryTargetTypes.js";
import {
  parseMipsGnuAttributes,
  type MipsGnuAttributesInspection,
} from "../domain/mipsGnuAttributes.js";
import { silentLogger } from "../logger.js";
import type { GhidraInstallationHost } from "./GhidraInstallation.js";
import {
  ghidraMipsLegacyLanguage,
  ghidraMipsLegacyLimitations,
  ghidraMipsProfileParameters,
  ghidraMipsUnsupportedReason,
  isGhidraMipsLegacyTarget,
} from "./GhidraMipsProfile.js";
import { GhidraProvider } from "./GhidraProvider.js";

type MipsTarget = Extract<BinaryTarget, { architecture: "mips" }>;

// Policy and commitment coverage only. Real import/decompilation is established
// separately by the independent corpus and public CLI/MCP workflows.
const inspected = (
  byteOrder: "little" | "big",
  fpAbi: number | null,
): MipsGnuAttributesInspection => {
  const tables: MipsGnuAttributesInspection["tables"] = [
    {
      kind: "section",
      fileOffset: 256,
      entryBytes: 40,
      declared: 3,
      examined: 3,
      extendedNumbering: false,
    },
    {
      kind: "program",
      fileOffset: 52,
      entryBytes: 32,
      declared: 2,
      examined: 2,
      extendedNumbering: false,
    },
  ];
  if (fpAbi === null)
    return {
      status: "complete",
      representation: { capacityBytes: 4096, retainedChargeBytes: 0 },
      tables,
      sources: [],
      limitations: [],
    };
  const bytes = Buffer.from(
    byteOrder === "little"
      ? "410f000000676e750001070000000401"
      : "410000000f676e750001000000070401",
    "hex",
  );
  bytes[bytes.length - 1] = fpAbi;
  const parsed = parseMipsGnuAttributes(bytes, byteOrder, {
    fileOffset: 512,
    representationBudgetBytes: 4096,
  });
  if (!parsed.ok) throw Error(parsed.error);
  return {
    status: "complete",
    representation: {
      capacityBytes: 4096,
      retainedChargeBytes: parsed.value.representationBytes,
    },
    tables,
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
    limitations: [],
  };
};

const legacyTarget = (
  change: Partial<MipsElfMetadata> = {},
  fpAbi: number | null = null,
): MipsTarget => ({
  path: "/legacy.elf",
  sha256: "b".repeat(64),
  kind: "executable",
  format: "elf",
  architecture: "mips",
  availableArchitectures: ["mips"],
  mips: {
    elfClass: 32,
    byteOrder: "little",
    type: 2,
    flags: 0,
    identification: { osAbi: 0, abiVersion: 0 },
    abiFlags: null,
    gnuAttributes: inspected(change.byteOrder ?? "little", fpAbi),
    ...change,
  },
});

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
const configuration = (environment: Record<string, string> = {}) => {
  const parsed = parseConfig({ GHIDRA_INSTALL_DIR: "/ghidra", ...environment });
  if (!parsed.ok) throw parsed.error;
  return parsed.value;
};

describe("legacy MIPS ELF assumptions", () => {
  it.each([
    { byteOrder: "little", flags: 0, fpAbi: null },
    { byteOrder: "big", flags: 0x50000001, fpAbi: 1 },
  ] as const)(
    "keeps the original $byteOrder header and inspected absence while selecting an assumed convention",
    async ({ byteOrder, flags, fpAbi }) => {
      const target = legacyTarget({ byteOrder, flags }, fpAbi);
      expect(ghidraMipsUnsupportedReason(target)).toBeNull();
      expect(isGhidraMipsLegacyTarget(target)).toBe(true);
      expect(ghidraMipsLegacyLanguage(target)).toEqual({
        languageId: `MIPS:${byteOrder === "little" ? "LE" : "BE"}:32:default`,
        compilerSpecId: "default",
      });
      const parameters = ghidraMipsProfileParameters(target);
      expect(parameters).toMatchObject({
        mips_support_lane: "elf32-exec-legacy-assumed-o32-v1",
        mips_abi_basis: "inferred-o32-elf32-exec-assumption-v1",
      });
      expect(parameters.mips_elf).toEqual({
        elf_class: 32,
        byte_order: byteOrder,
        type: 2,
        flags,
        identification: { os_abi: 0, abi_version: 0 },
        abi_flags: null,
      });
      expect(parameters.mips_gnu_attributes).toEqual(target.mips.gnuAttributes);
      expect(ghidraMipsLegacyLimitations(target).join(" ")).toMatch(/assum/iu);
      expect(ghidraMipsLegacyLimitations(target).join(" ")).toContain("o32");
      const provider = new GhidraProvider(
        configuration(),
        silentLogger,
        {},
        host,
      );
      const resolved = await provider.resolveAnalysisProfile(target);
      if (!resolved.ok) throw resolved.error;
      expect(resolved.value.profile?.parameters).toMatchObject({
        ...parameters,
        language_selection: "mips-legacy-elf-assumption-v1",
      });
      expect(target.mips.abiFlags).toBeNull();
      expect(target.mips.flags).toBe(flags);
    },
  );

  it.each([0, 5])(
    "retains GNU FP%s without interpreting it as an explicit o32 or a register-width measurement",
    (fpAbi) => {
      const target = legacyTarget({ flags: 0x70000000 }, fpAbi);
      expect(ghidraMipsUnsupportedReason(target)).toBeNull();
      expect(ghidraMipsProfileParameters(target).mips_abi_basis).toBe(
        "inferred-o32-elf32-exec-assumption-v1",
      );
      expect(ghidraMipsProfileParameters(target).mips_gnu_attributes).toEqual(
        target.mips.gnuAttributes,
      );
      if (fpAbi === 5)
        expect(ghidraMipsLegacyLimitations(target).join(" ")).toContain("FPXX");
    },
  );

  it.each([2, 3, 6, 9])(
    "refuses incompatible or unknown GNU FP%s instead of weakening the assumption",
    (fpAbi) => {
      const target = legacyTarget({}, fpAbi);
      expect(ghidraMipsUnsupportedReason(target)).not.toBeNull();
      expect(ghidraMipsLegacyLanguage(target)).toBeUndefined();
    },
  );
});

describe("legacy MIPS admission boundaries", () => {
  it("refuses an FPXX declaration below its minimum ISA without changing that declaration", () => {
    const target = legacyTarget({ flags: 1 }, 5);
    expect(ghidraMipsUnsupportedReason(target)).not.toBeNull();
    expect(ghidraMipsLegacyLanguage(target)).toBeUndefined();
    expect(ghidraMipsProfileParameters(target).mips_gnu_attributes).toEqual(
      target.mips.gnuAttributes,
    );
    expect(target.mips.flags).toBe(1);
  });

  it("requires inspected absence rather than unknown ABI/GNU metadata", () => {
    for (const field of [
      "abiFlags",
      "gnuAttributes",
      "identification",
    ] as const) {
      const target = legacyTarget();
      const mips = { ...target.mips };
      delete mips[field];
      expect(ghidraMipsUnsupportedReason({ ...target, mips })).not.toBeNull();
      expect(ghidraMipsLegacyLanguage({ ...target, mips })).toBeUndefined();
    }
  });

  it("preserves and refuses nonzero OS ABI or ABI-version declarations", () => {
    for (const identification of [
      { osAbi: 3, abiVersion: 0 },
      { osAbi: 0, abiVersion: 1 },
    ]) {
      const target = legacyTarget({ identification });
      expect(ghidraMipsUnsupportedReason(target)).not.toBeNull();
      expect(ghidraMipsLegacyLanguage(target)).toBeUndefined();
      expect(target.mips.identification).toEqual(identification);
    }
  });

  it("refuses apparently complete absence when table coverage or its limitations leave sources unknown", () => {
    const complete = inspected("little", null);
    for (const gnuAttributes of [
      {
        ...complete,
        tables: complete.tables.map((table) => ({
          ...table,
          examined: table.examined - 1,
        })),
      },
      {
        ...complete,
        limitations: ["An attribute-bearing section could not be inspected."],
      },
    ]) {
      const target = legacyTarget({ gnuAttributes });
      expect(ghidraMipsUnsupportedReason(target)).not.toBeNull();
      expect(ghidraMipsLegacyLanguage(target)).toBeUndefined();
    }
  });

  it("does not borrow the assumption for an old ISA with explicit o32, an unsupported ISA, or a dynamic/PIC image", () => {
    for (const change of [
      { flags: 0x1000 },
      { flags: 0x10000000 },
      { flags: 3 },
      { type: 3 },
    ]) {
      const target = legacyTarget(change);
      expect(ghidraMipsUnsupportedReason(target)).not.toBeNull();
      expect(ghidraMipsLegacyLanguage(target)).toBeUndefined();
    }
  });

  it("does not discard a modern ABI record to rescue an unspecified header ABI", () => {
    const target = legacyTarget({
      flags: 0x70000001,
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
      },
    });
    expect(ghidraMipsUnsupportedReason(target)).not.toBeNull();
    expect(ghidraMipsLegacyLanguage(target)).toBeUndefined();
    expect(target.mips.abiFlags?.fpAbi).toBe(1);
  });
});

describe("legacy MIPS profile commitment guards", () => {
  it("rejects recomputed digests that relabel the assumption or manufacture ABI metadata before constructing a client", async () => {
    let constructed = 0;
    const provider = new GhidraProvider(
      configuration(),
      silentLogger,
      {},
      host,
      () => {
        constructed++;
        throw Error("Client construction was not authorized by the commitment");
      },
    );
    const target = legacyTarget();
    const resolved = await provider.resolveAnalysisProfile(target);
    if (!resolved.ok) throw resolved.error;
    const profile = resolved.value.profile;
    if (profile === null) throw Error("Missing legacy assumption profile");
    const elf = profile.parameters.mips_elf;
    if (elf === null || typeof elf !== "object" || Array.isArray(elf))
      throw Error("Missing retained MIPS ELF metadata");
    for (const change of [
      { mips_abi_basis: "explicit-o32-gnu-file-fp-v1" },
      { mips_support_lane: "elf32-exec-o32-arch32r2-standard-v3" },
      { language_selection: "mips-gnu-elf-declarations-v1" },
      {
        mips_elf: {
          ...elf,
          flags: 0x1000,
        },
      },
      {
        mips_elf: {
          ...elf,
          abi_flags: { fp_abi: 1 },
        },
      },
      { mips_elf: { ...elf, identification: { os_abi: 3, abi_version: 0 } } },
    ]) {
      const client = provider.createClient(
        target,
        createAnalysisProfile(profile.provider, {
          ...profile.parameters,
          ...change,
        }),
      );
      expect((await client.execute("health", {})).ok).toBe(false);
      const closed = await client.close();
      if (!closed.ok) throw closed.error;
    }
    expect(constructed).toBe(0);
  });

  it("blocks caller overrides even when they match the assumed stock model", async () => {
    const provider = new GhidraProvider(
      configuration({
        REA_GHIDRA_LANGUAGE_ID: "MIPS:LE:32:default",
        REA_GHIDRA_COMPILER_SPEC_ID: "default",
      }),
      silentLogger,
      {},
      host,
    );
    const result = await provider.resolveAnalysisProfile(legacyTarget());
    expect(result.ok).toBe(false);
  });
});

it("rejects replaying a legacy assumption profile on supported targets outside its lane", async () => {
  let constructed = 0;
  const provider = new GhidraProvider(
    configuration(),
    silentLogger,
    {},
    host,
    () => {
      constructed++;
      throw Error("Replayed legacy commitment reached client construction");
    },
  );
  const source = legacyTarget();
  const resolved = await provider.resolveAnalysisProfile(source);
  if (!resolved.ok) throw resolved.error;
  if (resolved.value.profile === null)
    throw Error("Missing legacy assumption profile");
  const modernHard = legacyTarget({
    flags: 0x70001001,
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
    },
  });
  const ordinary: BinaryTarget = {
    path: "/ordinary.elf",
    sha256: "c".repeat(64),
    kind: "executable",
    format: "elf",
    architecture: "x86_64",
    availableArchitectures: ["x86_64"],
  };
  // Both receiving targets are otherwise supported. A rejected replay must not
  // be explained away by an unrelated target admission failure.
  for (const receiving of [modernHard, ordinary]) {
    expect(provider.inspectTargetSupport(receiving).status).toBe("supported");
    const client = provider.createClient(receiving, resolved.value.profile);
    expect((await client.execute("health", {})).ok).toBe(false);
    const closed = await client.close();
    if (!closed.ok) throw closed.error;
  }
  expect(constructed).toBe(0);
});
