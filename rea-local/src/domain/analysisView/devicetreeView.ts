// Selectively adapted from upstream REA f7849cad3fe3bffb207b4dc30f34394978c20297.
import { z } from "zod";
import { devicetreeSchema, type Devicetree } from "../firmware/devicetree.js";
import { jsonValueSchema } from "../jsonValue.js";
import { err, ok, type Result } from "../result.js";
import type { AnalysisError } from "../analysisErrorBase.js";
import { analysisViewInputError } from "./analysisViewErrors.js";
import {
  completeWithinViewCoverage,
  pageViewCoverage,
  unavailableViewCoverage,
} from "./analysisViewCoverage.js";
import type {
  AnalysisViewParent,
  AnalysisViewRequest,
} from "./analysisView.js";

const uint = z.number().int().nonnegative();
const bounds = {
  offset: uint.default(0),
  limit: z.number().int().positive().default(32),
};
const kind = z.literal("devicetree");
const simpleCollection = <Collection extends string>(collection: Collection) =>
  z.strictObject({ kind, collection: z.literal(collection), ...bounds });
/** Selection rules are structural so they survive advertised JSON Schema conversion. */
export const devicetreeViewRequestSchema = z.discriminatedUnion("collection", [
  z.strictObject({
    kind,
    collection: z.literal("nodes"),
    path: z.string().exactOptional(),
    ...bounds,
  }),
  z.strictObject({
    kind,
    collection: z.literal("properties"),
    path: z.string(),
    ...bounds,
  }),
  simpleCollection("reservations"),
  simpleCollection("references"),
  simpleCollection("aliases"),
  simpleCollection("limitations"),
  z.strictObject({
    kind,
    collection: z.literal("property-bytes"),
    path: z.string(),
    property: z.string(),
    ...bounds,
  }),
  z.strictObject({
    kind,
    collection: z.literal("property-values"),
    path: z.string(),
    property: z.string(),
    facet: z.enum(["strings", "cells", "reg"]),
    ...bounds,
  }),
]);
type DevicetreeViewRequest = z.output<typeof devicetreeViewRequestSchema>;
const propertySchema =
  devicetreeSchema.shape.nodes.element.shape.properties.element;
const index = { source_index: uint };
const valueCounts = z.strictObject({
  confidence: z.literal("derived"),
  string_count: uint.nullable(),
  cell_count: uint.nullable(),
  reg_count: uint.nullable(),
});
const propertyRow = propertySchema
  .pick({ name: true, offset: true, bytes: true, truncated: true })
  .extend({
    ...index,
    derived: valueCounts,
  });
const bytesRow = z.strictObject({
  ...index,
  node_source_index: uint,
  property_source_index: uint,
  property_offset: uint,
  file_offset: uint,
  bytes: uint,
  hex: z.string().regex(/^(?:[0-9a-f]{2})*$/u),
});
const valueRow = z.discriminatedUnion("facet", [
  z.strictObject({ ...index, facet: z.literal("strings"), value: z.string() }),
  z.strictObject({
    ...index,
    facet: z.literal("cells"),
    value: z.number().int().nonnegative().max(0xffffffff),
  }),
  z.strictObject({
    ...index,
    facet: z.literal("reg"),
    value: propertySchema.shape.derived.shape.reg.unwrap().element,
  }),
]);
const limitationRow = z.strictObject({
  ...index,
  collection_index: uint,
  source: z.enum(["evidence", "report"]),
  message: z.string(),
});
export const devicetreeViewItemsSchema = z.union([
  z.array(
    devicetreeSchema.shape.nodes.element
      .omit({ properties: true })
      .extend({ ...index, property_count: uint }),
  ),
  z.array(propertyRow),
  z.array(devicetreeSchema.shape.reservations.element.extend(index)),
  z.array(devicetreeSchema.shape.references.element.extend(index)),
  z.array(devicetreeSchema.shape.summary.shape.aliases.element.extend(index)),
  z.array(bytesRow),
  z.array(valueRow),
  z.array(limitationRow),
]);
const fixedContext = {
  artifact: devicetreeSchema.shape.artifact,
  header: devicetreeSchema.shape.header,
  tree_coverage: devicetreeSchema.shape.coverage,
  carrier_trailing: devicetreeSchema.shape.carrier_trailing,
  node_count: uint,
  property_count: uint,
  reservation_count: uint,
  reference_count: uint,
  reference_status_counts: z.strictObject({
    resolved: uint,
    unresolved: uint,
    ambiguous: uint,
    invalid: uint,
  }),
  alias_count: uint,
  evidence_limitation_count: uint,
  report_limitation_count: uint,
  hardware_state: z.literal("unobserved"),
  binding_specific_semantics: z.literal("unknown"),
  address_translation: z.literal("not-applied"),
  overlay_application: z.literal("not-applied"),
};
/** Fixed-size context; raw properties, summary strings, aliases and warnings stay in retained collections. */
export const devicetreeSummarySchema = z.strictObject(fixedContext);
export const devicetreePageContextSchema = z.strictObject({
  ...fixedContext,
  selected_node_source_index: uint.nullable(),
  selected_property_source_index: uint.nullable(),
});

