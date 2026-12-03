import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { BinaryTarget } from "../domain/binaryTargetTypes.js";
import type { NativeLoadImageObservation } from "../domain/native/nativeLoadImage.js";
import {
  admitRawBinary,
  type RawBinaryArchitecture,
} from "../domain/rawBinary.js";
import { attestGhidraRawBinaryLoadImage } from "./GhidraRawLoadImage.js";
import { ghidraRawBinaryLanguage } from "./GhidraRawBinaryLanguage.js";

const fixture = (architecture: RawBinaryArchitecture = "arm") => {
  const bytes = Buffer.from(
    "0102030405060708090a0b0c0d0e0f102a00a0e31eff2fe10000000000000000",
    "hex",
  );
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const admitted = admitRawBinary({
    architecture,
    loadAddress: "0x1001",
    entryPoint: "0x1010",
    fileBytes: bytes.length,
  });
  if (!admitted.ok) throw Error(admitted.error.reason);
  const target: Extract<BinaryTarget, { format: "raw-binary" }> = {
    kind: "executable",
    format: "raw-binary",
    path: "/firmware/control.bin",
    sha256,
    architecture,
    availableArchitectures: [architecture],
    rawBinary: admitted.value,
  };
  const language = ghidraRawBinaryLanguage(architecture);
  const observations: NativeLoadImageObservation = {
    executable_format: "Raw Binary",
    language_id: language.languageId,
    compiler_spec_id: language.compilerSpecId,
    default_address_space: language.defaultAddressSpace,
    image_base: "0x0",
    source_files: [
      {
        name: "control.bin",
        size: bytes.length,
        original_sha256: sha256,
        modified_sha256: sha256,
      },
    ],
    mappings: [
      {
        block: "ram",
        start: "0x1001",
        end: "0x1020",
        address_space: language.defaultAddressSpace,
        initialized: true,
        loaded: true,
        overlay: false,
        length: bytes.length,
        source_file_index: 0,
        file_offset: 0,
        sha256,
      },
    ],
    relocations: [],
    entry_points: ["0x1010"],
    entry_context: [
      { address: "0x1010", registers: [{ name: "TMode", value_hex: "0x0" }] },
    ],
  };
  return { target, observations, snapshot: { sha256, bytes: bytes.length } };
};

const damage: ReadonlyArray<
  readonly [string, (value: NativeLoadImageObservation) => void]
> = [
  [
    "a mapping at entry instead of load",
    (value) => {
      value.mappings[0]!.start = "0x1010";
    },
  ],
  [
    "a source-byte omission",
    (value) => {
      value.mappings[0]!.file_offset = 15;
    },
  ],
  [
    "an incomplete mapped extent",
    (value) => {
      value.mappings[0]!.end = "0x101f";
      value.mappings[0]!.length--;
    },
  ],
  [
    "wrong source identity",
    (value) => {
      value.source_files[0]!.original_sha256 = "f".repeat(64);
    },
  ],
  [
    "changed loaded bytes",
    (value) => {
      value.mappings[0]!.sha256 = "f".repeat(64);
    },
  ],
  [
    "a foreign address space",
    (value) => {
      value.mappings[0]!.address_space = "overlay";
    },
  ],
  [
    "an initialized unbacked mapping",
    (value) => {
      value.mappings.push({
        ...value.mappings[0]!,
        source_file_index: null,
        file_offset: null,
      });
    },
  ],
  [
    "a duplicate file mapping",
    (value) => {
      value.mappings.push(structuredClone(value.mappings[0]!));
    },
  ],
  [
    "missing explicit entry",
    (value) => {
      value.entry_points = ["0x1001"];
    },
  ],
  [
    "a different processor mode",
    (value) => {
      value.entry_context[0]!.registers[0]!.value_hex = "0x1";
    },
  ],
  [
    "unavailable processor context",
    (value) => {
      value.entry_context = [];
    },
  ],
  [
    "ambiguous processor context",
    (value) => {
      value.entry_context.push(structuredClone(value.entry_context[0]!));
    },
  ],
  [
    "ambiguous mode register",
    (value) => {
      value.entry_context[0]!.registers.push({
        name: "TMode",
        value_hex: "0x0",
      });
    },
  ],
  [
    "wrong import language",
    (value) => {
      value.language_id = "ARM:BE:32:v7";
    },
  ],
  [
    "an unexpected relocation",
    (value) => {
      value.relocations.push({
        address: "0x1010",
        segment: null,
        offset: null,
        status: "APPLIED",
        type: 0,
        values: [],
        original_bytes_hex: null,
        memory_bytes_hex: null,
      });
    },
  ],
];

