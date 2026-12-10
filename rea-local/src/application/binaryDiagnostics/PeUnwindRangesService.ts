import type { ExecutionOptions } from "../AnalysisProvider.js";
import { inspectInlineReport, parsePathInput } from "../InlineReportService.js";
import {
  inspectPeUnwindRangesInputSchema,
  peUnwindRangesSchema,
  peUnwindRangesMatchesSelection,
} from "../../domain/native/peUnwindRanges.js";
import type { PeUnwindRangesPort } from "./PeUnwindRangesPort.js";

/** Preserve page selection, byte spaces and source identity across CLI/MCP. */
export class PeUnwindRangesService {
  constructor(readonly provider: PeUnwindRangesPort) {}
  close(): Promise<void> {
    return this.provider.close();
  }
  inspect(raw: unknown, options?: ExecutionOptions) {
    return inspectInlineReport(
      {
        operation: "inspect_pe_unwind_ranges",
        parseInput: (value) =>
          parsePathInput(
            "inspect_pe_unwind_ranges",
            inspectPeUnwindRangesInputSchema,
            value,
          ),
        reportSchema: peUnwindRangesSchema,
        inputPath: (i) => i.path,
        reportPath: (r) => r.artifact.path,
        reportSha256: (r) => r.artifact.sha256,
        matchesSelection: peUnwindRangesMatchesSelection,
        malformedMessage:
          "PE unwind report changed source identity, entry/parent coordinates, counts or requested page.",
        confidence: "derived",
      },
      (i, invocation) => this.provider.inspect(i, invocation),
      raw,
      options,
    );
  }
}
