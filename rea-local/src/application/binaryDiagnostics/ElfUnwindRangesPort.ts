import type {
  AnalysisExecution,
  ExecutionOptions,
} from "../AnalysisProvider.js";
import type { AnalysisError } from "../../domain/analysisErrorBase.js";
import type { InspectElfUnwindRangesInput } from "../../domain/native/elfUnwindRanges.js";
import type { Result } from "../../domain/result.js";

/** Stable explicit-file unwind declarations; never host library resolution. */
export interface ElfUnwindRangesPort {
  inspect(
    input: InspectElfUnwindRangesInput,
    options?: ExecutionOptions,
  ): Promise<Result<AnalysisExecution, AnalysisError>>;
  close(): Promise<void>;
}
