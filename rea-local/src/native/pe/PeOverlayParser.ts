import { createHash } from "node:crypto";
import type { ByteSource } from "../../domain/byteSource.js";
import type {
  InspectPeOverlayInput,
  PeOverlay,
} from "../../domain/native/peOverlay.js";
import { computeBlockEntropy } from "../../domain/native/byteEntropy.js";
import { peFailure } from "./PeResourceLayout.js";

// Selectively adapted from upstream9d27f774: declared raw extents bound the
// image; directory-admitted certificate bytes split only the appended span.
export async function parsePeOverlay(
  source: ByteSource,
  artifact: PeOverlay["artifact"],
  input: InspectPeOverlayInput,
  signal?: AbortSignal,
): Promise<PeOverlay> {
  const read = async (offset: number, size: number) => {
    signal?.throwIfAborted();
    if (
      !Number.isSafeInteger(offset) ||
      !Number.isSafeInteger(size) ||
      offset < 0 ||
      size < 0 ||
      offset > source.size - size
    )
      return peFailure(`PE range ${offset} + ${size} leaves the artifact.`);
    const b = await source.readRange(offset, size);
    if (b.length !== size) return peFailure("Incomplete PE source read.");
    return b;
  };
  const dos = await read(0, 64);
  if (dos.readUInt16LE(0) !== 0x5a4d)
    return peFailure("Expected an MZ PE image.");
  const pe = dos.readUInt32LE(60),
    coff = await read(pe, 24);
  if (coff.readUInt32LE(0) !== 0x4550)
    return peFailure("Expected a PE signature.");
  const count = coff.readUInt16LE(6),
    optionalSize = coff.readUInt16LE(20),
    optional = await read(pe + 24, optionalSize);
  if (optionalSize < 64) return peFailure("Truncated PE optional header.");
  const magic = optional.readUInt16LE(0);
  if (magic !== 0x10b && magic !== 0x20b)
    return peFailure("Unsupported PE optional header magic.");
  const countAt = magic === 0x10b ? 92 : 108,
    dirsAt = countAt + 4;
  if (optionalSize < dirsAt) return peFailure("Truncated PE directory count.");
  const directoryCount = optional.readUInt32LE(countAt),
    available = Math.floor((optionalSize - dirsAt) / 8);
  const anomalies: PeOverlay["header_anomalies"] = [];
  if (directoryCount > available)
    anomalies.push({
      kind: "directory-count-exceeds-header",
      declared_count: directoryCount,
      available_count: available,
      field_offset: pe + 24 + countAt,
    });
  if (directoryCount > 4 && available <= 4)
    return peFailure(
      "The declared security directory leaves the optional header.",
    );
  const headers = optional.readUInt32LE(60),
    tableAt = pe + 24 + optionalSize,
    table = await read(tableAt, count * 40);
  if (headers < tableAt + table.length || headers > source.size)
    return peFailure("Invalid PE SizeOfHeaders.");
  const fileAlignment = optional.readUInt32LE(36),
    sectionAlignment = optional.readUInt32LE(32),
    alignment =
      fileAlignment > 0 &&
      fileAlignment < 512 &&
      fileAlignment === sectionAlignment
        ? 1
        : 512;
  const sections: PeOverlay["sections"] = [];
  let imageEnd = headers;
  for (let index = 0; index < count; index++) {
    signal?.throwIfAborted();
    const at = index * 40,
      pointer = table.readUInt32LE(at + 20),
      size = table.readUInt32LE(at + 16),
      characteristics = table.readUInt32LE(at + 36);
    const extendsImage =
      size > 0 &&
      ((characteristics & 0x80) === 0 || (characteristics & 0x60) !== 0);
    if (extendsImage && pointer > source.size - size)
      return peFailure(
        `PE section index ${index} raw range ${pointer} + ${size} leaves the artifact.`,
      );
    if (extendsImage) imageEnd = Math.max(imageEnd, pointer + size);
    if (
      index >= input.section_offset &&
      sections.length < input.section_limit
    ) {
      const name = table.subarray(at, at + 8),
        zero = name.indexOf(0),
        rounded = pointer - (pointer % alignment);
      sections.push({
        index,
        name: name.subarray(0, zero < 0 ? 8 : zero).toString("latin1"),
        name_hex: name.toString("hex"),
        pointer_to_raw_data: pointer,
        rounded_pointer_to_raw_data: rounded,
        size_of_raw_data: size,
        characteristics,
        raw_pointer_rounded: rounded !== pointer,
        extends_image: extendsImage,
      });
    }
  }
  let security: PeOverlay["security_directory"] = { status: "absent" };
  if (directoryCount > 4) {
    const offset = optional.readUInt32LE(dirsAt + 32),
      size = optional.readUInt32LE(dirsAt + 36);
    if (offset !== 0 || size !== 0) {
      const defect =
        size === 0 || offset < headers
          ? "empty-or-in-headers"
          : offset % 8 !== 0
            ? "unaligned"
            : offset > source.size - size
              ? "outside-artifact"
              : size < 8 || size % 8 !== 0
                ? "invalid-size"
                : undefined;
      security = defect
        ? { status: "malformed", offset, size, defect }
        : { status: "table", offset, size };
    }
  }
  const limitations = [
    "Image end is bounded by SizeOfHeaders and every contributing declared PointerToRawData + SizeOfRawData; section slack is not an overlay. Pure uninitialized sections and zero raw sizes do not extend it.",
    "Certificate-table classification validates directory coordinates/alignment only; WIN_CERTIFICATE records, Authenticode signatures, trust chains and digest coverage are not verified.",
    "Entropy uses only the first 4096 bytes of each ordinary range. Leading formats are bounded signature hints, not validated embedded objects or packer identification.",
    "Rounded pointers retain the upstream loader-model calculation; this inspection does not qualify actual Windows loader behavior. Declared raw extents determine image_end.",
  ];
  let certificate: { offset: number; size: number } | undefined;
  if (security.status === "table") {
    if (
      security.offset < imageEnd &&
      security.offset + security.size > imageEnd
    )
      limitations.push(
        "Security directory straddles the image boundary; appended bytes remain ordinary ranges.",
      );
    else if (security.offset >= imageEnd) certificate = security;
  } else if (security.status === "malformed")
    limitations.push(
      `Malformed security directory (${security.defect}); its bytes are not separated as a certificate table.`,
    );
  const spans: {
    role: "other" | "certificate_table";
    offset: number;
    size: number;
  }[] = [];
  const add = (
    role: "other" | "certificate_table",
    offset: number,
    size: number,
  ) => {
    if (size > 0) spans.push({ role, offset, size });
  };
  if (certificate) {
    add("other", imageEnd, certificate.offset - imageEnd);
    add("certificate_table", certificate.offset, certificate.size);
    add(
      "other",
      certificate.offset + certificate.size,
      source.size - certificate.offset - certificate.size,
    );
  } else add("other", imageEnd, source.size - imageEnd);
  const ranges: PeOverlay["ranges"] = [];
  for (const span of spans) {
    if (span.role === "certificate_table") {
      ranges.push({ ...span, role: "certificate_table" });
      continue;
    }
    const hash = createHash("sha256");
    let prefix: Buffer = Buffer.alloc(0);
    for (let offset = 0; offset < span.size;) {
      const b = await read(
        span.offset + offset,
        Math.min(1048576, span.size - offset),
      );
      hash.update(b);
      if (offset === 0) prefix = b.subarray(0, Math.min(4096, b.length));
      offset += b.length;
    }
    const hex = prefix.toString("hex"),
      leading =
        hex.startsWith("504b0304") || hex.startsWith("504b0506")
          ? "zip"
          : hex.startsWith("4d5a")
            ? "pe"
            : hex.startsWith("7f454c46")
              ? "elf"
              : hex.startsWith("1f8b08")
                ? "gzip"
                : [
                      "feedface",
                      "feedfacf",
                      "cefaedfe",
                      "cffaedfe",
                      "cafebabe",
                      "bebafeca",
                    ].some((m) => hex.startsWith(m))
                  ? "mach-o"
                  : "unrecognized";
    ranges.push({
      ...span,
      role: "other",
      sha256: hash.digest("hex"),
      entropy: {
        window_bytes: 4096,
        sampled_bytes: prefix.length,
        shannon_bits: computeBlockEntropy(prefix),
      },
      prefix_hex: prefix.subarray(0, 16).toString("hex"),
      leading_format: leading,
    });
  }
  return {
    artifact,
    format: magic === 0x10b ? "pe32" : "pe32-plus",
    machine: coff.readUInt16LE(4),
    size_of_headers: headers,
    image_end: imageEnd,
    file_size: source.size,
    present: imageEnd < source.size,
    raw_pointer_rounding: { alignment, direction: "down" },
    sections,
    section_coverage: {
      status: sections.length === count ? "complete" : "partial",
      declared: count,
      reported: sections.length,
      offset: input.section_offset,
      limit: input.section_limit,
    },
    security_directory: security,
    ranges,
    header_anomalies: anomalies,
    limitations,
  };
}
