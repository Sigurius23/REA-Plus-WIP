import { err, ok, type Result } from "./result.js";

/** A declaration location is relative to the complete ELF file, never memory. */
export type ElfAttributeIssue = {
  readonly kind: "malformed" | "unqualified" | "capacity";
  readonly fileOffset: number;
  readonly reason: string;
};

/** Exact ULEB128 source bytes, including values outside uint64 interpretation. */
export type ElfAttributeUleb = {
  readonly fileOffset: number;
  readonly byteLength: number;
  readonly bytesHex: string;
  readonly unsignedDecimal: string | null;
};
export type ElfAttributeString = {
  readonly fileOffset: number;
  /** Includes the terminating NUL. */
  readonly byteLength: number;
  /** Excludes the terminating NUL. */
  readonly bytesHex: string;
  readonly ascii: string | null;
};
export type ElfSimpleAttributeValue =
  | ({ readonly kind: "integer" } & ElfAttributeUleb)
  | ({ readonly kind: "string" } & ElfAttributeString);
export type ElfCompatibilityAttributeValue = {
  readonly kind: "compatibility";
  readonly fileOffset: number;
  readonly byteLength: number;
  readonly integer: ElfAttributeUleb;
  readonly string: ElfAttributeString;
};
export type ElfAttributeValue =
  | ElfSimpleAttributeValue
  | ElfCompatibilityAttributeValue;
export type ElfAttribute<
  V extends ElfAttributeValue,
  M extends boolean | null,
> = {
  readonly fileOffset: number;
  readonly byteLength: number;
  readonly tag: ElfAttributeUleb;
  /** Null when the dialect has no qualified mandatory/optional interpretation. */
  readonly mandatory: M;
  readonly name: string | null;
  readonly value: V;
};
export type ElfAttributeSubsection<
  V extends ElfAttributeValue,
  M extends boolean | null,
> = {
  readonly fileOffset: number;
  readonly byteLength: number;
  readonly tag: ElfAttributeUleb;
  readonly attributes: ElfAttribute<V, M>[] | null;
  readonly bodyFileOffset: number;
  readonly bodyByteLength: number;
};
export type ElfAttributeVendor<
  V extends ElfAttributeValue,
  M extends boolean | null,
> = {
  readonly fileOffset: number;
  readonly byteLength: number;
  readonly name: ElfAttributeString;
  readonly bodyFileOffset: number;
  readonly bodyByteLength: number;
  readonly subsections: ElfAttributeSubsection<V, M>[];
};
export type ElfAttributeSection<
  V extends ElfAttributeValue,
  M extends boolean | null,
> = {
  readonly parseStatus: "complete" | "partial";
  readonly formatVersion: number | null;
  readonly vendors: ElfAttributeVendor<V, M>[];
  readonly issues: ElfAttributeIssue[];
};
export type ElfAttributesInspection<
  V extends ElfAttributeValue,
  M extends boolean | null,
> = {
  readonly status: "complete" | "partial";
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
  readonly sources: (ElfAttributeSection<V, M> & {
    readonly origin: {
      readonly kind: "section" | "program";
      readonly index: number;
    };
    readonly fileOffset: number;
    readonly size: number;
    readonly sourceBytes: number;
    readonly sha256: string;
    /** Raw unsigned section flags when the source dialect inspects them. */
    readonly sectionFlags?: string;
    readonly capture:
      | { readonly kind: "complete"; readonly rawHex: string }
      | { readonly kind: "source-range"; readonly reason: string };
  })[];
  readonly limitations: string[];
};
export type ElfAttributeRead<T> = { readonly next: number; readonly value: T };
export interface ElfAttributeValueReaderContext {
  readonly fileOffset: number;
  readonly integer: (
    start: number,
    end: number,
  ) =>
    | (ElfAttributeRead<ElfAttributeUleb> & { readonly lowSeven: number })
    | undefined;
  readonly string: (
    start: number,
    end: number,
  ) => ElfAttributeRead<ElfAttributeString> | undefined;
  readonly reserve: (amount: number, offset: number) => boolean;
  readonly malformed: (offset: number, reason: string) => void;
}
export interface ElfAttributeDialect<
  V extends ElfAttributeValue,
  M extends boolean | null,
