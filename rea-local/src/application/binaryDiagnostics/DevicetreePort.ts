import type {
  AnalysisExecution,
  ExecutionOptions,
} from "../AnalysisProvider.js";
import type { AnalysisError } from "../../domain/analysisErrorBase.js";
import type { Result } from "../../domain/result.js";
import type { InspectDevicetreeInput } from "../../domain/firmware/devicetree.js";

/** Offline, stable-file devicetree inspection with explicit resource ownership. */
export interface DevicetreePort {
  inspect(
    input: InspectDevicetreeInput,
    options?: ExecutionOptions,
  ): Promise<Result<AnalysisExecution, AnalysisError>>;
  close(): Promise<void>;
}
