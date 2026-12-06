import type {
  ElfAttributesInspection,
  ElfSimpleAttributeValue,
} from "./elfAttributes.js";
import { parseElfAttributes } from "./elfAttributes.js";

export type RiscvAttributesInspection = ElfAttributesInspection<
  ElfSimpleAttributeValue,
  boolean
>;
const NAMES: Readonly<Record<string, string>> = {
  "4": "Tag_RISCV_stack_align",
  "5": "Tag_RISCV_arch",
  "6": "Tag_RISCV_unaligned_access",
  "8": "Tag_RISCV_priv_spec",
  "10": "Tag_RISCV_priv_spec_minor",
  "12": "Tag_RISCV_priv_spec_revision",
  "14": "Tag_RISCV_atomic_abi",
  "16": "Tag_RISCV_x3_reg_usage",
};
/** The RISC-V dialect owns its known tags and comprehension rule. */
export const parseRiscvAttributes = (
  bytes: Uint8Array,
  byteOrder: "little" | "big",
  options: {
    readonly fileOffset: number;
    readonly representationBudgetBytes: number;
  },
) =>
  parseElfAttributes<ElfSimpleAttributeValue, boolean>(
    bytes,
    byteOrder,
    options,
    {
      label: "RISC-V",
      vendor: "riscv",
      names: NAMES,
      requireVendor: true,
      missingVendorReason:
        "Attribute section has no required riscv vendor subsection",
      opaqueVendorReason:
        "Unknown vendor body is retained as an opaque source range; its internal framing is not assumed to be RISC-V scopes",
      opaqueScopeReason:
        "Unknown RISC-V attribute scope is retained without interpreting its payload",
      mandatory: (lowSeven) => lowSeven < 64,
      unknownReason: (mandatory) =>
        mandatory
          ? "Unknown mandatory RISC-V attribute tag is preserved and requires separate compatibility review"
          : null,
      readValue: (_tag, lowSeven, start, end, context) => {
        if ((lowSeven & 1) !== 0) {
          const value = context.string(start, end);
          if (value === undefined) {
            context.malformed(start, "Attribute string has no terminating NUL");
            return undefined;
          }
          return {
            next: value.next,
            value: { kind: "string", ...value.value },
          };
        }
        const value = context.integer(start, end);
        if (value === undefined) {
          context.malformed(
            start,
            "Attribute integer has no terminating ULEB128 byte",
          );
          return undefined;
        }
        return { next: value.next, value: { kind: "integer", ...value.value } };
      },
    },
  );
