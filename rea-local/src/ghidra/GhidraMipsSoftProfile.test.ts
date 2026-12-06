import { describe, expect, it } from "vitest";
import type {
  BinaryTarget,
  MipsElfMetadata,
  MipsAbiFlags,
} from "../domain/binaryTargetTypes.js";
import {
  ghidraMipsUnsupportedReason,
  ghidraMipsSoftLanguage,
  ghidraMipsProfileParameters,
  ghidraMipsSoftLimitations,
} from "./GhidraMipsProfile.js";

// Pure declaration policy only; actual source/engine qualification lives in the
// independent field corpus and public CLI/MCP captures.
const softTarget = (
  change: Partial<MipsElfMetadata> = {},
  abiChange: Partial<MipsAbiFlags> = {},
): BinaryTarget => ({
  path: "/fixture.elf",
  sha256: "a".repeat(64),
  kind: "executable",
  format: "elf",
  architecture: "mips",
  availableArchitectures: ["mips"],
  mips: {
    elfClass: 32,
    byteOrder: "little",
    type: 2,
    flags: 0x70001001,
    abiFlags: {
      version: 0,
      isaLevel: 32,
      isaRevision: 2,
      gprSize: 1,
      cpr1Size: 0,
      cpr2Size: 0,
      fpAbi: 3,
      isaExtension: 0,
      ases: 0,
      flags1: 1,
      flags2: 0,
      ...abiChange,
    },
    gnuAttributes: {
      status: "complete",
      representation: { capacityBytes: 10485760, retainedChargeBytes: 0 },
      tables: [
        {
          kind: "section",
          fileOffset: 0,
          entryBytes: 40,
          declared: 0,
          examined: 0,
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
      ],
      sources: [],
      limitations: [],
    },
    ...change,
  },
});

describe("private MIPS soft-float declaration policy", () => {
  it.each(["little", "big"] as const)(
    "pins the %s-endian integer-register model with source declarations retained",
    (byteOrder) => {
      const value = softTarget({ byteOrder });
      expect(ghidraMipsUnsupportedReason(value)).toBeNull();
      expect(ghidraMipsSoftLanguage(value)).toEqual({
        languageId: `MIPS:${byteOrder === "little" ? "LE" : "BE"}:32:REA-o32-soft`,
        compilerSpecId: "rea-o32-soft",
      });
      expect(ghidraMipsProfileParameters(value)).toMatchObject({
        mips_elf: {
          byte_order: byteOrder,
          abi_flags: { fp_abi: 3, cpr1_size: 0, flags1: 1 },
        },
        mips_support_lane: "elf32-exec-o32-arch32r2-soft-private-v1",
        mips_abi_basis: "explicit-o32-abi-flags-soft-v1",
      });
      expect(ghidraMipsSoftLimitations(value).join(" ")).toContain(
        "before analysis",
      );
      expect(ghidraMipsSoftLimitations(value).join(" ")).toContain(
        "Untyped input can remain untyped",
      );
    },
  );

  it("retains the qualified clear NOREORDER/ODDSPREG declarations without inferring hardware", () => {
    const value = softTarget({ flags: 0x70001000 }, { flags1: 0 });
    expect(ghidraMipsUnsupportedReason(value)).toBeNull();
    expect(ghidraMipsProfileParameters(value)).toMatchObject({
      mips_elf: { flags: 0x70001000, abi_flags: { flags1: 0, cpr1_size: 0 } },
    });
  });

  it("keeps an uninspected GNU source distinct from inspected absence", () => {
    const value = softTarget();
    if (value.architecture !== "mips") throw new Error("Missing MIPS target");
    const mips = { ...value.mips };
    delete mips.gnuAttributes;
    const uninspected = { ...value, mips };
    expect(ghidraMipsUnsupportedReason(uninspected)).toContain(
      "complete examined",
    );
    expect(ghidraMipsSoftLanguage(uninspected)).toBeUndefined();
  });

  it.each([
    [{ flags: 0x70001003 }, {}, "additional header flags"],
    [{ flags: 0x70001081 }, {}, "additional header flags"],
    [{ type: 3 }, {}, "shared images"],
    [{ elfClass: 64 }, {}, "ELF32"],
    [
      { limitations: ["Uncaptured section headers remain unknown."] },
      {},
      "complete examined",
    ],
    [{}, { cpr1Size: 1 }, "soft-float without CPR1"],
    [{}, { gprSize: 2 }, "32-bit GPRs"],
    [{}, { cpr2Size: 1 }, "no CPR2"],
    [{}, { version: 1 }, "version 0"],
    [{}, { ases: 1 }, "ISA extension or ASE"],
    [{}, { flags1: 2 }, "general flags"],
  ] satisfies [Partial<MipsElfMetadata>, Partial<MipsAbiFlags>, string][])(
    "refuses an unqualified declaration before choosing a model: %j %j",
    (change, abiChange, reason) => {
      const value = softTarget(change, abiChange);
      expect(ghidraMipsUnsupportedReason(value)).toContain(reason);
      expect(ghidraMipsSoftLanguage(value)).toBeUndefined();
    },
  );
});
