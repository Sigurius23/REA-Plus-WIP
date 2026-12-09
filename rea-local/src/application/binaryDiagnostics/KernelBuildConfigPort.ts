import type {
  AnalysisExecution,
  ExecutionOptions,
} from "../AnalysisProvider.js";
import type { AnalysisError } from "../../domain/analysisErrorBase.js";
import type { InspectKernelBuildConfigInput } from "../../domain/native/kernelBuildConfig.js";
import type { Result } from "../../domain/result.js";

/** Stable explicit-file IKCFG and banner observations without booting code. */
export interface KernelBuildConfigPort {
  inspect(
    input: InspectKernelBuildConfigInput,
    options?: ExecutionOptions,
  ): Promise<Result<AnalysisExecution, AnalysisError>>;
  close(): Promise<void>;
}
