import { ArtifactReaderFailure } from "../artifacts/ArtifactReader.js";
import type { AnalysisError } from "../domain/analysisErrorBase.js";
import { projectAnalysisError } from "../domain/analysisErrorProjection.js";
import type { Evidence } from "../domain/evidence.js";
import { jsonValueSchema, type JsonValue } from "../domain/jsonValue.js";
import { ProviderAdapterError } from "../domain/providerAdapterError.js";
import type { Result } from "../domain/result.js";

/** Close the explicit file owner without losing the primary failure or completed Evidence. */
export const completeLocalInspection = async (
  service: { close(): Promise<void> },
  result: Result<Evidence, AnalysisError>,
  context: {
    provider: string;
    operation: string;
    path: string;
    cleanupMessage: string;
  },
): Promise<JsonValue> => {
  try {
    await service.close();
  } catch (cause) {
    return jsonValueSchema.parse(
      projectAnalysisError(
        new ProviderAdapterError(context.provider, context.operation, {
          cause,
          userMessage: context.cleanupMessage,
          cleanup:
            cause instanceof ArtifactReaderFailure &&
            cause.cleanup !== undefined
              ? cause.cleanup
              : ArtifactReaderFailure.cleanupObservation(cause, context.path),
          ...(result.ok
            ? { partialObservation: result.value }
            : {
                diagnostics: {
                  primary_error: projectAnalysisError(result.error),
                },
              }),
        }),
      ),
    );
  }
  return jsonValueSchema.parse(
    result.ok ? result.value : projectAnalysisError(result.error),
  );
};
