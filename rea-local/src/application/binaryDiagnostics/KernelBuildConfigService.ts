import type { ExecutionOptions } from "../AnalysisProvider.js";
import { inspectInlineReport, parsePathInput } from "../InlineReportService.js";
import {
  inspectKernelBuildConfigInputSchema,
  kernelBuildConfigSchema,
  kernelBuildConfigMatchesSelection,
} from "../../domain/native/kernelBuildConfig.js";
import type { KernelBuildConfigPort } from "./KernelBuildConfigPort.js";

/** Preserve page selection, byte spaces and source identity across CLI/MCP. */
export class KernelBuildConfigService {
  constructor(readonly provider: KernelBuildConfigPort) {}
  close(): Promise<void> {
    return this.provider.close();
  }
  inspect(raw: unknown, options?: ExecutionOptions) {
    return inspectInlineReport(
      {
        operation: "inspect_kernel_build_config",
        parseInput: (value) =>
          parsePathInput(
            "inspect_kernel_build_config",
            inspectKernelBuildConfigInputSchema,
            value,
          ),
        reportSchema: kernelBuildConfigSchema,
        inputPath: (i) => i.path,
        reportPath: (r) => r.artifact.path,
        reportSha256: (r) => r.artifact.sha256,
        matchesSelection: kernelBuildConfigMatchesSelection,
        malformedMessage:
          "Kernel config report changed source identity, coordinate space, source ranges, caller page or admitted budgets.",
        confidence: "derived",
      },
      (i, invocation) => this.provider.inspect(i, invocation),
      raw,
      options,
    );
  }
}
