import type {
  AnalysisExecution,
  ExecutionOptions,
} from "../AnalysisProvider.js";
import type { AnalysisError } from "../../domain/analysisErrorBase.js";
import type { InspectMachoFunctionStartsInput } from "../../domain/native/machoFunctionStarts.js";
import type { Result } from "../../domain/result.js";

/** Explicit-file linker metadata without disassembly or execution. */
export interface MachoFunctionStartsPort {
  inspect(
    input: InspectMachoFunctionStartsInput,
    options?: ExecutionOptions,
  ): Promise<Result<AnalysisExecution, AnalysisError>>;
  close(): Promise<void>;
}
