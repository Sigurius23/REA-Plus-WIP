import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type {
  BinaryTarget,
  MipsElfMetadata,
} from "../domain/binaryTargetTypes.js";
import { parseMipsGnuAttributes } from "../domain/mipsGnuAttributes.js";
import { createAnalysisProfile } from "../domain/analysisProfile.js";
import { parseConfig } from "../config/parseConfig.js";
import { silentLogger } from "../logger.js";
import { GhidraProvider } from "./GhidraProvider.js";
import type { GhidraInstallationHost } from "./GhidraInstallation.js";

// Adapter commitment checks only. The field-test matrix supplies real Ghidra
// evidence; this recording port cannot establish decoder or ABI behavior.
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
const config = (environment: Record<string, string> = {}) => {
  const parsed = parseConfig({ GHIDRA_INSTALL_DIR: "/ghidra", ...environment });
  if (!parsed.ok) throw parsed.error;
  return parsed.value;
};
const target = (byteOrder: "little" | "big" = "little"): BinaryTarget => {
  // One authored file-scope GNU FP1 declaration, without an ABI-flags record.
  const bytes = Buffer.from(
    byteOrder === "little"
      ? "410f000000676e750001070000000401"
      : "410000000f676e750001000000070401",
    "hex",
  );
  const parsed = parseMipsGnuAttributes(bytes, byteOrder, {
    fileOffset: 256,
    representationBudgetBytes: 4096,
  });
  if (!parsed.ok) throw new Error(parsed.error);
  const metadata: MipsElfMetadata = {
    elfClass: 32,
    byteOrder,
    type: 2,
    flags: 0x70001001,
    abiFlags: null,
    gnuAttributes: {
      status: "complete",
      representation: {
        capacityBytes: 4096,
        retainedChargeBytes: parsed.value.representationBytes,
      },
      tables: [
        {
          kind: "section",
          fileOffset: 512,
          entryBytes: 40,
          declared: 3,
          examined: 3,
          extendedNumbering: false,
        },
      ],
      sources: [
        {
          ...parsed.value.section,
          origin: { kind: "section", index: 2 },
          fileOffset: 256,
          size: bytes.length,
          sourceBytes: bytes.length,
          sha256: createHash("sha256").update(bytes).digest("hex"),
          sectionFlags: "0",
          capture: { kind: "complete", rawHex: bytes.toString("hex") },
        },
      ],
      limitations: [],
    },
  };
  return {
    path: "/fixture.elf",
    sha256: "a".repeat(64),
    kind: "executable",
    format: "elf",
    architecture: "mips",
    availableArchitectures: ["mips"],
    mips: metadata,
  };
};

describe("GNU-backed MIPS profile commitments", () => {
  it.each(["little", "big"] as const)(
    "pins the declared %s-endian convention without fabricating a modern record",
    async (byteOrder) => {
      const ghidra = new GhidraProvider(config(), silentLogger, {}, host);
      const value = target(byteOrder);
      expect(ghidra.inspectTargetSupport(value).status).toBe("supported");
      const resolved = await ghidra.resolveAnalysisProfile(value);
      if (!resolved.ok) throw resolved.error;
      expect(resolved.value.profile?.parameters).toMatchObject({
        language_id: `MIPS:${byteOrder === "little" ? "LE" : "BE"}:32:default`,
        compiler_spec_id: "default",
        language_selection: "mips-gnu-elf-declarations-v1",
        mips_abi_basis: "explicit-o32-gnu-file-fp-v1",
        mips_elf: { byte_order: byteOrder, abi_flags: null },
        mips_gnu_attributes:
          value.architecture === "mips" ? value.mips.gnuAttributes : null,
      });
    },
  );

  it.each([
    { language_id: "MIPS:LE:64:default" },
    { compiler_spec_id: "eabi" },
    { language_selection: "configured-v1" },
    { mips_support_lane: "elf32-exec-o32-arch32r2-standard-v3" },
    { mips_abi_basis: "inferred-o32-assumption" },
    { mips_gnu_attributes: "not-inspected" },
  ])(
    "rejects recomputed profile digests with changed declaration commitments: %j",
    async (change) => {
      let constructed = 0;
      const ghidra = new GhidraProvider(
        config(),
        silentLogger,
        {},
        host,
        () => {
          constructed++;
          throw new Error("Unqualified client construction");
        },
      );
      const value = target();
      const resolved = await ghidra.resolveAnalysisProfile(value);
      if (!resolved.ok) throw resolved.error;
      if (resolved.value.profile === null)
        throw new Error("Missing MIPS profile");
      const profile = createAnalysisProfile(resolved.value.profile.provider, {
        ...resolved.value.profile.parameters,
        ...change,
      });
      const client = ghidra.createClient(value, profile);
      expect((await client.execute("health", {})).ok).toBe(false);
      expect(constructed).toBe(0);
      const closed = await client.close();
      if (!closed.ok) throw closed.error;
    },
  );

  it("refuses caller overrides rather than treating a matching language as declaration authority", async () => {
    const ghidra = new GhidraProvider(
      config({
        REA_GHIDRA_LANGUAGE_ID: "MIPS:LE:32:default",
        REA_GHIDRA_COMPILER_SPEC_ID: "default",
      }),
      silentLogger,
      {},
      host,
    );
    expect((await ghidra.resolveAnalysisProfile(target())).ok).toBe(false);
  });
});