const invalid = (
  message: string,
  path: readonly (string | number)[] = ["view"],
) =>
  err(
    analysisViewInputError([
      { path: [...path], reason: "invalid_value", message },
    ]),
  );
function context(parent: AnalysisViewParent, report: Devicetree) {
  const statuses = { resolved: 0, unresolved: 0, ambiguous: 0, invalid: 0 };
  for (const reference of report.references) statuses[reference.status]++;
  return {
    artifact: report.artifact,
    header: report.header,
    tree_coverage: report.coverage,
    carrier_trailing: report.carrier_trailing,
    node_count: report.nodes.length,
    property_count: report.coverage.examined_properties,
    reservation_count: report.reservations.length,
    reference_count: report.references.length,
    reference_status_counts: statuses,
    alias_count: report.summary.aliases.length,
    evidence_limitation_count: parent.limitations.length,
    report_limitation_count: report.limitations.length,
    hardware_state: "unobserved" as const,
    binding_specific_semantics: "unknown" as const,
    address_translation: "not-applied" as const,
    overlay_application: "not-applied" as const,
  };
}
function indexedPage<Row extends object>(
  rows: readonly Row[],
  offset: number,
  limit: number,
) {
  return rows
    .slice(offset, offset + limit)
    .map((row, i) => ({ ...row, source_index: offset + i }));
}
function propertyCounts(
  property: Devicetree["nodes"][number]["properties"][number],
) {
  return {
    confidence: "derived" as const,
    string_count: property.derived.strings?.length ?? null,
    cell_count: property.derived.cells?.length ?? null,
    reg_count: property.derived.reg?.length ?? null,
  };
}
type ViewItems = z.output<typeof devicetreeViewItemsSchema>;
type Property = Devicetree["nodes"][number]["properties"][number];
type PropertyView = Extract<DevicetreeViewRequest, { path: string }>;
type PageData = {
  items: ViewItems;
  coverage: ReturnType<typeof pageViewCoverage>;
  nodeIndex: number | null;
  propertyIndex: number | null;
};
function pageData(
  view: DevicetreeViewRequest,
  items: ViewItems,
  total: number,
  selection = {
    nodeIndex: null as number | null,
    propertyIndex: null as number | null,
  },
): PageData {
  return {
    items,
    coverage: pageViewCoverage(view.offset, items.length, total),
    ...selection,
  };
}
function sharedContext(parent: AnalysisViewParent, report: Devicetree) {
  return {
    parent_evidence_id: parent.evidenceId,
    parent_operation: "inspect_devicetree" as const,
    parent_digest: parent.evidenceId.slice(3),
    artifact: { path: report.artifact.path, sha256: report.artifact.sha256 },
    source_provider: parent.provider ?? null,
    source_analysis_profile_digest: parent.analysisProfile?.digest ?? null,
    source_parameters: jsonValueSchema.parse(parent.parameters ?? null),
    limitations: [
      "Complete source/report qualifications remain in the authenticated parent; page the devicetree limitations collection to inspect every message in original order.",
    ],
    unknowns: [
      "Binding-specific references and bus address translation are not established.",
      "Overlays are not applied, and actual hardware, driver binding and runtime state remain unobserved.",
    ],
  };
}
/** Project authenticated retained facts; no filesystem read or devicetree parsing is repeated here. */
export function projectDevicetreeView(
  parent: AnalysisViewParent,
  report: Devicetree,
  view: AnalysisViewRequest | DevicetreeViewRequest,
) {
  if (
    parent.operation !== "inspect_devicetree" ||
    (view.kind !== "summary" && view.kind !== "devicetree")
  )
    return invalid(
      "Devicetree Evidence supports summary and devicetree views.",
    );
  const shared = sharedContext(parent, report);
  const fixed = context(parent, report);
  if (view.kind === "summary") {
    const count =
      fixed.node_count +
      fixed.property_count +
      fixed.reservation_count +
      fixed.reference_count +
      fixed.alias_count;
    return ok({
      ...shared,
      kind: "summary" as const,
      view,
      summary: fixed,
      coverage: completeWithinViewCoverage(count, count),
    });
  }
  const selected = selectCollection(parent, report, view);
  if (!selected.ok) return selected;
  const { items, coverage, nodeIndex, propertyIndex } = selected.value;
  return ok({
    ...shared,
    kind: "devicetree" as const,
    view,
    devicetree: {
      ...fixed,
      selected_node_source_index: nodeIndex,
      selected_property_source_index: propertyIndex,
    },
    items,
    coverage,
  });
}
function selectCollection(
  parent: AnalysisViewParent,
  report: Devicetree,
  view: DevicetreeViewRequest,
): Result<PageData, AnalysisError> {
  switch (view.collection) {
    case "nodes":
      return ok(selectNodes(report, view));
    case "reservations":
      return ok(
        pageData(
          view,
          indexedPage(report.reservations, view.offset, view.limit),
          report.reservations.length,
        ),
      );
    case "references":
      return ok(
        pageData(
          view,
          indexedPage(report.references, view.offset, view.limit),
          report.references.length,
        ),
      );
    case "aliases":
      return ok(
        pageData(
          view,
          indexedPage(report.summary.aliases, view.offset, view.limit),
          report.summary.aliases.length,
        ),
      );
    case "limitations":
      return ok(selectLimitations(parent, report, view));
    default:
      return selectPropertyCollection(report, view);
  }
}
function selectNodes(
  report: Devicetree,
  view: Extract<DevicetreeViewRequest, { collection: "nodes" }>,
): PageData {
  const nodeIndex =
    view.path === undefined
      ? null
      : report.nodes.findIndex((n) => n.path === view.path);
  const node = nodeIndex === null ? undefined : report.nodes[nodeIndex];
  const selected =
    view.path === undefined
      ? report.nodes.slice(view.offset, view.offset + view.limit)
      : node !== undefined && view.offset === 0
        ? [node]
        : [];
  const items = selected.map((n, i) => ({
    path: n.path,
    parent: n.parent,
    offset: n.offset,
    property_count: n.properties.length,
    source_index: nodeIndex === null ? view.offset + i : nodeIndex,
  }));
  const total =
    nodeIndex === null ? report.nodes.length : node === undefined ? 0 : 1;
  return pageData(view, items, total, {
    nodeIndex: nodeIndex === -1 ? null : nodeIndex,
    propertyIndex: null,
  });
}
function selectLimitations(
  parent: AnalysisViewParent,
  report: Devicetree,
  view: Extract<DevicetreeViewRequest, { collection: "limitations" }>,
): PageData {
  const total = parent.limitations.length + report.limitations.length;
  const rows: z.output<typeof limitationRow>[] = [];
  const end = Math.min(total, view.offset + view.limit);
  for (let i = view.offset; i < end; i++) {
    const fromEvidence = i < parent.limitations.length;
    const index = fromEvidence ? i : i - parent.limitations.length;
    rows.push({
      source_index: index,
      collection_index: i,
      source: fromEvidence ? "evidence" : "report",
      message: (fromEvidence ? parent.limitations : report.limitations)[index]!,
    });
  }
  return pageData(view, rows, total);
}
function selectPropertyCollection(
  report: Devicetree,
  view: PropertyView,
): Result<PageData, AnalysisError> {
  const nodeIndex = report.nodes.findIndex((n) => n.path === view.path);
  const node = report.nodes[nodeIndex];
  if (node === undefined)
    return invalid(
      "The exact selected node path is absent from this Evidence.",
      ["view", "path"],
    );
  if (view.collection === "properties") {
    const rows = node.properties
      .slice(view.offset, view.offset + view.limit)
      .map((p, i) => ({
        name: p.name,
        offset: p.offset,
        bytes: p.bytes,
        truncated: p.truncated,
        source_index: view.offset + i,
        derived: propertyCounts(p),
      }));
    return ok(
      pageData(view, rows, node.properties.length, {
        nodeIndex,
        propertyIndex: null,
      }),
    );
  }
  const propertyIndex = node.properties.findIndex(
    (p) => p.name === view.property,
  );
  const property = node.properties[propertyIndex];
  if (property === undefined)
    return invalid(
      "The exact selected property name is absent from this node.",
      ["view", "property"],
    );
  return view.collection === "property-bytes"
    ? selectPropertyBytes(property, view, nodeIndex, propertyIndex)
    : ok(selectPropertyValues(property, view, nodeIndex, propertyIndex));
}
function selectPropertyBytes(
  property: Property,
  view: Extract<DevicetreeViewRequest, { collection: "property-bytes" }>,
  nodeIndex: number,
  propertyIndex: number,
): Result<PageData, AnalysisError> {
  if (property.truncated || property.hex.length !== property.bytes * 2)
    return invalid(
      "The retained property does not contain its complete declared raw bytes.",
      [
        "source",
        "normalized_result",
        "nodes",
        nodeIndex,
        "properties",
        propertyIndex,
        "hex",
      ],
    );
  const start = Math.min(view.offset, property.bytes);
  const length = Math.min(view.limit, property.bytes - start);
  const rows =
    length === 0
      ? []
      : [
          {
            source_index: start,
            node_source_index: nodeIndex,
            property_source_index: propertyIndex,
            property_offset: start,
            file_offset: property.offset + start,
            bytes: length,
            hex: property.hex.slice(start * 2, (start + length) * 2),
          },
        ];
  return ok({
    ...pageData(view, rows, property.bytes, { nodeIndex, propertyIndex }),
    coverage: pageViewCoverage(view.offset, length, property.bytes),
  });
}
function selectPropertyValues(
  property: Property,
  view: Extract<DevicetreeViewRequest, { collection: "property-values" }>,
  nodeIndex: number,
  propertyIndex: number,
): PageData {
  const values = property.derived[view.facet];
  if (values === null)
    return {
      ...pageData(view, [], 0, { nodeIndex, propertyIndex }),
      coverage: unavailableViewCoverage(),
    };
  const bounds = [view.offset, view.offset + view.limit] as const;
  const indices = (i: number) => ({ source_index: view.offset + i });
  let items: ViewItems;
  switch (view.facet) {
    case "strings":
      items = property.derived.strings!.slice(...bounds).map((value, i) => ({
        ...indices(i),
        facet: "strings" as const,
        value,
      }));
      break;
    case "cells":
      items = property.derived.cells!.slice(...bounds).map((value, i) => ({
        ...indices(i),
        facet: "cells" as const,
        value,
      }));
      break;
    case "reg":
      items = property.derived.reg!.slice(...bounds).map((value, i) => ({
        ...indices(i),
        facet: "reg" as const,
        value,
      }));
      break;
  }
  return pageData(view, items, values.length, { nodeIndex, propertyIndex });
}
