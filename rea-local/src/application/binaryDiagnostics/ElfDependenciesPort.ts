import type {
  AnalysisExecution,
  ExecutionOptions,
} from "../AnalysisProvider.js";
import type { AnalysisError } from "../../domain/analysisErrorBase.js";
import type { InspectElfDependenciesInput } from "../../domain/native/elfDependencies.js";
import type { Result } from "../../domain/result.js";

/** Stable explicit-file dependency declarations; never host library resolution. */
export interface ElfDependenciesPort {
  inspect(
    input: InspectElfDependenciesInput,
    options?: ExecutionOptions,
  ): Promise<Result<AnalysisExecution, AnalysisError>>;
  close(): Promise<void>;
}
