import { expect, it } from "vitest";
import { z } from "zod";
import { createAnalysisProfile } from "../analysisProfile.js";
import { devicetreeSchema, type Devicetree } from "../firmware/devicetree.js";
import {
  analysisViewRequestSchema,
  analysisViewResultSchema,
  projectAnalysisView,
  type AnalysisViewParent,
} from "./analysisView.js";
import {
  devicetreePageContextSchema,
  devicetreeSummarySchema,
  devicetreeViewItemsSchema,
  devicetreeViewRequestSchema,
  projectDevicetreeView,
} from "./devicetreeView.js";

const digest = "a".repeat(64);
const provider = { id: "firmware", name: "Firmware", version: "test" };
const property = (
  name: string,
  bytes = Buffer.from([0, 0, 0, 7]),
): Devicetree["nodes"][number]["properties"][number] => ({
  name,
  offset: 128,
  bytes: bytes.length,
  hex: bytes.toString("hex"),
  truncated: false,
  derived: { confidence: "derived", strings: null, cells: null, reg: null },
});
function fixture(): Devicetree {
  const blob = property(
    "blob",
    Buffer.from(Array.from({ length: 600 }, (_, i) => i % 256)),
  );
  blob.derived = {
    confidence: "derived",
    strings: ["zero", "one", "two"],
    cells: [0, 7, 0xffffffff],
    reg: [
      { address: "0x10", size: "0x20" },
      { address: null, size: "0x40" },
    ],
  };
  return devicetreeSchema.parse({
    artifact: { path: "/firmware/device.dtb", sha256: digest, bytes: 2048 },
    header: {
      magic: 0xd00dfeed,
      totalsize: 2000,
      off_dt_struct: 64,
      off_dt_strings: 1600,
      off_mem_rsvmap: 40,
      version: 17,
      last_comp_version: 16,
      boot_cpuid_phys: 0,
      size_dt_strings: 400,
      size_dt_struct: 1536,
    },
    nodes: [
      {
        path: "/",
        parent: null,
        offset: 64,
        properties: [property("compatible")],
      },
      { path: "/soc", parent: "/", offset: 88, properties: [] },
      {
        path: "/soc/device@0",
        parent: "/soc",
        offset: 100,
        properties: [
          property("unknown"),
          blob,
          {
            ...property("empty"),
            derived: {
              confidence: "derived",
              strings: [],
              cells: [],
              reg: [],
            },
          },
        ],
      },
    ],
    reservations: [
      { offset: 40, address: "0x1000", size: "0x100" },
      { offset: 56, address: "0x2000", size: "0x80" },
    ],
    references: [
      {
        source: "/soc/device@0",
        property: "remote-endpoint",
        phandle: 7,
        target: "/soc",
        confidence: "derived",
        status: "resolved",
        candidates: ["/soc"],
      },
      {
        source: "/soc/device@0",
        property: "msi-parent",
        phandle: 8,
        target: null,
        confidence: "derived",
        status: "ambiguous",
        candidates: ["/a", "/b"],
      },
    ],
    summary: {
      confidence: "derived",
      compatible: ["example,device"],
      model: "Example",
      bootargs: "quiet",
      stdout_path: "serial0:115200",
      aliases: [
        { name: "serial0", path: "/soc/device@0" },
        { name: "missing", path: null },
      ],
    },
    carrier_trailing: { offset: 2000, bytes: 48 },
    coverage: {
      status: "complete",
      examined_nodes: 3,
      examined_properties: 4,
      examined_reservations: 2,
    },
    limitations: ["duplicate warning", "report-only warning"],
  });
}
function parent(report: Devicetree): AnalysisViewParent {
  return {
    evidenceId: `ev_${digest}`,
    operation: "inspect_devicetree",
    normalizedResult: report,
    provider,
    analysisProfile: createAnalysisProfile(provider, { profile: "dtb-v1" }),
    parameters: { max_nodes: 8192, path: report.artifact.path },
    limitations: ["evidence-only warning", "duplicate warning"],
    artifact: { path: report.artifact.path, sha256: report.artifact.sha256 },
  };
}
function project(
  report: Devicetree,
  request: unknown,
  source = parent(report),
) {
  const view =
    typeof request === "object" &&
    request !== null &&
    "kind" in request &&
    request.kind === "summary"
      ? { kind: "summary" as const }
      : devicetreeViewRequestSchema.parse(request);
  const result = projectDevicetreeView(source, report, view);
  if (!result.ok) throw result.error;
  return result.value;
}
function page(
  report: Devicetree,
  request: Record<string, unknown>,
  source = parent(report),
) {
  const result = project(report, { kind: "devicetree", ...request }, source);
  if (result.kind !== "devicetree") throw Error("Expected a devicetree page");
  expect(devicetreePageContextSchema.safeParse(result.devicetree).success).toBe(
    true,
  );
  expect(devicetreeViewItemsSchema.safeParse(result.items).success).toBe(true);
  return result;
}

