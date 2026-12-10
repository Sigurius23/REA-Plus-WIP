import type {
  AnalysisExecution,
  ExecutionOptions,
} from "../AnalysisProvider.js";
import type { AnalysisError } from "../../domain/analysisErrorBase.js";
import type { InspectPeOverlayInput } from "../../domain/native/peOverlay.js";
import type { Result } from "../../domain/result.js";

/** Explicit-file linker metadata without disassembly or execution. */
export interface PeOverlayPort {
  inspect(
    input: InspectPeOverlayInput,
    options?: ExecutionOptions,
  ): Promise<Result<AnalysisExecution, AnalysisError>>;
  close(): Promise<void>;
}
