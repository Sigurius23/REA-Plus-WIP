import { expect, it } from "vitest";
import {
  admitRawBinary,
  rawBinaryAdmissionSchema,
  rawBinarySelectionInputSchema,
  type RawBinaryAdmission,
  type RawBinaryAdmissionRejection,
} from "./rawBinary.js";
import type { Result } from "./result.js";

const selected = (
  overrides: Partial<Parameters<typeof admitRawBinary>[0]> = {},
) =>
  admitRawBinary({
    architecture: "arm",
    loadAddress: "0x1000",
    entryPoint: "0x1004",
    fileBytes: 16,
    ...overrides,
  });
const admission = (
  result: Result<RawBinaryAdmission, RawBinaryAdmissionRejection>,
) => {
  if (!result.ok) throw new Error(result.error.reason);
  return result.value;
};
const refusal = (
  result: Result<RawBinaryAdmission, RawBinaryAdmissionRejection>,
) => {
  if (result.ok) throw new Error("Expected a raw selection refusal");
  return result.error;
};

it("keeps independent base and entry plus their exact source spelling", () => {
  expect(
    admission(
      selected({ loadAddress: "0x0000aB00", entryPoint: "0x0000aB04" }),
    ),
  ).toEqual({
    architecture: "arm",
    loadAddress: "0xab00",
    loadAddressSource: "0x0000aB00",
    entryPoint: "0xab04",
    entryPointSource: "0x0000aB04",
    fileBytes: 16,
  });
});

it("allows an unaligned file origin when the separate ARM entry is aligned", () => {
  expect(admission(selected({ loadAddress: "0x1001" })).loadAddress).toBe(
    "0x1001",
  );
});

it.each(["0xffc", "0x1010"])(
  "rejects an entry outside the mapping at %s without moving the base",
  (entryPoint) => {
    expect(refusal(selected({ entryPoint }))).toMatchObject({
      constraint: "load_selection_rejected",
      reason: expect.stringContaining("within the complete file mapping"),
    });
  },
);

it("does not reinterpret or clear the Thumb pointer bit", () => {
  expect(refusal(selected({ entryPoint: "0x1005" })).reason).toMatch(
    /Thumb is unsupported and the entry is not adjusted/u,
  );
  expect(refusal(selected({ entryPoint: "0x1002" })).reason).toContain(
    "4-byte aligned",
  );
});

it("enforces instruction alignment separately for AArch64 and m68k", () => {
  expect(
    refusal(selected({ architecture: "arm64", entryPoint: "0x1002" })).reason,
  ).toContain("4-byte aligned");
  expect(
    refusal(selected({ architecture: "m68k", entryPoint: "0x1003" })).reason,
  ).toContain("2-byte aligned");
  expect(
    admission(selected({ architecture: "x86", entryPoint: "0x1003" }))
      .entryPoint,
  ).toBe("0x1003");
});

it.each([
  ["6502", "0xfffe", "0xffff"],
  ["m68k", "0xfffffffe", "0xfffffffe"],
  ["x86_64", "0xfffffffffffffffe", "0xffffffffffffffff"],
] as const)(
  "checks the inclusive %s mapping end without number precision loss",
  (architecture, loadAddress, entryPoint) => {
    expect(
      admission(
        selected({ architecture, loadAddress, entryPoint, fileBytes: 2 }),
      ).entryPoint,
    ).toBe(entryPoint);
    expect(
      refusal(selected({ architecture, loadAddress, entryPoint, fileBytes: 3 }))
        .reason,
    ).toContain("address width");
  },
);

it("admits the complete 16-bit address span as a declaration without inferring a board map", () => {
  expect(
    admission(
      selected({
        architecture: "6502",
        loadAddress: "0x0",
        entryPoint: "0x600",
        fileBytes: 65536,
      }),
    ).fileBytes,
  ).toBe(65536);
});

it.each([0, -1, 0.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1])(
  "classifies an invalid file extent %s as a file-format refusal",
  (fileBytes) => {
    expect(refusal(selected({ fileBytes })).constraint).toBe(
      "file_format_rejected",
    );
  },
);

it.each([
  { architecture: undefined },
  { architecture: "mips" },
  { loadAddress: undefined },
  { loadAddress: "0x10000000000000000" },
  { loadAddress: "-0x1" },
  { entryPoint: 4096 },
  { entryPoint: " 0x1004" },
] as const)(
  "keeps incomplete or malformed selections explicit: %j",
  (input) => {
    expect(refusal(selected(input)).constraint).toBe("load_selection_rejected");
  },
);

it("requires both addresses in the advertised structural selection shape", () => {
  expect(
    rawBinarySelectionInputSchema.safeParse({
      architecture: "arm",
      entry_point: "0x1000",
    }).success,
  ).toBe(false);
  expect(
    rawBinarySelectionInputSchema.safeParse({
      architecture: "arm",
      load_address: "0x1000",
    }).success,
  ).toBe(false);
  expect(
    rawBinarySelectionInputSchema.safeParse({
      architecture: "arm",
      load_address: "0x1000",
      entry_point: "0x1004",
      guessed_mode: "thumb",
    }).success,
  ).toBe(false);
});

it("rejects persisted source/canonical drift and changed invalid mapping extents", () => {
  const declared = admission(selected());
  expect(rawBinaryAdmissionSchema.parse(declared)).toEqual(declared);
  expect(
    rawBinaryAdmissionSchema.safeParse({
      ...declared,
      loadAddress: "0x01000",
    }).success,
  ).toBe(false);
  expect(
    rawBinaryAdmissionSchema.safeParse({
      ...declared,
      entryPointSource: "0x1008",
    }).success,
  ).toBe(false);
  expect(
    rawBinaryAdmissionSchema.safeParse({ ...declared, fileBytes: 2 }).success,
  ).toBe(false);
});