it("advertises required exact selectors structurally and allows caller-sized pages", () => {
  const schema = z.toJSONSchema(devicetreeViewRequestSchema);
  const alternatives = schema.oneOf ?? schema.anyOf;
  expect(alternatives).toBeDefined();
  const objects = alternatives as {
    properties: Record<string, { const?: string; maximum?: number }>;
    required: string[];
  }[];
  const properties = objects.find(
    (o) => o.properties.collection?.const === "properties",
  );
  const bytes = objects.find(
    (o) => o.properties.collection?.const === "property-bytes",
  );
  const values = objects.find(
    (o) => o.properties.collection?.const === "property-values",
  );
  expect(properties?.required).toContain("path");
  expect(bytes?.required).toEqual(expect.arrayContaining(["path", "property"]));
  expect(values?.required).toEqual(
    expect.arrayContaining(["path", "property", "facet"]),
  );
  expect(
    devicetreeViewRequestSchema.safeParse({
      kind: "devicetree",
      collection: "properties",
    }).success,
  ).toBe(false);
  expect(
    devicetreeViewRequestSchema.safeParse({
      kind: "devicetree",
      collection: "reservations",
      path: "/",
    }).success,
  ).toBe(false);
  expect(
    devicetreeViewRequestSchema.parse({
      kind: "devicetree",
      collection: "nodes",
      limit: 1_000_000,
    }).limit,
  ).toBe(1_000_000);
});

it("keeps summary fixed while authenticating provenance and qualifying structural completeness", () => {
  const report = fixture();
  const large = "private-unbounded-value".repeat(10000);
  report.summary.compatible = [large];
  report.summary.model = large;
  report.summary.bootargs = large;
  report.summary.stdout_path = large;
  report.summary.aliases = Array.from({ length: 500 }, () => ({
    name: large,
    path: large,
  }));
  report.limitations = [large];
  const source = { ...parent(report), limitations: [large] };
  const result = project(report, { kind: "summary" }, source);
  expect(result.kind).toBe("summary");
  if (result.kind !== "summary") throw Error("summary expected");
  expect(devicetreeSummarySchema.safeParse(result.summary).success).toBe(true);
  expect(result).toMatchObject({
    parent_evidence_id: source.evidenceId,
    parent_digest: digest,
    source_provider: provider,
    source_analysis_profile_digest: source.analysisProfile!.digest,
    source_parameters: source.parameters,
    artifact: { path: report.artifact.path, sha256: digest },
    summary: {
      node_count: 3,
      property_count: 4,
      reference_count: 2,
      alias_count: 500,
      reference_status_counts: {
        resolved: 1,
        unresolved: 0,
        ambiguous: 1,
        invalid: 0,
      },
      evidence_limitation_count: 1,
      report_limitation_count: 1,
      hardware_state: "unobserved",
      binding_specific_semantics: "unknown",
      address_translation: "not-applied",
      overlay_application: "not-applied",
    },
    coverage: { status: "complete-within-view" },
  });
  expect(JSON.stringify(result)).not.toContain(large);
  expect(JSON.stringify(result).length).toBeLessThan(6000);
  expect(result.unknowns.join(" ")).toContain(
    "runtime state remain unobserved",
  );
  expect(result.limitations.join(" ")).toContain("limitations collection");
});

