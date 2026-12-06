import { describe, expect, it } from "vitest";
import { parseMipsGnuAttributes } from "./mipsGnuAttributes.js";
import {
  attributeInteger,
  attributeScope,
  attributeString,
  attributeUleb,
  attributeVendor,
  concatenateAttributeBytes,
} from "./elfAttributes.fixture.js";
import {
  gnuAttributeSection,
  gnuCompatibility,
} from "./mipsGnuAttributes.fixture.js";

const parse = (bytes: Uint8Array, little = true, budget = 100_000) => {
  const result = parseMipsGnuAttributes(bytes, little ? "little" : "big", {
    fileOffset: 4096,
    representationBudgetBytes: budget,
  });
  if (!result.ok) throw Error(result.error);
  return result.value;
};
describe("GNU MIPS attribute dialect", () => {
  it.each([true, false])(
    "reads compound compatibility without desynchronizing later attributes, little=%s",
    (little) => {
      const bytes = gnuAttributeSection(
        concatenateAttributeBytes(
          attributeInteger(4n, 1n),
          gnuCompatibility(1n, "toolchain"),
          attributeInteger(8n, 0n),
          attributeInteger(4n, 5n),
        ),
        little,
      );
      const value = parse(bytes, little).section;
      expect(value.parseStatus).toBe("complete");
      expect(value.issues).toEqual([]);
      const attrs = value.vendors[0]!.subsections[0]!.attributes!;
      expect(attrs.map((a) => [a.name, a.mandatory])).toEqual([
        ["Tag_GNU_MIPS_ABI_FP", null],
        ["Tag_compatibility", null],
        ["Tag_GNU_MIPS_ABI_MSA", null],
        ["Tag_GNU_MIPS_ABI_FP", null],
      ]);
      expect(attrs[1]!.value).toMatchObject({
        kind: "compatibility",
        integer: { unsignedDecimal: "1", bytesHex: "01" },
        string: { ascii: "toolchain", bytesHex: "746f6f6c636861696e" },
      });
      expect(attrs[3]!.value).toMatchObject({
        kind: "integer",
        unsignedDecimal: "5",
      });
      const compound = attrs[1]!.value;
      if (compound.kind !== "compatibility")
        throw Error("Missing compound value");
      expect(compound.string.fileOffset).toBe(
        compound.integer.fileOffset + compound.integer.byteLength,
      );
      expect(attrs[2]!.fileOffset).toBe(
        attrs[1]!.fileOffset + attrs[1]!.byteLength,
      );
    },
  );
  it("preserves unknown strings, wide integers and duplicates without inventing GNU comprehension", () => {
    const overflow = 1n << 100n;
    const bytes = gnuAttributeSection(
      concatenateAttributeBytes(
        attributeInteger(4n, 1n),
        attributeInteger(4n, 3n),
        attributeInteger(66n, 0xffff_ffff_ffff_ffffn),
        attributeInteger(68n, overflow),
        attributeString(67n, "π"),
      ),
    );
    const value = parse(bytes).section;
    const attrs = value.vendors[0]!.subsections[0]!.attributes!;
    expect(attrs).toHaveLength(5);
    expect(attrs.every((a) => a.mandatory === null)).toBe(true);
    expect(attrs[2]!.value).toMatchObject({
      kind: "integer",
      unsignedDecimal: "18446744073709551615",
    });
    expect(attrs[3]!.value).toMatchObject({
      kind: "integer",
      unsignedDecimal: null,
      bytesHex: Array.from(attributeUleb(overflow), (b) =>
        b.toString(16).padStart(2, "0"),
      ).join(""),
    });
    expect(attrs[4]!.value).toMatchObject({
      kind: "string",
      ascii: null,
      bytesHex: "cf80",
    });
    expect(value.issues).toHaveLength(3);
    expect(value.issues.every((i) => i.kind === "unqualified")).toBe(true);
  });
  it("keeps foreign vendors and unknown GNU scope bodies opaque", () => {
    const bytes = concatenateAttributeBytes(
      Uint8Array.of(65),
      attributeVendor("foreign", Uint8Array.of(255, 0, 128)),
      attributeVendor("gnu", attributeScope(127n, Uint8Array.of(255, 0, 128))),
    );
    const value = parse(bytes).section;
    expect(value.parseStatus).toBe("complete");
    expect(value.vendors[0]!.subsections).toEqual([]);
    expect(value.vendors[1]!.subsections[0]!.attributes).toBeNull();
    expect(value.issues.map((i) => i.kind)).toEqual([
      "unqualified",
      "unqualified",
    ]);
    const foreign = parse(
      concatenateAttributeBytes(
        Uint8Array.of(65),
        attributeVendor("foreign", Uint8Array.of(255)),
      ),
    ).section;
    expect(foreign.issues.some((i) => i.kind === "malformed")).toBe(false);
    expect(foreign.issues.at(-1)!.reason).toContain(
      "declarations remain unknown",
    );
  });
  it.each([Uint8Array.of(32, 128), Uint8Array.of(32, 1, 65)])(
    "retains malformed compound values as partial source interpretation",
    (bytes) => {
      const value = parse(gnuAttributeSection(bytes)).section;
      expect(value.parseStatus).toBe("partial");
      expect(value.issues.some((i) => i.kind === "malformed")).toBe(true);
    },
  );
  it("admits representation before allocating a large compatibility string", () => {
    const bytes = gnuAttributeSection(
      concatenateAttributeBytes(
        attributeInteger(4n, 1n),
        gnuCompatibility(0n, "x".repeat(1_000_000)),
      ),
    );
    const value = parse(bytes, true, 4096);
    expect(value.section.parseStatus).toBe("partial");
    expect(value.representationBytes).toBeLessThanOrEqual(4096);
    expect(value.section.vendors[0]!.subsections[0]!.attributes).toHaveLength(
      1,
    );
    expect(value.section.issues).toMatchObject([{ kind: "capacity" }]);
  });
});
