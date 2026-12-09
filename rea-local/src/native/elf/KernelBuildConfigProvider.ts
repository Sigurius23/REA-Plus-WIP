import { ArtifactResourceScope } from "../../artifacts/ArtifactResourceScope.js";
import type { ExecutionOptions } from "../../application/AnalysisProvider.js";
import { KERNEL_BUILD_CONFIG_PROVIDER } from "../../application/InvestigationProviders.js";
import type { KernelBuildConfigPort } from "../../application/binaryDiagnostics/KernelBuildConfigPort.js";
import { AnalysisResourceConstraintError } from "../../domain/analysisErrorCore.js";
import {
  kernelBuildConfigSchema,
  kernelBuildConfigMatchesSelection,
  type InspectKernelBuildConfigInput,
} from "../../domain/native/kernelBuildConfig.js";
import { inspectStreamedFileReport } from "../StreamedFileReport.js";
import {
  KernelBuildConfigBudgetFailure,
  parseKernelBuildConfigFromHandle,
} from "./KernelBuildConfig.js";

/** Stable streamed source identity, parser provenance, and retained failed-close ownership. */
export class KernelBuildConfigProvider implements KernelBuildConfigPort {
  constructor(readonly resources = new ArtifactResourceScope()) {}
  close(): Promise<void> {
    return this.resources.close();
  }
  inspect(input: InspectKernelBuildConfigInput, options?: ExecutionOptions) {
    return inspectStreamedFileReport(
      this.resources,
      {
        operation: "inspect_kernel_build_config",
        provider: KERNEL_BUILD_CONFIG_PROVIDER,
        label: "Kernel config",
        predicate: "rea.kernel-config-source-read",
        schema: kernelBuildConfigSchema,
        parse: parseKernelBuildConfigFromHandle,
        matches: (r, i, a) =>
          r.artifact.path === a.path &&
          r.artifact.sha256 === a.sha256 &&
          r.artifact.bytes === a.bytes &&
          kernelBuildConfigMatchesSelection(r, i),
        format: (r) => r.format,
        limitations: (r) => r.limitations,
        expectedFailure: (cause, context) =>
          cause instanceof KernelBuildConfigBudgetFailure
            ? new AnalysisResourceConstraintError(
                "inspect_kernel_build_config",
                "memory",
                cause.message,
                {
                  limit: cause.knob,
                  maximum: cause.maximum,
                  ...(cause.required === undefined
                    ? {}
                    : { required: cause.required }),
                },
                {
                  ...context,
                  remediationAction:
                    cause.knob === "host_buffer_bytes"
                      ? "Select a smaller compressed or inflated input; this Node host cannot represent the required Buffer. Raising caller budgets does not change this boundary."
                      : `Raise ${cause.knob} (CLI --${cause.knob.replaceAll("_", "-")}) or select a smaller input. Unchanged limits reproduce this refusal; larger budgets increase memory/output.`,
                },
              )
            : undefined,
      },
      input,
      options,
    );
  }
}
