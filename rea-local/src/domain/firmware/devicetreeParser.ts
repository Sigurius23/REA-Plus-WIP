// Selectively adapted from upstream REA f7849cad3fe3bffb207b4dc30f34394978c20297.
// DTSpec v0.4: https://github.com/devicetree-org/devicetree-specification/tree/v0.4
import { err, ok, type Result } from "../result.js";
import type { RegionDecodeFailure } from "./regionDecoder.js";
import {
  parseFdtStructure,
  FdtStructureFailure,
  type FdtStructureLimit,
} from "./fdtStructure.js";
import type { Devicetree, InspectDevicetreeInput } from "./devicetree.js";

type Property = Devicetree["nodes"][number]["properties"][number];
export type DevicetreeLimit = Exclude<keyof InspectDevicetreeInput, "path">;
export interface DevicetreeFailure extends RegionDecodeFailure {
  readonly limit?: { readonly name: DevicetreeLimit; readonly maximum: number };
}
const LIMITS = new Set<DevicetreeLimit>([
  "max_file_bytes",
  "max_nodes",
  "max_properties",
  "max_depth",
  "max_reservations",
  "max_decoded_bytes",
]);
export const devicetreeLimitOf = (
  failure: unknown,
): { limit: DevicetreeLimit; maximum: number } | undefined => {
  if (
    failure === null ||
    typeof failure !== "object" ||
    !("kind" in failure) ||
    failure.kind !== "limit" ||
    !("limit" in failure)
  )
    return undefined;
  const limit = failure.limit;
  if (
    limit === null ||
    typeof limit !== "object" ||
    !("name" in limit) ||
    !("maximum" in limit) ||
    typeof limit.name !== "string" ||
    !LIMITS.has(limit.name as DevicetreeLimit) ||
    typeof limit.maximum !== "number" ||
    !Number.isSafeInteger(limit.maximum) ||
    limit.maximum < 1
  )
    return undefined;
  return { limit: limit.name as DevicetreeLimit, maximum: limit.maximum };
};
class DevicetreeParseFailure extends Error {
  constructor(readonly failure: DevicetreeFailure) {
    super(failure.message);
  }
}
const CELL_PROPERTIES = new Set([
  "phandle",
  "linux,phandle",
  "#address-cells",
  "#size-cells",
  "interrupt-parent",
  "remote-endpoint",
  "msi-parent",
]);
const REFERENCE_PROPERTIES = new Set([
  "interrupt-parent",
  "remote-endpoint",
  "msi-parent",
]);
const hex = (n: bigint) => `0x${n.toString(16)}`;
/** Complete declared FDT structure, with explicitly derived, binding-independent candidates. */
export function parseDevicetree(
  bytes: Buffer,
  artifact: Devicetree["artifact"],
  input: InspectDevicetreeInput,
  signal?: AbortSignal,
): Result<Devicetree, DevicetreeFailure> {
  try {
    signal?.throwIfAborted();
    for (const key of LIMITS)
      if (!Number.isSafeInteger(input[key]) || input[key] < 1)
        return err({
          kind: "format",
          message: `${key} must be a positive safe integer`,
        });
    const limit = (name: DevicetreeLimit): never => {
      throw new DevicetreeParseFailure({
        kind: "limit",
        boundary: name === "max_file_bytes" ? "file-size" : "capacity",
        message: `Devicetree exceeds ${name}=${String(input[name])}; increase that caller limit within available resources. Repeating unchanged limits reproduces the refusal.`,
        limit: { name, maximum: input[name] },
      });
    };
    if (bytes.length > input.max_file_bytes) limit("max_file_bytes");
    if (artifact.bytes !== bytes.length)
      return err({
        kind: "format",
        message:
          "Devicetree artifact byte count differs from the supplied snapshot",
      });
    if (bytes.length >= 4 && bytes.readUInt32BE(0) !== 0xd00dfeed)
      return err({
        kind: "unsupported",
        message: "Not a flattened devicetree blob",
      });
    let used = 0;
    const admit = (size: number) => {
      if (
        !Number.isSafeInteger(size) ||
        size < 0 ||
        size > input.max_decoded_bytes - used
      )
        limit("max_decoded_bytes");
      used += size;
    };
    admit(4096 + artifact.path.length * 8);
    const structuralLimits: Record<FdtStructureLimit, DevicetreeLimit> = {
      nodes: "max_nodes",
      properties: "max_properties",
      depth: "max_depth",
      reservations: "max_reservations",
    };
    const tree = parseFdtStructure(
      bytes,
      {
        maxNodes: input.max_nodes,
        maxProperties: input.max_properties,
        maxDepth: input.max_depth,
        maxReservations: input.max_reservations,
        charge: (size) => admit(size * 4),
        limit: (kind) => limit(structuralLimits[kind]),
      },
      signal === undefined ? {} : { signal },
    );
    const u32 = (at: number) => bytes.readUInt32BE(at);
    const header: Devicetree["header"] = {
      magic: u32(0),
      totalsize: u32(4),
      off_dt_struct: u32(8),
      off_dt_strings: u32(12),
      off_mem_rsvmap: u32(16),
      version: u32(20),
      last_comp_version: u32(24),
      boot_cpuid_phys: u32(28),
      size_dt_strings: u32(32),
      size_dt_struct: tree.version === 17 ? u32(36) : null,
    };
    const limitations = [
      "Coverage describes the complete declared FDT structure, not hardware presence, enabled devices, runtime settings or complete binding semantics. No device access or code execution occurs.",
      "Property hex is complete. Strings are lossless NUL-separated UTF-8 candidates, not an inferred binding type; cells/reg tuples are derived only for the supported standard/profile fields. Alias and stdout-path summary strings preserve declarations without resolving aliases or validating target existence.",
      "reg values use immediate-parent cell counts or DTSpec defaults 2/1, in the declared parent bus address space. ranges/dma-ranges translation, binding-specific arrays and overlays are not applied.",
      "Single-cell references cover interrupt-parent, remote-endpoint and msi-parent only. Standard phandle controls identity; legacy linux,phandle is fallback only when standard phandle is absent. Conflicts block resolution conservatively. Handles 0 and 0xffffffff are excluded by this explicit libfdt-compatible reference profile.",
    ];
    const warn = (message: string) => {
      admit(256 + message.length * 8);
      limitations.push(message);
    };
    const reservations: Devicetree["reservations"] = [];
    for (let i = 0; i < tree.reservationCount; i++) {
      signal?.throwIfAborted();
      admit(512);
      const offset = header.off_mem_rsvmap + i * 16;
      reservations.push({
        offset,
        address: hex(bytes.readBigUInt64BE(offset)),
        size: hex(bytes.readBigUInt64BE(offset + 8)),
      });
    }
    const nodes: Devicetree["nodes"] = [];
    const properties = new Map<string, Map<string, Property>>();
    const strings = (raw: Buffer): string[] | null => {
      if (raw.length === 0 || raw.at(-1) !== 0) return null;
      let count = 0;
      for (let i = 0; i < raw.length; i++) {
        if (i % 8192 === 0) signal?.throwIfAborted();
        if (raw[i] === 0) count++;
      }
      admit(raw.length * 8 + count * 96);
      try {
        const value = new TextDecoder("utf-8", {
          fatal: true,
          ignoreBOM: true,
        }).decode(raw.subarray(0, -1));
        for (const c of value) {
          const n = c.codePointAt(0)!;
          if (
            (n < 32 && n !== 0 && n !== 9 && n !== 10 && n !== 13) ||
            n === 127
          )
            return null;
        }
        return value.split("\0");
      } catch {
        return null;
      }
    };
    for (const source of tree.nodes) {
      signal?.throwIfAborted();
      admit(512 + source.path.length * 8);
      const output: Devicetree["nodes"][number] = {
        path: source.path,
        parent: source.parent,
        offset: source.offset,
        properties: [],
      };
      const map = new Map<string, Property>();
      properties.set(source.path, map);
      for (const field of source.properties.values()) {
        signal?.throwIfAborted();
        const raw = bytes.subarray(field.offset, field.offset + field.length);
        admit(1024 + field.name.length * 8 + field.length * 8);
        let cells: number[] | null = null;
        if (CELL_PROPERTIES.has(field.name) && field.length === 4) {
          admit(128);
          cells = [u32(field.offset)];
        }
        const property: Property = {
          name: field.name,
          offset: field.offset,
          bytes: field.length,
          hex: raw.toString("hex"),
          truncated: false,
          derived: {
            confidence: "derived",
            strings: strings(raw),
            cells,
            reg: null,
          },
        };
        output.properties.push(property);
        map.set(field.name, property);
      }
      nodes.push(output);
    }
    const prop = (path: string, name: string) =>
      properties.get(path)?.get(name);
    const single = (path: string, name: string) => {
      const value = prop(path, name)?.derived.strings;
      return value?.length === 1 ? (value[0] ?? null) : null;
    };
    interface Identity {
      paths: string[];
      blocked: boolean;
      cost: number;
    }
    const handles = new Map<number, Identity>();
    for (const node of nodes) {
      signal?.throwIfAborted();
      const standard = prop(node.path, "phandle"),
        legacy = prop(node.path, "linux,phandle");
      const selected = standard ?? legacy;
      const handle = selected?.derived.cells?.[0];
      const legacyHandle = legacy?.derived.cells?.[0];
      const conflict =
        standard !== undefined &&
        legacy !== undefined &&
        (standard.derived.cells?.[0] !== legacyHandle ||
          standard.derived.cells === null ||
          legacy.derived.cells === null);
      if (conflict)
        warn(
          `Conflicting or malformed standard/legacy phandle declarations at ${node.path}; this node's standard identity is not resolved and the legacy value is not promoted to fallback.`,
        );
      if (selected !== undefined && handle === undefined)
        warn(
          `The selected phandle declaration at ${node.path} is not one cell; no identity or legacy fallback is inferred.`,
        );
      if (handle !== undefined && handle !== 0 && handle !== 0xffffffff) {
        admit(256 + node.path.length * 8);
        const known = handles.get(handle);
        if (known) {
          known.paths.push(node.path);
          known.blocked = true;
          known.cost += node.path.length * 8 + 64;
        } else
          handles.set(handle, {
            paths: [node.path],
            blocked: conflict,
            cost: node.path.length * 8 + 64,
          });
      } else if (handle === 0 || handle === 0xffffffff)
        warn(
          `Phandle ${hex(BigInt(handle))} at ${node.path} is excluded by the libfdt-compatible reference profile.`,
        );
      const reg = prop(node.path, "reg");
      if (!reg || node.parent === null) continue;
      const count = (name: string, fallback: number) => {
        const p = prop(node.parent!, name);
        return p === undefined ? fallback : p.derived.cells?.[0];
      };
      const addresses = count("#address-cells", 2),
        sizes = count("#size-cells", 1);
      if (addresses === undefined || sizes === undefined) {
        warn(
          `reg at ${node.path} has malformed immediate-parent cell counts; raw bytes remain available.`,
        );
        continue;
      }
      const tupleBytes = (addresses + sizes) * 4;
      if (tupleBytes === 0) {
        warn(
          `reg at ${node.path} has zero-width tuples; their cardinality is unknown even for an empty value, so no tuples are inferred.`,
        );
        continue;
      }
      if (reg.bytes % tupleBytes !== 0) {
        warn(
          `reg at ${node.path} does not contain whole immediate-parent-sized tuples; no partial tuple is inferred.`,
        );
        continue;
      }
      admit(reg.bytes * 8 + (reg.bytes / tupleBytes) * 256);
      const readCells = (at: number, n: number): string | null => {
        if (n === 0) return null;
        const value = bytes
          .subarray(at, at + n * 4)
          .toString("hex")
          .replace(/^0+/u, "");
        return `0x${value || "0"}`;
      };
      const tuples: NonNullable<Property["derived"]["reg"]> = [];
      for (let at = reg.offset; at < reg.offset + reg.bytes; at += tupleBytes) {
        signal?.throwIfAborted();
        tuples.push({
          address: readCells(at, addresses),
          size: readCells(at + addresses * 4, sizes),
        });
      }
      reg.derived.reg = tuples;
    }
    const references: Devicetree["references"] = [];
    for (const node of nodes)
      for (const property of node.properties) {
        signal?.throwIfAborted();
        if (!REFERENCE_PROPERTIES.has(property.name)) continue;
        const value = property.derived.cells?.[0];
        if (value === undefined) {
          warn(
            `Reference ${property.name} at ${node.path} is not one cell; its target remains unknown.`,
          );
          continue;
        }
        const identity = handles.get(value);
        const invalid = value === 0 || value === 0xffffffff;
        admit(
          512 +
            (node.path.length + property.name.length) * 8 +
            (identity?.cost ?? 0),
        );
        const candidates = identity?.paths.slice() ?? [];
        const status: Devicetree["references"][number]["status"] = invalid
          ? "invalid"
          : identity === undefined
            ? "unresolved"
            : identity.blocked || candidates.length !== 1
              ? "ambiguous"
              : "resolved";
        references.push({
          source: node.path,
          property: property.name,
          phandle: value,
          target: status === "resolved" ? (candidates[0] ?? null) : null,
          confidence: "derived",
          status,
          candidates,
        });
      }
    const aliases: Devicetree["summary"]["aliases"] = [];
    const compatible = prop("/", "compatible")?.derived.strings ?? null;
    const model = single("/", "model"),
      bootargs = single("/chosen", "bootargs"),
      stdout = single("/chosen", "stdout-path");
    admit(
      512 +
        (compatible?.reduce((n, s) => n + s.length * 8 + 64, 0) ?? 0) +
        (model?.length ?? 0) * 8 +
        (bootargs?.length ?? 0) * 8 +
        (stdout?.length ?? 0) * 8,
    );
    for (const property of properties.get("/aliases")?.values() ?? []) {
      signal?.throwIfAborted();
      const path = single("/aliases", property.name);
      admit(256 + property.name.length * 8 + (path?.length ?? 0) * 8);
      aliases.push({ name: property.name, path });
    }
    const trailing =
      tree.totalsize < bytes.length
        ? { offset: tree.totalsize, bytes: bytes.length - tree.totalsize }
        : null;
    if (trailing !== null)
      warn(
        `The carrier has ${String(trailing.bytes)} bytes beyond declared totalsize; these bytes are not interpreted as devicetree data.`,
      );
    return ok({
      artifact,
      header,
      reservations,
      nodes,
      references,
      summary: {
        confidence: "derived",
        compatible,
        model,
        bootargs,
        stdout_path: stdout,
        aliases,
      },
      carrier_trailing: trailing,
      coverage: {
        status: "complete",
        examined_nodes: nodes.length,
        examined_properties: tree.propertyCount,
        examined_reservations: reservations.length,
      },
      limitations,
    });
  } catch (cause) {
    if (cause instanceof DevicetreeParseFailure) return err(cause.failure);
    if (cause instanceof FdtStructureFailure) return err(cause.failure);
    throw cause;
  }
}
