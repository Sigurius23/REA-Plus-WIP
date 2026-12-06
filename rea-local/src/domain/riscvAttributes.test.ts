import { describe, expect, it } from "vitest";
import { parseRiscvAttributes } from "./riscvAttributes.js";
import {
  attributeInteger,
  attributeString,
  attributeUleb,
  attributeScope,
  attributeVendor,
  concatenateAttributeBytes,
} from "./elfAttributes.fixture.js";
import { attributeSection } from "./riscvAttributes.fixture.js";

const parse = (bytes: Uint8Array, little = true, budget = 100_000) => {
  const result = parseRiscvAttributes(bytes, little ? "little" : "big", {
    fileOffset: 4096,
    representationBudgetBytes: budget,
  });
  if (!result.ok) throw Error(result.error);
  return result.value;
};

describe("RISC-V attribute declarations", () => {
  it.each([true, false])(
    "retains byte locations and exact declarations (little=%s)",
    (little) => {
      const bytes = attributeSection(
        concatenateAttributeBytes(
          attributeInteger(4n, 16n),
          attributeString(5n, "rv32i2p1_m2p0"),
          attributeInteger(6n, 1n),
          attributeInteger(14n, 0xffff_ffff_ffff_ffffn),
        ),
        little,
      );
      const parsed = parse(bytes, little);
      expect(parsed.section.parseStatus).toBe("complete");
      expect(parsed.section.issues).toEqual([]);
      const attributes = parsed.section.vendors[0]!.subsections[0]!.attributes!;
      expect(
        attributes.map((entry) => [entry.name, entry.tag.unsignedDecimal]),
      ).toEqual([
        ["Tag_RISCV_stack_align", "4"],
        ["Tag_RISCV_arch", "5"],
        ["Tag_RISCV_unaligned_access", "6"],
        ["Tag_RISCV_atomic_abi", "14"],
      ]);
      expect(attributes[0]).toMatchObject({
        fileOffset: 4112,
        byteLength: 2,
        tag: { bytesHex: "04", unsignedDecimal: "4" },
        value: { kind: "integer", unsignedDecimal: "16", bytesHex: "10" },
      });
      expect(attributes[1]!.value).toMatchObject({
        kind: "string",
        ascii: "rv32i2p1_m2p0",
      });
      expect(attributes[3]!.value).toMatchObject({
        kind: "integer",
        unsignedDecimal: "18446744073709551615",
      });
      expect(parsed.representationBytes).toBeLessThan(100_000);
    },
  );

  it("retains unknown tags, duplicates, non-ASCII strings and wider-than-uint64 integers", () => {
    const bytes = attributeSection(
      concatenateAttributeBytes(
        attributeInteger(4n, 16n),
        attributeInteger(4n, 32n),
        attributeInteger(18n, 1n),
        attributeString(65n, ""),
        attributeString(67n, "π"),
        attributeInteger(66n, 1n << 100n),
      ),
    );
    const parsed = parse(bytes).section;
    const attributes = parsed.vendors[0]!.subsections[0]!.attributes!;
    expect(attributes).toHaveLength(6);
    expect(attributes[2]).toMatchObject({
      name: null,
      mandatory: true,
      tag: { unsignedDecimal: "18" },
    });
    expect(attributes[3]).toMatchObject({
      name: null,
      mandatory: false,
      value: { kind: "string", ascii: "", bytesHex: "" },
    });
    expect(attributes[4]!.value).toMatchObject({
      kind: "string",
      ascii: null,
      bytesHex: "cf80",
    });
    expect(attributes[5]!.value).toMatchObject({
      kind: "integer",
      unsignedDecimal: null,
      bytesHex: Array.from(attributeUleb(1n << 100n), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join(""),
    });
    expect(parsed.issues).toHaveLength(1);
    expect(parsed.issues[0]).toMatchObject({
      kind: "unqualified",
      reason: expect.stringContaining("mandatory"),
    });
  });

  it("does not reinterpret unknown vendor or scope payloads as RISC-V attributes", () => {
    const bytes = concatenateAttributeBytes(
      Uint8Array.of(65),
      attributeVendor("other", Uint8Array.of(0xff, 0x00)),
      attributeVendor("riscv", attributeScope(2n, Uint8Array.of(0xff))),
    );
    const parsed = parse(bytes).section;
    expect(parsed.parseStatus).toBe("complete");
    expect(
      parsed.vendors
        .flatMap((vendor) => vendor.subsections)
        .map((scope) => scope.attributes),
    ).toEqual([null]);
    expect(parsed.issues.map((issue) => issue.kind)).toEqual([
      "unqualified",
      "unqualified",
    ]);
  });

  it("leaves unknown versions opaque and distinguishes empty sections", () => {
    expect(parse(Uint8Array.of(66, 0xff)).section).toMatchObject({
      formatVersion: 66,
      vendors: [],
      issues: [{ kind: "unqualified" }],
    });
    expect(parse(new Uint8Array()).section).toMatchObject({
      formatVersion: null,
      parseStatus: "partial",
      issues: [{ kind: "malformed" }],
    });
  });

  it.each([
    ["vendor length", Uint8Array.of(65, 1, 0)],
    ["out-of-section vendor", Uint8Array.of(65, 255, 0, 0, 0, 0)],
    ["unterminated string", attributeSection(Uint8Array.of(5, 65))],
    ["unterminated tag", attributeSection(Uint8Array.of(0x84))],
    ["unterminated integer", attributeSection(Uint8Array.of(4, 0x80))],
    [
      "out-of-vendor scope",
      concatenateAttributeBytes(
        Uint8Array.of(65),
        attributeVendor("riscv", Uint8Array.of(1, 255, 0, 0, 0)),
      ),
    ],
  ] as const)(
    "retains explicit malformed interpretation for %s",
    (_label, bytes) => {
      const parsed = parse(bytes).section;
      expect(parsed.parseStatus).toBe("partial");
      expect(parsed.issues.some((issue) => issue.kind === "malformed")).toBe(
        true,
      );
    },
  );

  it("accounts for record and string expansion before retention", () => {
    const bytes = attributeSection(
      attributeString(5n, "rv32i2p1".repeat(10_000)),
    );
    const full = parse(bytes, true, 2_000_000);
    const bounded = parse(bytes, true, 4096);
    expect(full.section.parseStatus).toBe("complete");
    expect(bounded.section.parseStatus).toBe("partial");
    expect(bounded.representationBytes).toBeLessThanOrEqual(4096);
    expect(bounded.section.vendors[0]!.subsections[0]!.attributes).toEqual([]);
    expect(bounded.section.issues.at(-1)).toMatchObject({ kind: "capacity" });
  });
});
