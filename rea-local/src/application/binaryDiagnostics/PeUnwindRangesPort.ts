import type {
  AnalysisExecution,
  ExecutionOptions,
} from "../AnalysisProvider.js";
import type { AnalysisError } from "../../domain/analysisErrorBase.js";
import type { InspectPeUnwindRangesInput } from "../../domain/native/peUnwindRanges.js";
import type { Result } from "../../domain/result.js";

/** Explicit-file linker metadata without disassembly or execution. */
export interface PeUnwindRangesPort {
  inspect(
    input: InspectPeUnwindRangesInput,
    options?: ExecutionOptions,
  ): Promise<Result<AnalysisExecution, AnalysisError>>;
  close(): Promise<void>;
}
