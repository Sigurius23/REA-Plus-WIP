import { z } from "zod";
import { digestSchema } from "../digests.js";
import { localPathStringSchema } from "../localPath.js";
const uint = z.number().int().nonnegative().max(0xffffffff);
const count = z.number().int().nonnegative();
const resource = (value: number, description: string) =>
  z.number().int().positive().default(value).describe(description);
/** Caller resource policies; maxima follow supplied budgets, not hidden format caps. */
export const inspectDevicetreeInputSchema = z.strictObject({
  path: localPathStringSchema,
  max_file_bytes: resource(
    4194304,
    "Carrier-byte admission before reading the stable file; default 4194304. Resource policy, not an FDT format ceiling.",
  ),
  max_nodes: resource(
    8192,
    "Node admission before path/object expansion; default 8192.",
  ),
  max_properties: resource(
    32768,
    "Property admission before value/object expansion; default 32768.",
  ),
  max_depth: resource(
    64,
    "Structural nesting admission; default 64. Flat output and iterative parsing avoid recursive output/stack growth.",
  ),
  max_reservations: resource(
    65536,
    "Memory reservation declaration admission; default 65536. The zero/zero terminator is not a reservation.",
  ),
  max_decoded_bytes: resource(
    33554432,
    "Conservative decoded-representation admission before names, paths, full raw hex, candidate strings/cells/reg tuples, references and summaries expand; default 33554432. This is separate from carrier bytes and transport budgets.",
  ),
});
export type InspectDevicetreeInput = z.infer<
  typeof inspectDevicetreeInputSchema
>;
export const devicetreePropertySchema = z.strictObject({
  name: z.string(),
  offset: uint,
  bytes: uint,
  hex: z.string().regex(/^(?:[0-9a-f]{2})*$/u),
  truncated: z.literal(false),
  derived: z.strictObject({
    confidence: z.literal("derived"),
    strings: z.array(z.string()).nullable(),
    cells: z.array(uint).nullable(),
    reg: z
      .array(
        z.strictObject({
          address: z.string().nullable(),
          size: z.string().nullable(),
        }),
      )
      .nullable(),
  }),
});
export const devicetreeNodeSchema = z.strictObject({
  path: z.string(),
  parent: z.string().nullable(),
  offset: uint,
  properties: z.array(devicetreePropertySchema),
});
export const devicetreeSchema = z.strictObject({
  artifact: z.strictObject({
    path: z.string(),
    sha256: digestSchema,
    bytes: count,
  }),
  header: z.strictObject({
    magic: uint,
    totalsize: uint,
    off_dt_struct: uint,
    off_dt_strings: uint,
    off_mem_rsvmap: uint,
    version: uint,
    last_comp_version: uint,
    boot_cpuid_phys: uint,
    size_dt_strings: uint,
    size_dt_struct: uint.nullable(),
  }),
  reservations: z.array(
    z.strictObject({ offset: uint, address: z.string(), size: z.string() }),
  ),
  nodes: z.array(devicetreeNodeSchema),
  references: z.array(
    z.strictObject({
      source: z.string(),
      property: z.string(),
      phandle: uint,
      target: z.string().nullable(),
      confidence: z.literal("derived"),
      status: z.enum(["resolved", "unresolved", "ambiguous", "invalid"]),
      candidates: z.array(z.string()),
    }),
  ),
  summary: z.strictObject({
    confidence: z.literal("derived"),
    compatible: z.array(z.string()).nullable(),
    model: z.string().nullable(),
    bootargs: z.string().nullable(),
    stdout_path: z.string().nullable(),
    aliases: z.array(
      z.strictObject({ name: z.string(), path: z.string().nullable() }),
    ),
  }),
  carrier_trailing: z.strictObject({ offset: count, bytes: count }).nullable(),
  coverage: z.strictObject({
    status: z
      .literal("complete")
      .describe(
        "All declared FDT structure/reservations/properties were examined. Binding interpretation and runtime hardware are not established.",
      ),
    examined_nodes: count,
    examined_properties: count,
    examined_reservations: count,
  }),
  limitations: z.array(z.string()),
});
export type Devicetree = z.infer<typeof devicetreeSchema>;