describe("independent raw import attestation", () => {
  it("keeps independent mapping and entry coordinates even with an unaligned file base", () => {
    const f = fixture();
    const result = attestGhidraRawBinaryLoadImage(
      f.snapshot,
      f.target,
      f.observations,
    );
    if (!result.ok) throw Error(result.error);
    expect(result.value).toMatchObject({
      status: "verified",
      format: "raw-binary",
      raw_binary: { loadAddress: "0x1001", entryPoint: "0x1010" },
    });
    if (result.value.status === "unsupported") throw Error(result.value.reason);
    expect(
      result.value.checks.find((check) => check.name === "selected_entry"),
    ).toMatchObject({ file_offset: 15, address: "0x1010", matched: true });
  });

  it.each(damage)(
    "retains measured mismatch evidence for %s",
    (_name, mutate) => {
      const f = fixture();
      mutate(f.observations);
      const result = attestGhidraRawBinaryLoadImage(
        f.snapshot,
        f.target,
        f.observations,
      );
      if (!result.ok) throw Error(result.error);
      expect(result.value.status).toBe("mismatch");
      expect(result.value.observations).toEqual(f.observations);
      if (result.value.status === "unsupported")
        throw Error(result.value.reason);
      expect(result.value.checks.some((check) => !check.matched)).toBe(true);
    },
  );

  it("preserves uninitialized language-defined blocks and extra external entries", () => {
    const f = fixture("6502");
    f.observations.mappings.unshift({
      block: "ZERO_PAGE",
      start: "0x0",
      end: "0xff",
      address_space: "RAM",
      initialized: false,
      loaded: true,
      overlay: false,
      length: 256,
      source_file_index: null,
      file_offset: null,
      sha256: null,
    });
    f.observations.entry_points.push("0xfffc");
    f.observations.entry_context = [];
    const result = attestGhidraRawBinaryLoadImage(
      f.snapshot,
      f.target,
      f.observations,
    );
    if (!result.ok) throw Error(result.error);
    expect(result.value.status).toBe("verified");
    expect(result.value.observations).toEqual(f.observations);
  });

  it.each(["digest", "length"] as const)(
    "refuses changed captured %s before import comparison",
    (changed) => {
      const f = fixture();
      const result = attestGhidraRawBinaryLoadImage(
        {
          ...f.snapshot,
          ...(changed === "digest"
            ? { sha256: "f".repeat(64) }
            : { bytes: f.snapshot.bytes + 1 }),
        },
        f.target,
        f.observations,
      );
      expect(result).toMatchObject({
        ok: false,
        error: expect.stringContaining("snapshot identity"),
      });
    },
  );

  it("refuses a source/canonical binding drift and conflicting outer family", () => {
    const f = fixture();
    f.target.rawBinary.entryPointSource = "0x1014";
    expect(
      attestGhidraRawBinaryLoadImage(f.snapshot, f.target, f.observations).ok,
    ).toBe(false);
    f.target.rawBinary.entryPointSource = "0x1010";
    const conflicting = { ...f.target, architecture: "arm64" as const };
    expect(
      attestGhidraRawBinaryLoadImage(f.snapshot, conflicting, f.observations)
        .ok,
    ).toBe(false);
  });
});
