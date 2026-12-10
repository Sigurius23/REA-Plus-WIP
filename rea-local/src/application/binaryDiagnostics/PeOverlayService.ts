import type { ExecutionOptions } from "../AnalysisProvider.js";
import { inspectInlineReport, parsePathInput } from "../InlineReportService.js";
import {
  inspectPeOverlayInputSchema,
  peOverlaySchema,
  peOverlayMatchesSelection,
} from "../../domain/native/peOverlay.js";
import type { PeOverlayPort } from "./PeOverlayPort.js";

/** Preserve page selection, byte spaces and source identity across CLI/MCP. */
export class PeOverlayService {
  constructor(readonly provider: PeOverlayPort) {}
  close(): Promise<void> {
    return this.provider.close();
  }
  inspect(raw: unknown, options?: ExecutionOptions) {
    return inspectInlineReport(
      {
        operation: "inspect_pe_overlay",
        parseInput: (value) =>
          parsePathInput(
            "inspect_pe_overlay",
            inspectPeOverlayInputSchema,
            value,
          ),
        reportSchema: peOverlaySchema,
        inputPath: (i) => i.path,
        reportPath: (r) => r.artifact.path,
        reportSha256: (r) => r.artifact.sha256,
        matchesSelection: peOverlayMatchesSelection,
        malformedMessage:
          "PE overlay report changed source identity, image extent, range or caller section page.",
        confidence: "derived",
      },
      (i, invocation) => this.provider.inspect(i, invocation),
      raw,
      options,
    );
  }
}
