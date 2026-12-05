import { err, ok, type Result } from "./result.js";

/** A declaration location is relative to the complete ELF file, never memory. */
export type RiscvAttributeIssue = {
  readonly kind: "malformed" | "unqualified" | "capacity";
  readonly fileOffset: number;
  readonly reason: string;
};

/** ULEB128 bytes are retained even outside the qualified uint64 interpretation. */
export type RiscvAttributeUleb = {
  readonly fileOffset: number;
  readonly byteLength: number;
  readonly bytesHex: string;
  readonly unsignedDecimal: string | null;
};

export type RiscvAttribute = {
  readonly fileOffset: number;
  readonly byteLength: number;
  readonly tag: RiscvAttributeUleb;
  readonly mandatory: boolean;
  readonly name: string | null;
  readonly value:
    | ({ readonly kind: "integer" } & RiscvAttributeUleb)
    | {
        readonly kind: "string";
        readonly fileOffset: number;
        /** Includes the terminating NUL. */
        readonly byteLength: number;
        /** Excludes the terminating NUL; empty and unavailable remain distinct. */
        readonly bytesHex: string;
        readonly ascii: string | null;
      };
};

export type RiscvAttributeSubsection = {
  readonly fileOffset: number;
  readonly byteLength: number;
  readonly tag: RiscvAttributeUleb;
  /** Unknown vendors and scope tags retain an opaque body range. */
  readonly attributes: RiscvAttribute[] | null;
  readonly bodyFileOffset: number;
  readonly bodyByteLength: number;
};

export type RiscvAttributeVendor = {
  readonly fileOffset: number;
  readonly byteLength: number;
  readonly name: {
    readonly fileOffset: number;
    readonly byteLength: number;
    readonly bytesHex: string;
    readonly ascii: string | null;
  };
  readonly bodyFileOffset: number;
  readonly bodyByteLength: number;
  readonly subsections: RiscvAttributeSubsection[];
};

/** Parsed interpretation only; the owning file reader retains complete bytes. */
export type RiscvAttributeSection = {
  readonly parseStatus: "complete" | "partial";
  readonly formatVersion: number | null;
  readonly vendors: RiscvAttributeVendor[];
  readonly issues: RiscvAttributeIssue[];
};

/** Complete source coverage is separate from retained metadata capacity. */
export type RiscvAttributesInspection = {
  readonly status: "complete" | "partial";
  /** Capacity/charge for variable retained attribute records; table framing is fixed. */
  readonly representation: {
    readonly capacityBytes: number;
    readonly retainedChargeBytes: number;
  };
  readonly tables: {
    readonly kind: "section" | "program";
    readonly fileOffset: number;
    readonly entryBytes: number;
    readonly declared: number | null;
    readonly examined: number;
    readonly extendedNumbering: boolean;
  }[];
  readonly sources: (RiscvAttributeSection & {
    readonly origin: {
      readonly kind: "section" | "program";
      readonly index: number;
    };
    readonly fileOffset: number;
    readonly size: number;
    /** SHA-256 covers this many physically available bytes from fileOffset. */
    readonly sourceBytes: number;
    readonly sha256: string;
    readonly capture:
      | { readonly kind: "complete"; readonly rawHex: string }
      | { readonly kind: "source-range"; readonly reason: string };
  })[];
  readonly limitations: string[];
};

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
const hex = (bytes: Uint8Array): string => {
  let value = "";
  for (const byte of bytes) value += byte.toString(16).padStart(2, "0");
  return value;
};
const ascii = (bytes: Uint8Array): string | null => {
  let value = "";
  for (const byte of bytes) {
    if (byte > 0x7f) return null;
    value += String.fromCharCode(byte);
  }
  return value;
};

/**
 * Decode a captured, capacity-admitted section. Unknown bodies stay opaque;
 * neither a vendor payload nor an unknown format is guessed to be tag pairs.
 * Raw capture and representation capacity belong to the owning file reader.
 */
export const parseRiscvAttributes = (
  bytes: Uint8Array,
  byteOrder: "little" | "big",
  options: {
    readonly fileOffset: number;
    readonly representationBudgetBytes: number;
  },
): Result<
  {
    readonly section: RiscvAttributeSection;
    readonly representationBytes: number;
  },
  string
