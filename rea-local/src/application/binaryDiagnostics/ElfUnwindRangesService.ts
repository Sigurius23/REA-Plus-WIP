import type { ExecutionOptions } from "../AnalysisProvider.js";
import {
  inspectInlineReport,
  parsePathInput,
  inlineReportSpansWithinArtifact,
} from "../InlineReportService.js";
import type { ElfUnwindRangesPort } from "./ElfUnwindRangesPort.js";
import {
  inspectElfUnwindRangesInputSchema,
  elfUnwindRangesSchema,
} from "../../domain/native/elfUnwindRanges.js";

/** Page identity, source spans and examined coverage share one CLI/MCP boundary. */
export class ElfUnwindRangesService {
  constructor(readonly provider: ElfUnwindRangesPort) {}
  close(): Promise<void> {
    return this.provider.close();
  }
  inspect(rawInput: unknown, options?: ExecutionOptions) {
    return inspectInlineReport(
      {
        operation: "inspect_elf_unwind_ranges",
        parseInput: (raw) =>
          parsePathInput(
            "inspect_elf_unwind_ranges",
            inspectElfUnwindRangesInputSchema,
            raw,
          ),
        reportSchema: elfUnwindRangesSchema,
        inputPath: (i) => i.path,
        reportPath: (r) => r.artifact.path,
        reportSha256: (r) => r.artifact.sha256,
        matchesSelection: (r, i) => {
          const cies = new Map(r.cies.map((c) => [c.index, c])),
            used = new Set(r.ranges.map((f) => f.cie_index)),
            same = (
              a: { offset: number; bytes: number },
              b: { offset: number; bytes: number },
            ) => a.offset === b.offset && a.bytes === b.bytes;
          return (
            r.artifact.bytes <= i.max_file_bytes &&
            inlineReportSpansWithinArtifact(r, r.artifact.bytes) &&
            r.page.offset === i.offset &&
            r.page.limit === i.limit &&
            r.page.returned === r.ranges.length &&
            r.page.total === r.coverage.total_ranges &&
            r.page.returned ===
              Math.min(i.limit, Math.max(0, r.page.total - i.offset)) &&
            r.page.next_offset ===
              (i.offset + r.ranges.length < r.page.total
                ? i.offset + r.ranges.length
                : null) &&
            r.coverage.examined_records === r.records.length &&
            r.records.length <= i.max_records &&
            r.coverage.examined_cie_records <= i.max_ranges &&
            r.coverage.examined_fde_records <= i.max_ranges &&
            r.coverage.total_ranges <= r.coverage.examined_fde_records &&
            r.coverage.total_cies <= r.coverage.examined_cie_records &&
            r.coverage.examined_cie_records ===
              r.records.filter((v) => v.kind === "cie").length &&
            r.coverage.examined_fde_records ===
              r.records.filter((v) => v.kind === "fde").length &&
            r.coverage.examined_symbols <= i.max_symbols &&
            r.coverage.examined_dynamic_entries <= i.max_dynamic_entries &&
            r.coverage.examined_header_entries === r.eh_frame_hdr.rows.length &&
            r.eh_frame_hdr.rows.length <= i.max_header_entries &&
            r.coverage.ranges_with_symbols +
              r.coverage.ranges_without_symbols ===
              r.coverage.total_ranges &&
            r.coverage.status === (r.issues.length ? "partial" : "complete") &&
            r.records.every((v, n) => v.index === n) &&
            r.declarations.every((v, n) => v.id === n) &&
            cies.size === r.cies.length &&
            cies.size === used.size &&
            r.cies.every(
              (c) =>
                used.has(c.index) &&
                r.records[c.record_index]?.kind === "cie" &&
                r.records[c.record_index]?.status === "decoded" &&
                same(c.location, r.records[c.record_index]!.location),
            ) &&
            r.ranges.every(
              (v, n) =>
                v.index === i.offset + n &&
                cies.has(v.cie_index) &&
                r.records[v.record_index]?.kind === "fde" &&
                r.records[v.record_index]?.status === "decoded" &&
                same(v.location, r.records[v.record_index]!.location),
            )
          );
        },
        malformedMessage:
          "ELF unwind reader changed captured identity, source ranges, caller page/budgets, CIE references or examined coverage.",
        confidence: "derived",
      },
      (input, invocation) => this.provider.inspect(input, invocation),
      rawInput,
      options,
    );
  }
}