it("preserves original node and property indices under exact selection without expanding raw values", () => {
  const report = fixture();
  const filtered = page(report, {
    collection: "nodes",
    path: "/soc/device@0",
    limit: 1,
  });
  expect(filtered).toMatchObject({
    items: [{ source_index: 2, path: "/soc/device@0", property_count: 3 }],
    coverage: { total: 1, examined: 1, exhausted: true },
    devicetree: { selected_node_source_index: 2 },
  });
  expect(
    page(report, { collection: "nodes", path: "/soc/device@0", offset: 1 })
      .items,
  ).toEqual([]);
  expect(
    page(report, { collection: "nodes", path: "/soc/device" }),
  ).toMatchObject({ items: [], coverage: { total: 0 } });
  expect(
    page(report, { collection: "nodes", offset: 1, limit: 1 }),
  ).toMatchObject({
    items: [{ source_index: 1, path: "/soc" }],
    coverage: { next_offset: 2, total: 3 },
  });
  const properties = page(report, {
    collection: "properties",
    path: "/soc/device@0",
    offset: 1,
    limit: 1,
  });
  expect(properties).toMatchObject({
    items: [
      {
        source_index: 1,
        name: "blob",
        bytes: 600,
        derived: { string_count: 3, cell_count: 3, reg_count: 2 },
      },
    ],
    coverage: { examined: 1, total: 3, next_offset: 2 },
    devicetree: { selected_node_source_index: 2 },
  });
  expect(properties.items[0]).not.toHaveProperty("hex");
  expect(properties.items[0]).not.toHaveProperty("derived.strings");
});

it("pages exact property bytes past 256 bytes with physical offsets and a lossless continuation", () => {
  const report = fixture();
  const first = page(report, {
    collection: "property-bytes",
    path: "/soc/device@0",
    property: "blob",
    offset: 256,
    limit: 300,
  });
  expect(first).toMatchObject({
    items: [
      {
        source_index: 256,
        node_source_index: 2,
        property_source_index: 1,
        property_offset: 256,
        file_offset: 384,
        bytes: 300,
        hex: report.nodes[2]!.properties[1]!.hex.slice(512, 1112),
      },
    ],
    coverage: { examined: 300, total: 600, next_offset: 556, exhausted: false },
  });
  const rest = page(report, {
    collection: "property-bytes",
    path: "/soc/device@0",
    property: "blob",
    offset: first.coverage.next_offset,
    limit: 1000,
  });
  expect(rest).toMatchObject({
    items: [{ property_offset: 556, bytes: 44 }],
    coverage: { examined: 44, exhausted: true, next_offset: null },
  });
  expect(
    page(report, {
      collection: "property-bytes",
      path: "/soc/device@0",
      property: "blob",
      offset: 1000,
    }),
  ).toMatchObject({
    items: [],
    coverage: { total: 600, examined: 0, status: "empty", exhausted: true },
  });
});

it("keeps null derived values unavailable, actual empty arrays empty, and facet source indices", () => {
  const report = fixture();
  for (const facet of ["strings", "cells", "reg"]) {
    expect(
      page(report, {
        collection: "property-values",
        path: "/soc/device@0",
        property: "unknown",
        facet,
      }),
    ).toMatchObject({
      items: [],
      coverage: {
        status: "unavailable",
        total: null,
        examined: 0,
        exhausted: false,
      },
    });
    expect(
      page(report, {
        collection: "property-values",
        path: "/soc/device@0",
        property: "empty",
        facet,
      }),
    ).toMatchObject({
      items: [],
      coverage: { status: "empty", total: 0, examined: 0, exhausted: true },
    });
  }
  for (const [facet, value] of [
    ["strings", "one"],
    ["cells", 7],
    ["reg", { address: null, size: "0x40" }],
  ] as const) {
    expect(
      page(report, {
        collection: "property-values",
        path: "/soc/device@0",
        property: "blob",
        facet,
        offset: 1,
        limit: 1,
      }),
    ).toMatchObject({
      items: [{ source_index: 1, facet, value }],
      devicetree: { selected_property_source_index: 1 },
    });
  }
});

