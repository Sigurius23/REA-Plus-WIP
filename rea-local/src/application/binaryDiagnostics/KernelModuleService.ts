import type { ExecutionOptions } from "../AnalysisProvider.js";
import {
  inspectInlineReport,
  parsePathInput,
  inlineReportSpansWithinArtifact,
} from "../InlineReportService.js";
import {
  inspectKernelModuleInputSchema,
  kernelModuleSchema,
} from "../../domain/native/kernelModule.js";
import type { KernelModulePort } from "./KernelModulePort.js";

/** One source identity and caller selection shared by CLI and MCP. */
export class KernelModuleService {
  constructor(readonly provider: KernelModulePort) {}
  close(): Promise<void> {
    return this.provider.close();
  }
  inspect(raw: unknown, options?: ExecutionOptions) {
    return inspectInlineReport(
      {
        operation: "inspect_kernel_module",
        parseInput: (value) =>
          parsePathInput(
            "inspect_kernel_module",
            inspectKernelModuleInputSchema,
            value,
          ),
        reportSchema: kernelModuleSchema,
        inputPath: (i) => i.path,
        reportPath: (r) => r.artifact.path,
        reportSha256: (r) => r.artifact.sha256,
        matchesSelection: (r, i) =>
          r.artifact.bytes <= i.max_file_bytes &&
          inlineReportSpansWithinArtifact(r, r.artifact.bytes) &&
          r.coverage.examined_sections <= i.max_sections &&
          r.coverage.decoded_bytes_charged <= i.max_decoded_bytes &&
          r.coverage.examined_entries <= i.max_entries &&
          r.coverage.examined_entries ===
            (r.modinfo?.entries.length ?? 0) +
              (r.versions?.entries.length ?? 0) +
              (r.ksymtab?.sections.length ?? 0) &&
          (r.modinfo?.entries.every(
            (v, n) =>
              v.index === n &&
              (v.key === null || v.key.length <= i.max_modinfo_key_bytes) &&
              (v.value === null ||
                v.value.length <= i.max_modinfo_value_bytes) &&
              (v.raw_hex === null || v.raw_hex.length / 2 <= i.max_raw_bytes),
          ) ??
            true) &&
          (r.versions?.entries.every((v, n) => v.index === n) ?? true),
        malformedMessage:
          "Kernel module report changed source identity, ranges, selected retention budgets or examined counts.",
        confidence: "derived",
      },
      (i, invocation) => this.provider.inspect(i, invocation),
      raw,
      options,
    );
  }
}