> {
  readonly label: string;
  readonly vendor: string;
  readonly names: Readonly<Record<string, string>>;
  readonly requireVendor: boolean;
  readonly missingVendorReason: string;
  readonly opaqueVendorReason: string;
  readonly opaqueScopeReason: string;
  readonly mandatory: (lowSeven: number) => M;
  readonly unknownReason: (mandatory: M) => string | null;
  readonly readValue: (
    tag: ElfAttributeUleb,
    lowSeven: number,
    start: number,
    end: number,
    context: ElfAttributeValueReaderContext,
  ) => ElfAttributeRead<V> | undefined;
}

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
export const parseElfAttributes = <
  V extends ElfAttributeValue,
  M extends boolean | null,
>(
  bytes: Uint8Array,
  byteOrder: "little" | "big",
  options: {
    readonly fileOffset: number;
    readonly representationBudgetBytes: number;
  },
  dialect: ElfAttributeDialect<V, M>,
): Result<
  {
    readonly section: ElfAttributeSection<V, M>;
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
      `${dialect.label} attribute representation capacity must be a nonnegative safe integer`,
    );
  if (
    !Number.isSafeInteger(fileOffset) ||
    fileOffset < 0 ||
    !Number.isSafeInteger(fileOffset + bytes.length)
  )
    return err(
      `${dialect.label} attribute source range is not safely representable`,
    );
  const vendors: ElfAttributeVendor<V, M>[] = [];
  const issues: ElfAttributeIssue[] = [];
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
    const vendor: ElfAttributeVendor<V, M> = {
      fileOffset: fileOffset + start,
      byteLength: length,
      name: vendorName.value,
      bodyFileOffset: fileOffset + vendorName.next,
      bodyByteLength: end - vendorName.next,
      subsections: [],
    };
    vendors.push(vendor);
    position = vendorName.next;
    if (vendor.name.ascii !== dialect.vendor) {
      unqualified(start, dialect.opaqueVendorReason);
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
        vendor.name.ascii === dialect.vendor &&
        tag.value.unsignedDecimal === "1";
      if (!reserve(scopeFixed, scopeStart)) break;
      const scope: ElfAttributeSubsection<V, M> = {
        fileOffset: fileOffset + scopeStart,
        byteLength: scopeLength,
        tag: tag.value,
        attributes: knownScope ? [] : null,
        bodyFileOffset: fileOffset + bodyStart,
        bodyByteLength: scopeEnd - bodyStart,
      };
      vendor.subsections.push(scope);
      if (!knownScope) {
        unqualified(scopeStart, dialect.opaqueScopeReason);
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
        const mandatory = dialect.mandatory(attributeTag.lowSeven);
        const name =
          attributeTag.value.unsignedDecimal === null
            ? null
            : (dialect.names[attributeTag.value.unsignedDecimal] ?? null);
        position = attributeTag.next;
        const value = dialect.readValue(
          attributeTag.value,
          attributeTag.lowSeven,
          position,
          scopeEnd,
          {
            fileOffset,
            integer: uleb,
            string: ntbs,
            reserve,
            malformed,
          },
        );
        if (value === undefined) break;
        position = value.next;
        scope.attributes!.push({
          fileOffset: fileOffset + attributeStart,
          byteLength: position - attributeStart,
          tag: attributeTag.value,
          mandatory,
          name,
          value: value.value,
        });
        if (name === null) {
          const reason = dialect.unknownReason(mandatory);
          if (reason !== null) unqualified(attributeStart, reason);
        }
      }
      position = scopeEnd;
    }
    position = end;
  }
  if (
    !capacityExhausted &&
    !vendors.some((vendor) => vendor.name.ascii === dialect.vendor)
  )
    (dialect.requireVendor ? malformed : unqualified)(
      0,
      dialect.missingVendorReason,
    );
  return result();
};
