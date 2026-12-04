import { describe, expect, it } from "vitest";
import type {
  BinaryTarget,
  PowerPcElfMetadata,
} from "../domain/binaryTargetTypes.js";
import {
  ghidraPowerPcLanguage,
  ghidraPowerPcLimitations,
  ghidraPowerPcProfileParameters,
  ghidraPowerPcUnsupportedReason,
} from "./GhidraPowerPcProfile.js";

const target = (change: Partial<PowerPcElfMetadata> = {}): BinaryTarget => ({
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

describe("bounded Ghidra PowerPC profile", () => {
  it("pins the generic convention while preserving ABI and linkage unknowns", () => {
    const value = target();
    expect(ghidraPowerPcUnsupportedReason(value)).toBeNull();
    expect(ghidraPowerPcLanguage(value)).toEqual({
      languageId: "PowerPC:BE:32:default",
      compilerSpecId: "default",
    });
    expect(ghidraPowerPcProfileParameters(value)).toEqual({
      powerpc_elf: { elf_class: 32, byte_order: "big", type: 2, flags: 0 },
      powerpc_support_lane: "elf32-be-exec-generic-v1",
      powerpc_isa_attributes: "not-inspected",
      powerpc_abi: "analysis-convention-not-producer-identity",
      powerpc_linkage: "not-inspected",
    });
    const limitations = ghidraPowerPcLimitations(value).join("\n");
    for (const fact of [
      "Altivec/G2",
      "e_flags 0 does not identify",
      ".gnu.attributes",
      "analysis convention",
      "r1 stack",
      "floating f1",
      "paired-single/Gekko",
      "e500/SPE",
      "ET_EXEC does not establish static linkage",
      "PT_INTERP",
    ])
      expect(limitations).toContain(fact);
  });

  it.each([
    [{ elfClass: 64 }, "ELF32"],
    [{ byteOrder: "little" }, "big-endian"],
    [{ type: 1 }, "e_type 1"],
    [{ type: 3 }, "e_type 3"],
    [{ type: 0xff00 }, "e_type 65280"],
    [{ flags: 0x80000000 }, "EF_PPC_EMB"],
    [{ flags: 0x18000 }, "e_flags 0 only"],
    [{ flags: 1 }, "e_flags 0 only"],
    [{ flags: 0x40000000 }, "0x40000000"],
  ] satisfies [Partial<PowerPcElfMetadata>, string][])(
    "retains refused declarations without claiming an admitted lane: %j",
    (change: Partial<PowerPcElfMetadata>, reason) => {
      const value = target(change);
      expect(ghidraPowerPcUnsupportedReason(value)).toContain(reason);
      expect(ghidraPowerPcLanguage(value)).toBeUndefined();
      expect(ghidraPowerPcLimitations(value)).toEqual([]);
      const parameters = ghidraPowerPcProfileParameters(value);
      expect(parameters).not.toHaveProperty("powerpc_support_lane");
      expect(parameters).toMatchObject({
        powerpc_elf: {
          elf_class: change.elfClass ?? 32,
          byte_order: change.byteOrder ?? "big",
          type: change.type ?? 2,
          flags: change.flags ?? 0,
        },
        powerpc_isa_attributes: "not-inspected",
        powerpc_linkage: "not-inspected",
      });
    },
  );

  it("leaves unrelated targets outside PowerPC interpretation", () => {
    const value: BinaryTarget = {
      path: "/fixture.elf",
      sha256: "b".repeat(64),
      kind: "executable",
      format: "elf",
      architecture: "arm64",
      availableArchitectures: ["arm64"],
    };
    expect(ghidraPowerPcUnsupportedReason(value)).toBeNull();
    expect(ghidraPowerPcLanguage(value)).toBeUndefined();
    expect(ghidraPowerPcProfileParameters(value)).toEqual({});
    expect(ghidraPowerPcLimitations(value)).toEqual([]);
  });
});
