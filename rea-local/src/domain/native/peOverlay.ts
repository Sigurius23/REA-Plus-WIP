import { z } from "zod";
import { digestSchema } from "../digests.js";
import { localPathStringSchema } from "../localPath.js";
const count = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const uint = count.max(0xffffffff);
/** Source admission is streamed; PE dwords do not cap container coordinates. */
export const inspectPeOverlayInputSchema = z.strictObject({
  path: localPathStringSchema,
  max_file_bytes: count.min(1).default(67108864),
  section_offset: count.default(0),
  section_limit: count.max(65535).default(96),
});
export type InspectPeOverlayInput = z.infer<typeof inspectPeOverlayInputSchema>;
const section = z.strictObject({
  index: count.max(65534),
  name: z.string().max(8),
  name_hex: z.string().regex(/^[0-9a-f]{16}$/u),
  pointer_to_raw_data: uint,
  rounded_pointer_to_raw_data: uint,
  size_of_raw_data: uint,
  characteristics: uint,
  raw_pointer_rounded: z.boolean(),
  extends_image: z.boolean(),
});
const span = { offset: count, size: count.min(1) };
const security = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("absent") }),
  z.strictObject({ status: z.literal("table"), ...span }),
  z.strictObject({
    status: z.literal("malformed"),
    offset: count,
    size: count,
    defect: z.enum([
      "empty-or-in-headers",
      "unaligned",
      "invalid-size",
      "outside-artifact",
    ]),
  }),
]);
/** All spans are half-open original file coordinates; table means directory admission only. */
export const peOverlaySchema = z
  .strictObject({
    artifact: z.strictObject({
      path: localPathStringSchema,
      sha256: digestSchema,
      bytes: count,
    }),
    format: z.enum(["pe32", "pe32-plus"]),
    machine: uint,
    size_of_headers: uint,
    image_end: count,
    file_size: count,
    present: z.boolean(),
    raw_pointer_rounding: z.strictObject({
      alignment: z.union([z.literal(1), z.literal(512)]),
      direction: z.literal("down"),
    }),
    sections: z.array(section),
    section_coverage: z.strictObject({
      status: z.enum(["complete", "partial"]),
      declared: count.max(65535),
      reported: count.max(65535),
      offset: count,
      limit: count.max(65535),
    }),
    security_directory: security,
    ranges: z
      .array(
        z.discriminatedUnion("role", [
          z.strictObject({ role: z.literal("certificate_table"), ...span }),
          z.strictObject({
            role: z.literal("other"),
            ...span,
            sha256: digestSchema,
            entropy: z.strictObject({
              window_bytes: z.literal(4096),
              sampled_bytes: count.min(1).max(4096),
              shannon_bits: z.number().min(0).max(8),
            }),
            prefix_hex: z.string().regex(/^(?:[0-9a-f]{2}){1,16}$/u),
            leading_format: z.enum([
              "zip",
              "pe",
              "elf",
              "mach-o",
              "gzip",
              "unrecognized",
            ]),
          }),
        ]),
      )
      .max(3),
    header_anomalies: z.array(
      z.strictObject({
        kind: z.literal("directory-count-exceeds-header"),
        declared_count: uint,
        available_count: count,
        field_offset: count,
      }),
    ),
    limitations: z.array(z.string()),
  })
  .refine((r) => {
    const c = r.section_coverage;
    if (
      r.file_size !== r.artifact.bytes ||
      r.image_end > r.file_size ||
      r.size_of_headers > r.image_end ||
      r.present !== r.image_end < r.file_size ||
      c.reported !== r.sections.length ||
      c.reported !== Math.min(c.limit, Math.max(0, c.declared - c.offset)) ||
      c.status !== (c.reported === c.declared ? "complete" : "partial")
    )
      return false;
    const security = r.security_directory;
    if (security.status !== "absent") {
      const { offset, size } = security;
      const defect =
        size === 0 || offset < r.size_of_headers
          ? "empty-or-in-headers"
          : offset % 8 !== 0
            ? "unaligned"
            : offset > r.file_size - size
              ? "outside-artifact"
              : size < 8 || size % 8 !== 0
                ? "invalid-size"
                : undefined;
      if (
        (security.status === "table" && defect !== undefined) ||
        (security.status === "malformed" && security.defect !== defect)
      )
        return false;
    }
    const separated =
      security.status === "table" && security.offset >= r.image_end;
    if (
      r.ranges.filter((s) => s.role === "certificate_table").length !==
      (separated ? 1 : 0)
    )
      return false;
    if (
      c.status === "complete" &&
      Math.max(
        r.size_of_headers,
        ...r.sections
          .filter((s) => s.extends_image)
          .map((s) => s.pointer_to_raw_data + s.size_of_raw_data),
      ) !== r.image_end
    )
      return false;
    let end = r.image_end;
    for (const [index, s] of r.sections.entries()) {
      const extendsImage =
        s.size_of_raw_data > 0 &&
        ((s.characteristics & 0x80) === 0 || (s.characteristics & 0x60) !== 0);
      const rounded =
        s.pointer_to_raw_data -
        (s.pointer_to_raw_data % r.raw_pointer_rounding.alignment);
      if (
        s.index !== c.offset + index ||
        s.extends_image !== extendsImage ||
        s.rounded_pointer_to_raw_data !== rounded ||
        s.raw_pointer_rounded !== (rounded !== s.pointer_to_raw_data) ||
        (extendsImage &&
          s.pointer_to_raw_data + s.size_of_raw_data > r.image_end)
      )
        return false;
    }
    for (const range of r.ranges) {
      if (range.offset !== end || range.size > r.file_size - end) return false;
      if (
        range.role === "certificate_table" &&
        (r.security_directory.status !== "table" ||
          r.security_directory.offset !== range.offset ||
          r.security_directory.size !== range.size)
      )
        return false;
      if (
        range.role === "other" &&
        (range.entropy.sampled_bytes !== Math.min(4096, range.size) ||
          range.prefix_hex.length !== Math.min(16, range.size) * 2)
      )
        return false;
      end += range.size;
    }
    return end === r.file_size;
  }, "PE overlay coverage or source coordinates are inconsistent");
export type PeOverlay = z.infer<typeof peOverlaySchema>;
/** The provider and service each fence source identity and caller page at their boundary. */
export const peOverlayMatchesSelection = (
  r: PeOverlay,
  i: InspectPeOverlayInput,
): boolean =>
  r.artifact.path === i.path &&
  r.artifact.bytes <= i.max_file_bytes &&
  r.section_coverage.offset === i.section_offset &&
  r.section_coverage.limit === i.section_limit;
