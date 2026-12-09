import type { ExecutionOptions } from "../AnalysisProvider.js";
import { inspectInlineReport, parsePathInput } from "../InlineReportService.js";
import {
  inspectMachoFunctionStartsInputSchema,
  machoFunctionStartsSchema,
  machoFunctionStartsMatchesSelection,
} from "../../domain/native/machoFunctionStarts.js";
import type { MachoFunctionStartsPort } from "./MachoFunctionStartsPort.js";

/** Preserve page selection, byte spaces and source identity across CLI/MCP. */
export class MachoFunctionStartsService {
  constructor(readonly provider: MachoFunctionStartsPort) {}
  close(): Promise<void> {
    return this.provider.close();
  }
  inspect(raw: unknown, options?: ExecutionOptions) {
    return inspectInlineReport(
      {
        operation: "inspect_macho_function_starts",
        parseInput: (value) =>
          parsePathInput(
            "inspect_macho_function_starts",
            inspectMachoFunctionStartsInputSchema,
            value,
          ),
        reportSchema: machoFunctionStartsSchema,
        inputPath: (i) => i.path,
        reportPath: (r) => r.artifact.path,
        reportSha256: (r) => r.artifact.sha256,
        matchesSelection: machoFunctionStartsMatchesSelection,
        malformedMessage:
          "Mach-O linker metadata report changed source identity, coordinate space, source ranges, caller page or admitted budgets.",
        confidence: "derived",
      },
      (i, invocation) => this.provider.inspect(i, invocation),
      raw,
      options,
    );
  }
}
