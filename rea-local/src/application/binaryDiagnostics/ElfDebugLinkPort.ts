import type {
  AnalysisExecution,
  ExecutionOptions,
} from "../AnalysisProvider.js";
import type { AnalysisError } from "../../domain/analysisErrorBase.js";
import type { InspectElfDebugLinkInput } from "../../domain/native/elfDebugLink.js";
import type { Result } from "../../domain/result.js";

/** Explicit-file acquisition, retaining completed image facts if candidate reading fails. */
export interface ElfDebugLinkPort {
  inspect(
    input: InspectElfDebugLinkInput,
    options?: ExecutionOptions,
  ): Promise<Result<AnalysisExecution, AnalysisError>>;
  close(): Promise<void>;
}
