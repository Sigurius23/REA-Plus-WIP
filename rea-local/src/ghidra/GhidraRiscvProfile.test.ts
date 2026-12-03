import { describe, expect, it } from "vitest";
import type {
  BinaryTarget,
  RiscvElfMetadata,
} from "../domain/binaryTargetTypes.js";
import {
  ghidraRiscvLanguageOverride,
  ghidraRiscvLimitations,
  ghidraRiscvProfileParameters,
  ghidraRiscvUnsupportedReason,
} from "./GhidraRiscvProfile.js";

const target = (change: Partial<RiscvElfMetadata> = {}): BinaryTarget => ({
  path: "/fixture.elf",
  sha256: "a".repeat(64),
  kind: "executable",
  format: "elf",
  architecture: "riscv",
  availableArchitectures: ["riscv"],
  riscv: {
    elfClass: 64,
    byteOrder: "little",
    type: 2,
    flags: 5,
    ...change,
  },
});

describe("bounded Ghidra RISC-V profile", () => {
  it.each([32, 64] as const)(
    "pins the stock ELF%s double-float language with explicit unknowns",
    (elfClass) => {
      const value = target({ elfClass });
      expect(ghidraRiscvUnsupportedReason(value)).toBeNull();
      expect(ghidraRiscvLanguageOverride(value)).toEqual({
        languageId: `RISCV:LE:${elfClass}:default`,
        compilerSpecId: "gcc",
      });
      expect(ghidraRiscvProfileParameters(value)).toEqual({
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
        riscv_support_lane: `elf${elfClass}-exec-le-double-float-generic-v1`,
      });
      const limitations = ghidraRiscvLimitations(value).join(" ");
      expect(limitations).toContain("`.riscv.attributes` is not inspected");
      expect(limitations).toContain("does not establish implemented p-code");
      expect(limitations).toContain(
        "ET_EXEC does not establish static linkage",
      );
    },
  );

  it("preserves compressed-ABI absence without assuming another ISA", () => {
    const value = target({ flags: 4 });
    expect(ghidraRiscvUnsupportedReason(value)).toBeNull();
    expect(ghidraRiscvProfileParameters(value)).toMatchObject({
      riscv_elf: { flags: 4, rvc_declared: false },
      riscv_isa_attributes: "not-inspected",
    });
    expect(ghidraRiscvLanguageOverride(value)).toEqual(
      ghidraRiscvLanguageOverride(target()),
    );
  });

  it.each([
    [{ byteOrder: "big" }, "little-endian"],
    [{ type: 1 }, "e_type 1"],
    [{ type: 3 }, "e_type 3"],
    [{ type: 0xff00 }, "e_type 65280"],
    [{ elfClass: 32, flags: 0 }, "FLOAT_ABI_DOUBLE"],
    [{ flags: 0 }, "FLOAT_ABI_DOUBLE"],
    [{ flags: 2 }, "FLOAT_ABI_DOUBLE"],
    [{ flags: 6 }, "FLOAT_ABI_DOUBLE"],
    [{ flags: 0x0c }, "EF_RISCV_RVE"],
    [{ flags: 0x14 }, "EF_RISCV_TSO"],
    [{ flags: 0x24 }, "0x20"],
    [{ flags: 0x44 }, "0x40"],
    [{ flags: 0x80000004 }, "0x80000000"],
  ] satisfies [Partial<RiscvElfMetadata>, string][])(
    "refuses unsupported declarations before selecting a language: %j",
    (change: Partial<RiscvElfMetadata>, reason) => {
      const value = target(change);
      expect(ghidraRiscvUnsupportedReason(value)).toContain(reason);
      expect(ghidraRiscvLanguageOverride(value)).toBeUndefined();
      const parameters = ghidraRiscvProfileParameters(value);
      expect(parameters).not.toHaveProperty("riscv_support_lane");
      expect(parameters).toMatchObject({
        riscv_elf: {
          elf_class: change.elfClass ?? 64,
          byte_order: change.byteOrder ?? "little",
          type: change.type ?? 2,
          flags: change.flags ?? 5,
        },
        riscv_isa_attributes: "not-inspected",
      });
    },
  );

  it("leaves unrelated targets outside RISC-V policy", () => {
    const value: BinaryTarget = {
      path: "/fixture.elf",
      sha256: "b".repeat(64),
      kind: "executable",
      format: "elf",
      architecture: "arm64",
      availableArchitectures: ["arm64"],
    };
    expect(ghidraRiscvUnsupportedReason(value)).toBeNull();
    expect(ghidraRiscvLanguageOverride(value)).toBeUndefined();
    expect(ghidraRiscvProfileParameters(value)).toEqual({});
    expect(ghidraRiscvLimitations(value)).toEqual([]);
  });
});
