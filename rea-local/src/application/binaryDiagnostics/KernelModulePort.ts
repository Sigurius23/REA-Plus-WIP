import type {
  AnalysisExecution,
  ExecutionOptions,
} from "../AnalysisProvider.js";
import type { AnalysisError } from "../../domain/analysisErrorBase.js";
import type { InspectKernelModuleInput } from "../../domain/native/kernelModule.js";
import type { Result } from "../../domain/result.js";

/** Explicit-file classic Linux module metadata; loading and trust are outside this port. */
export interface KernelModulePort {
  inspect(
    input: InspectKernelModuleInput,
    options?: ExecutionOptions,
  ): Promise<Result<AnalysisExecution, AnalysisError>>;
  close(): Promise<void>;
}
