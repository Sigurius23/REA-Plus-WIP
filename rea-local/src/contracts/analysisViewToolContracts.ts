import {
  analysisViewResultSchema,
  inspectAnalysisViewInputSchema,
} from "../domain/analysisView/analysisView.js";
import type { ToolContract } from "./toolContractTypes.js";
import { toolContractMetadata } from "./toolEffects.js";
import { evidenceResultOf } from "./toolOutputSchemaPrimitives.js";

const RETAINED_EXAMPLE_ID = `ev_${"a".repeat(64)}`;

/** Selected views of already completed layout, JavaScript and native function Evidence. */
export const ANALYSIS_VIEW_TOOL_CONTRACTS = [
  {
    name: "inspect_analysis_view",
    ...toolContractMetadata("inspect_analysis_view"),
    kind: "application",
    description:
      "Inspect selected views of completed byte-entropy, devicetree, binary-layout, JavaScript application or native function/inventory/batch Evidence without repeating analysis. Use an exact same-session retained evidence_id or portable inline Evidence. Select a summary, layout mitigations/linkage facet, one section/symbol/module, or a stable page. Module pages include assets, bundled and source modules; use node_id for ambiguous or unavailable paths. JavaScript file_statuses pages expose compact per-file text, parse, module-IR and semantic-projection status, recorded failures and limits; filter with-issues (default) or all. Missing historical metadata stays not-recorded. JavaScript context_bridges pages distinguish helper member candidates from observed members; endpoints pages preserve templates and accept an explicit expression-to-string bindings map; shipped_material pages inspect opt-in scan candidates without copying raw keys. Native-observation pages select recorded addresses, containment outcomes and graph nodes with original source indices; empty graph levels and errors stay explicit. Native-context facets expose source overview, full analysis profile or paged limitations through the source context digest; unavailable profiles keep null rows and unknown totals. Native-inventory pages preserve provider order, original source_index, symbol metadata and string decoding caveats; fields selects recorded fields. Batch-decompile items filter by original indices, selectors, canonical entries or outcome before paging; duplicate selectors stay distinct. Opt into full pseudocode in rows, or select collection pseudocode with an original item index to page UTF-16 text. Null pseudocode is unavailable, not an inferred decompiler error. Native function views select procedure, pseudocode, assembly, basic blocks, comments, callers/callees, references, unresolved calls, referenced strings/names, native API and high-pcode. Use nonnegative offset and a positive caller-selected limit (defaults 0 and 64 for native views); pseudocode uses UTF-16 code units, other native pages use rows. Returns artifact identity, parent Evidence ID, a distinct view digest, coverage, limitations and unknowns. Byte-entropy summary reports file/window measurements, block/run counts and ten longest runs; retrieve its parent Evidence for the full series. Devicetree pages select nodes, property metadata, reservations, references, aliases and original limitations. Select property-bytes for exact raw byte ranges or property-values for derived strings/cells/reg; null derivations stay unavailable. Summary and page contexts expose counts and qualifications without repeating full property data. Actual serialized size determines MCP transport admission; choose a smaller page or export the complete retained Evidence if needed.",
    inputSchema: inspectAnalysisViewInputSchema,
    outputSchema: evidenceResultOf(analysisViewResultSchema),
    examples: [
      {
        title: "Page JavaScript files with recorded analysis issues",
        input: {
          source: {
            kind: "retained-evidence",
            evidence_id: RETAINED_EXAMPLE_ID,
          },
          view: {
            kind: "page",
            collection: "file_statuses",
            filter: "with-issues",
            offset: 0,
            limit: 16,
          },
        },
      },
      {
        title: "Summarize retained JavaScript application Evidence",
        input: {
          source: {
            kind: "retained-evidence",
            evidence_id: RETAINED_EXAMPLE_ID,
          },
          view: { kind: "summary" },
        },
      },
      {
        title: "Read one ELF section from retained layout Evidence",
        input: {
          source: {
            kind: "retained-evidence",
            evidence_id: RETAINED_EXAMPLE_ID,
          },
          view: {
            kind: "item",
            collection: "sections",
            selector: { name: ".text" },
          },
        },
      },
      {
        title: "Page native high-pcode operations from retained Evidence",
        input: {
          source: {
            kind: "retained-evidence",
            evidence_id: RETAINED_EXAMPLE_ID,
          },
          view: {
            kind: "native",
            facet: "value_flow_operations",
            offset: 0,
            limit: 32,
          },
        },
      },
      {
        title: "Page module identities from retained application Evidence",
        input: {
          source: {
            kind: "retained-evidence",
            evidence_id: RETAINED_EXAMPLE_ID,
          },
          view: {
            kind: "page",
            collection: "modules",
            offset: 0,
            limit: 32,
          },
        },
      },
    ],
  },
] as const satisfies readonly ToolContract[];