> => {
  const { fileOffset, representationBudgetBytes } = options;
  if (
    !Number.isSafeInteger(representationBudgetBytes) ||
    representationBudgetBytes < 0
  )
    return err(
      "RISC-V attribute representation capacity must be a nonnegative safe integer",
    );
  if (
    !Number.isSafeInteger(fileOffset) ||
    fileOffset < 0 ||
    !Number.isSafeInteger(fileOffset + bytes.length)
  )
    return err("RISC-V attribute source range is not safely representable");
  const vendors: RiscvAttributeVendor[] = [];
  const issues: RiscvAttributeIssue[] = [];
  let representationBytes = 0;
  let capacityExhausted = false;
  let capacityOffset = 0;
  const reserve = (amount: number, offset: number): boolean => {
    if (
      !Number.isSafeInteger(amount) ||
      amount > representationBudgetBytes - representationBytes
    ) {
      capacityExhausted = true;
      capacityOffset = offset;
      return false;
    }
    representationBytes += amount;
    return true;
  };
  const fixed = (value: unknown) => JSON.stringify(value).length * 3;
  const max = Number.MAX_SAFE_INTEGER;
  const ulebFixed = fixed({
    fileOffset: max,
    byteLength: max,
    bytesHex: "",
    unsignedDecimal: "18446744073709551615",
  });
  const stringFixed = fixed({
    fileOffset: max,
    byteLength: max,
    bytesHex: "",
    ascii: "",
  });
  const attributeFixed = fixed({
    fileOffset: max,
    byteLength: max,
    tag: null,
    mandatory: false,
    name: "Tag_RISCV_priv_spec_revision",
    value: null,
  });
  const vendorFixed = fixed({
    fileOffset: max,
    byteLength: max,
    name: null,
    bodyFileOffset: max,
    bodyByteLength: max,
    subsections: [],
  });
  const scopeFixed = fixed({
    fileOffset: max,
    byteLength: max,
    tag: null,
    attributes: [],
    bodyFileOffset: max,
    bodyByteLength: max,
  });
  const result = () => {
    if (capacityExhausted)
      issues.push({
        kind: "capacity",
        fileOffset: fileOffset + capacityOffset,
        reason:
          "Attribute interpretation stopped at the caller's representation capacity; source bytes remain separately bound",
      });
    return ok({
      section: {
        parseStatus:
          capacityExhausted ||
          issues.some((issue) => issue.kind === "malformed")
            ? ("partial" as const)
            : ("complete" as const),
        formatVersion: bytes[0] ?? null,
        vendors,
        issues,
      },
      representationBytes,
    });
  };
  const malformed = (offset: number, reason: string) => {
    if (capacityExhausted) return;
    if (reserve(fixed({ kind: "malformed", fileOffset: max, reason }), offset))
      issues.push({
        kind: "malformed",
        fileOffset: fileOffset + offset,
        reason,
      });
  };
  const unqualified = (offset: number, reason: string) => {
    if (capacityExhausted) return;
    if (
      reserve(fixed({ kind: "unqualified", fileOffset: max, reason }), offset)
    )
      issues.push({
        kind: "unqualified",
        fileOffset: fileOffset + offset,
        reason,
      });
  };
  if (bytes.length === 0) {
    malformed(0, "Attribute section is missing its format-version byte");
    return result();
  }
  if (bytes[0] !== 0x41) {
    unqualified(
      0,
      `Attribute format version ${bytes[0]} is not the qualified 'A' format`,
    );
    return result();
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const word = (offset: number) =>
    view.getUint32(offset, byteOrder === "little");
  const ntbs = (start: number, end: number) => {
    let next = start;
    while (next < end && bytes[next] !== 0) next++;
    if (next === end) return undefined;
    // Hex (UTF-16 + UTF-8 JSON) and ASCII (UTF-16 + worst JSON escaping).
    if (!reserve(stringFixed + (next - start) * 14, start)) return undefined;
    const value = bytes.subarray(start, next);
    return {
      next: next + 1,
      value: {
        fileOffset: fileOffset + start,
        byteLength: next - start + 1,
        bytesHex: hex(value),
        ascii: ascii(value),
      },
    };
  };
  const uleb = (start: number, end: number) => {
    let next = start;
    let value = 0n;
    let shift = 0;
    let overflow = false;
    while (next < end) {
      const byte = bytes[next++]!;
      const bits = byte & 0x7f;
      if (shift < 64) value |= BigInt(bits) << BigInt(shift);
      else if (bits !== 0) overflow = true;
      if (value > 0xffff_ffff_ffff_ffffn) overflow = true;
      if ((byte & 0x80) === 0) {
        if (!reserve(ulebFixed + (next - start) * 6, start)) return undefined;
        const source = bytes.subarray(start, next);
        return {
          next,
          lowSeven: bytes[start]! & 0x7f,
          value: {
            fileOffset: fileOffset + start,
            byteLength: next - start,
            bytesHex: hex(source),
            unsignedDecimal: overflow ? null : value.toString(),
          },
        };
      }
      // Stop growing the BigInt; the full raw ULEB remains available.
      shift = Math.min(64, shift + 7);
    }
    return undefined;
  };
  let position = 1;
  while (position < bytes.length && !capacityExhausted) {
    const start = position;
    if (bytes.length - start < 4) {
      malformed(start, "Truncated attribute vendor length");
      break;
    }
    const length = word(start);
    if (length < 5 || length > bytes.length - start) {
      malformed(
        start,
        "Attribute vendor length is empty or outside its section",
      );
      break;
    }
    const end = start + length;
    const vendorName = ntbs(start + 4, end);
    if (vendorName === undefined) {
      malformed(start + 4, "Attribute vendor name has no terminating NUL");
      break;
    }
    if (!reserve(vendorFixed, start)) break;
    const vendor: RiscvAttributeVendor = {
      fileOffset: fileOffset + start,
      byteLength: length,
      name: vendorName.value,
      bodyFileOffset: fileOffset + vendorName.next,
      bodyByteLength: end - vendorName.next,
      subsections: [],
    };
    vendors.push(vendor);
    position = vendorName.next;
    if (vendor.name.ascii !== "riscv") {
      unqualified(
        start,
        "Unknown vendor body is retained as an opaque source range; its internal framing is not assumed to be RISC-V scopes",
      );
      position = end;
      continue;
    }
    while (position < end && !capacityExhausted) {
      const scopeStart = position;
      const tag = uleb(scopeStart, end);
      if (tag === undefined || end - tag.next < 4) {
        malformed(scopeStart, "Truncated attribute scope tag or length");
        position = end;
        break;
      }
      const scopeLength = word(tag.next);
      const prefixLength = tag.next + 4 - scopeStart;
      if (scopeLength < prefixLength || scopeLength > end - scopeStart) {
        malformed(
          scopeStart,
          "Attribute scope length is outside its vendor subsection",
        );
        position = end;
        break;
      }
      const scopeEnd = scopeStart + scopeLength;
      const bodyStart = tag.next + 4;
      const knownScope =
        vendor.name.ascii === "riscv" && tag.value.unsignedDecimal === "1";
      if (!reserve(scopeFixed, scopeStart)) break;
      const scope: RiscvAttributeSubsection = {
        fileOffset: fileOffset + scopeStart,
        byteLength: scopeLength,
        tag: tag.value,
        attributes: knownScope ? [] : null,
        bodyFileOffset: fileOffset + bodyStart,
        bodyByteLength: scopeEnd - bodyStart,
      };
      vendor.subsections.push(scope);
      if (!knownScope) {
        unqualified(
          scopeStart,
          vendor.name.ascii !== "riscv"
            ? "Unknown attribute vendor body is retained without interpreting its tag payload"
            : "Unknown RISC-V attribute scope is retained without interpreting its payload",
        );
        position = scopeEnd;
        continue;
      }
      position = bodyStart;
      while (position < scopeEnd && !capacityExhausted) {
        const attributeStart = position;
        if (!reserve(attributeFixed, attributeStart)) break;
        const attributeTag = uleb(position, scopeEnd);
        if (attributeTag === undefined) {
          malformed(position, "Attribute tag has no terminating ULEB128 byte");
          break;
        }
        const mandatory = attributeTag.lowSeven < 64;
        const name =
          attributeTag.value.unsignedDecimal === null
            ? null
            : (NAMES[attributeTag.value.unsignedDecimal] ?? null);
        position = attributeTag.next;
        if ((attributeTag.lowSeven & 1) !== 0) {
          const value = ntbs(position, scopeEnd);
          if (value === undefined) {
            malformed(position, "Attribute string has no terminating NUL");
            break;
          }
          position = value.next;
          scope.attributes!.push({
            fileOffset: fileOffset + attributeStart,
            byteLength: position - attributeStart,
            tag: attributeTag.value,
            mandatory,
            name,
            value: { kind: "string", ...value.value },
          });
        } else {
          const value = uleb(position, scopeEnd);
          if (value === undefined) {
            malformed(
              position,
              "Attribute integer has no terminating ULEB128 byte",
            );
            break;
          }
          position = value.next;
          scope.attributes!.push({
            fileOffset: fileOffset + attributeStart,
            byteLength: position - attributeStart,
            tag: attributeTag.value,
            mandatory,
            name,
            value: { kind: "integer", ...value.value },
          });
        }
        if (name === null && mandatory)
          unqualified(
            attributeStart,
            "Unknown mandatory RISC-V attribute tag is preserved and requires separate compatibility review",
          );
      }
      position = scopeEnd;
    }
    position = end;
  }
  if (
    !capacityExhausted &&
    !vendors.some((vendor) => vendor.name.ascii === "riscv")
  )
    malformed(0, "Attribute section has no required riscv vendor subsection");
  return result();
};