it("keeps reference alternatives, alias absence, reservation indices and all repeated qualifications", () => {
  const report = fixture();
  expect(
    page(report, { collection: "references", offset: 1, limit: 1 }),
  ).toMatchObject({
    items: [
      {
        source_index: 1,
        target: null,
        status: "ambiguous",
        confidence: "derived",
        candidates: ["/a", "/b"],
      },
    ],
  });
  expect(
    page(report, { collection: "aliases", offset: 1, limit: 1 }),
  ).toMatchObject({
    items: [{ source_index: 1, name: "missing", path: null }],
  });
  expect(
    page(report, { collection: "reservations", offset: 1, limit: 1 }),
  ).toMatchObject({
    items: [{ source_index: 1, offset: 56, address: "0x2000", size: "0x80" }],
  });
  const warnings = page(report, {
    collection: "limitations",
    offset: 1,
    limit: 2,
  });
  expect(warnings).toMatchObject({
    items: [
      {
        source: "evidence",
        source_index: 1,
        collection_index: 1,
        message: "duplicate warning",
      },
      {
        source: "report",
        source_index: 0,
        collection_index: 2,
        message: "duplicate warning",
      },
    ],
    coverage: { total: 4, next_offset: 3, exhausted: false },
  });
  expect(warnings.devicetree).toMatchObject({
    evidence_limitation_count: 2,
    report_limitation_count: 2,
    hardware_state: "unobserved",
    overlay_application: "not-applied",
  });
});

it("returns typed errors for incompatible parents and exact missing selectors or incomplete retained bytes", () => {
  const report = fixture();
  const request = devicetreeViewRequestSchema.parse({
    kind: "devicetree",
    collection: "property-bytes",
    path: "/soc/device@0",
    property: "blob",
  });
  expect(
    projectDevicetreeView(
      { ...parent(report), operation: "inspect_binary" },
      report,
      request,
    ),
  ).toMatchObject({ ok: false, error: { _tag: "AnalysisInputError" } });
  expect(
    projectDevicetreeView(parent(report), report, {
      kind: "facet",
      facet: "linkage",
    }),
  ).toMatchObject({ ok: false, error: { _tag: "AnalysisInputError" } });
  for (const selection of [{ path: "/soc/device" }, { property: "Blob" }])
    expect(
      projectDevicetreeView(parent(report), report, {
        ...request,
        ...selection,
      }),
    ).toMatchObject({ ok: false, error: { _tag: "AnalysisInputError" } });
  report.nodes[2]!.properties[1]!.hex = "00";
  expect(projectDevicetreeView(parent(report), report, request)).toMatchObject({
    ok: false,
    error: { _tag: "AnalysisInputError" },
  });
});

it("seals integrated retained summary and collection views with stable parent identity", () => {
  const report = fixture();
  const source = parent(report);
  for (const request of [
    { kind: "summary" },
    {
      kind: "devicetree",
      collection: "property-bytes",
      path: "/soc/device@0",
      property: "blob",
      offset: 320,
      limit: 280,
    },
  ]) {
    const result = projectAnalysisView(
      source,
      analysisViewRequestSchema.parse(request),
    );
    if (!result.ok) throw result.error;
    expect(analysisViewResultSchema.safeParse(result.value).success).toBe(true);
    expect(result.value).toMatchObject({
      parent_evidence_id: source.evidenceId,
      parent_digest: digest,
      parent_operation: "inspect_devicetree",
      view_digest: expect.stringMatching(/^[0-9a-f]{64}$/u),
    });
    const again = projectAnalysisView(
      source,
      analysisViewRequestSchema.parse(request),
    );
    expect(again).toEqual(result);
  }
});
