import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { BinaryTarget } from "../domain/binaryTargetTypes.js";
import { buildDolFixture } from "../domain/gamecubeDol.fixture.js";
import { admitGamecubeDol } from "../domain/gamecubeDolAdmission.js";
import type { NativeLoadImageObservation } from "../domain/native/nativeLoadImage.js";
import { attestGhidraDolLoadImage } from "./GhidraDolLoadImage.js";

const digest = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");
const fixture = () => {
  const bytes = buildDolFixture({
    sections: [
      {
        kind: "text",
        index: 6,
        fileOffset: 0x120,
        address: 0x80004000,
        size: 8,
      },
      {
        kind: "data",
        index: 10,
        fileOffset: 0x100,
        address: 0x80005004,
        size: 4,
      },
    ],
    bss: { address: 0x80005000, size: 12 },
    entryPoint: 0x80004000,
  });
  bytes.set([0x38, 0x60, 0, 42, 0x4e, 0x80, 0, 0x20], 0x120);
  bytes.set([1, 2, 3, 4], 0x100);
  const admitted = admitGamecubeDol({
    bytes,
    entryPoint: "0x0000000080004000",
  });
  if (!admitted.ok) throw Error(admitted.error.reason);
  const target: Extract<BinaryTarget, { format: "gamecube-dol" }> = {
    kind: "executable",
    format: "gamecube-dol",
    architecture: "powerpc",
    availableArchitectures: ["powerpc"],
    path: "/owned/control.dol",
    sha256: digest(bytes),
    gamecubeDol: admitted.value,
  };
  const snapshot = {
    sha256: target.sha256,
    bytes: bytes.length,
    headerSha256: digest(bytes.subarray(0, 256)),
    sectionSha256: [
      digest(bytes.subarray(0x120, 0x128)),
      digest(bytes.subarray(0x100, 0x104)),
    ],
  };
  const mapping = {
    address_space: "ram",
    initialized: true,
    loaded: true,
    overlay: false,
    source_file_index: 0,
    readable: true,
    writable: false,
    executable: true,
  };
  const observations: NativeLoadImageObservation = {
    executable_format: "Raw Binary",
    language_id: "PowerPC:BE:32:default",
    compiler_spec_id: "default",
    default_address_space: "ram",
    image_base: "0x0",
    source_files: [
      {
        name: "control.dol",
        size: bytes.length,
        original_sha256: target.sha256,
        modified_sha256: target.sha256,
      },
    ],
    mappings: [
      {
        ...mapping,
        block: ".text6",
        start: "0x80004000",
        end: "0x80004007",
        length: 8,
        file_offset: 0x120,
        sha256: snapshot.sectionSha256[0]!,
      },
      {
        ...mapping,
        block: ".data10",
        start: "0x80005004",
        end: "0x80005007",
        length: 4,
        file_offset: 0x100,
        sha256: snapshot.sectionSha256[1]!,
        writable: true,
        executable: false,
      },
      ...["0x80005000", "0x80005008"].map((start, index) => ({
        ...mapping,
        block: `.bss${index}`,
        start,
        end: index === 0 ? "0x80005003" : "0x8000500b",
        length: 4,
        initialized: false,
        source_file_index: null,
        file_offset: null,
        sha256: null,
        writable: true,
        executable: false,
      })),
    ],
    relocations: [],
    entry_points: ["0x80004000"],
    entry_context: [],
  };
  return { target, snapshot, observations };
};

describe("DOL independent mapping attestation", () => {
  it("retains nonmonotonic source slices and exact uninitialized BSS gaps", () => {
    const f = fixture();
    const result = attestGhidraDolLoadImage(
      f.snapshot,
      f.target,
      f.observations,
    );
    if (!result.ok) throw Error(result.error);
    expect(result.value).toMatchObject({
      status: "verified",
      format: "gamecube-dol",
      gamecube_dol: { requestedEntryPoint: "0x0000000080004000" },
    });
  });

  it.each([
    [
      "permission drift",
      (o: NativeLoadImageObservation) => {
        o.mappings[0]!.writable = true;
      },
    ],
    [
      "missing measured permissions",
      (o: NativeLoadImageObservation) => {
        delete o.mappings[0]!.readable;
      },
    ],
    [
      "omitted section",
      (o: NativeLoadImageObservation) => {
        o.mappings.splice(1, 1);
      },
    ],
    [
      "wrong source attribution",
      (o: NativeLoadImageObservation) => {
        o.mappings[1]!.file_offset = 0x120;
      },
    ],
    [
      "changed section bytes",
      (o: NativeLoadImageObservation) => {
        o.mappings[0]!.sha256 = "f".repeat(64);
      },
    ],
    [
      "fabricated BSS bytes",
      (o: NativeLoadImageObservation) => {
        o.mappings[2]!.initialized = true;
      },
    ],
    [
      "omitted BSS gap",
      (o: NativeLoadImageObservation) => {
        o.mappings.pop();
      },
    ],
    [
      "extra file mapping",
      (o: NativeLoadImageObservation) => {
        o.mappings.push({ ...o.mappings[0]! });
      },
    ],
    [
      "missing header entry",
      (o: NativeLoadImageObservation) => {
        o.entry_points = [];
      },
    ],
  ] as const)("returns measured mismatch evidence for %s", (_label, damage) => {
    const f = fixture();
    damage(f.observations);
    const result = attestGhidraDolLoadImage(
      f.snapshot,
      f.target,
      f.observations,
    );
    if (!result.ok) throw Error(result.error);
    expect(result.value.status).toBe("mismatch");
    expect(result.value.observations).toEqual(f.observations);
  });

  it.each(["sha256", "headerSha256"] as const)(
    "refuses independent captured %s drift",
    (field) => {
      const f = fixture();
      f.snapshot[field] = "f".repeat(64);
      expect(
        attestGhidraDolLoadImage(f.snapshot, f.target, f.observations).ok,
      ).toBe(false);
    },
  );
});
