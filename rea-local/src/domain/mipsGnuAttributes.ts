import { parseElfAttributes } from "./elfAttributes.js";
import type {
  ElfAttributeValue,
  ElfAttributesInspection,
} from "./elfAttributes.js";

export type MipsGnuAttributesInspection = ElfAttributesInspection<
  ElfAttributeValue,
  null
>;
const NAMES: Readonly<Record<string, string>> = {
  "4": "Tag_GNU_MIPS_ABI_FP",
  "8": "Tag_GNU_MIPS_ABI_MSA",
  "32": "Tag_compatibility",
};
/** GNU object attributes use parity encoding, except compound Tag_compatibility. */
export const parseMipsGnuAttributes = (
  bytes: Uint8Array,
  byteOrder: "little" | "big",
  options: {
    readonly fileOffset: number;
    readonly representationBudgetBytes: number;
  },
) =>
  parseElfAttributes<ElfAttributeValue, null>(bytes, byteOrder, options, {
    label: "MIPS GNU",
    vendor: "gnu",
    names: NAMES,
    requireVendor: false,
    missingVendorReason:
      "No GNU vendor subsection was observed; floating-point and MSA declarations remain unknown",
    opaqueVendorReason:
      "Unknown vendor body is retained as an opaque source range; its internal framing is not assumed to be GNU scopes",
    opaqueScopeReason:
      "Unknown GNU attribute scope is retained without interpreting its payload",
    mandatory: () => null,
    unknownReason: () =>
      "Unknown GNU attribute tag is preserved; no compatibility or comprehension rule is assumed",
    readValue: (tag, lowSeven, start, end, context) => {
      if (tag.unsignedDecimal === "32") {
        // Reserve the compound object's representation before materializing it.
        const fixed =
          JSON.stringify({
            kind: "compatibility",
            fileOffset: Number.MAX_SAFE_INTEGER,
            byteLength: Number.MAX_SAFE_INTEGER,
            integer: null,
            string: null,
          }).length * 3;
        if (!context.reserve(fixed, start)) return undefined;
        const integer = context.integer(start, end);
        if (integer === undefined) {
          context.malformed(
            start,
            "GNU compatibility integer has no terminating ULEB128 byte",
          );
          return undefined;
        }
        const string = context.string(integer.next, end);
        if (string === undefined) {
          context.malformed(
            integer.next,
            "GNU compatibility vendor string has no terminating NUL",
          );
          return undefined;
        }
        return {
          next: string.next,
          value: {
            kind: "compatibility",
            fileOffset: context.fileOffset + start,
            byteLength: string.next - start,
            integer: integer.value,
            string: string.value,
          },
        };
      }
      if ((lowSeven & 1) !== 0) {
        const string = context.string(start, end);
        if (string === undefined) {
          context.malformed(start, "Attribute string has no terminating NUL");
          return undefined;
        }
        return {
          next: string.next,
          value: { kind: "string", ...string.value },
        };
      }
      const integer = context.integer(start, end);
      if (integer === undefined) {
        context.malformed(
          start,
          "Attribute integer has no terminating ULEB128 byte",
        );
        return undefined;
      }
      return {
        next: integer.next,
        value: { kind: "integer", ...integer.value },
      };
    },
  });
