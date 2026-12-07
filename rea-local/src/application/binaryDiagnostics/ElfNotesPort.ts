import type {
  AnalysisExecution,
  ExecutionOptions,
} from "../AnalysisProvider.js";
import type { AnalysisError } from "../../domain/analysisErrorBase.js";
import type { InspectElfNotesInput } from "../../domain/native/elfNotes.js";
import type { Result } from "../../domain/result.js";

/** Stable local ELF note bytes, with caller-owned resource cleanup. */
export interface ElfNotesPort {
  inspect(
    input: InspectElfNotesInput,
    options?: ExecutionOptions,
  ): Promise<Result<AnalysisExecution, AnalysisError>>;
  close(): Promise<void>;
}
