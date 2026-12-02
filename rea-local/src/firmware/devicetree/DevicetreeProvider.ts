import { ArtifactReaderFailure } from "../../artifacts/ArtifactReader.js";
import { ArtifactResourceScope } from "../../artifacts/ArtifactResourceScope.js";
import { readStableArtifact } from "../../artifacts/readStableArtifact.js";
import {
  createAnalysisExecution,
  type ExecutionOptions,
} from "../../application/AnalysisProvider.js";
import { artifactInspectorFailure } from "../../application/ArtifactInspection.js";
import type { DevicetreePort } from "../../application/binaryDiagnostics/DevicetreePort.js";
import { AnalysisError } from "../../domain/analysisErrorBase.js";
import {
  AnalysisCancelledError,
  AnalysisInputError,
  AnalysisResourceConstraintError,
  AnalysisUnsupportedTargetError,
} from "../../domain/analysisErrorCore.js";
import type { InspectDevicetreeInput } from "../../domain/firmware/devicetree.js";
import {
  parseDevicetree,
  devicetreeLimitOf,
} from "../../domain/firmware/devicetreeParser.js";
import { err, ok } from "../../domain/result.js";

const operation = "inspect_devicetree";
const identity = {
  id: "devicetree-reader",
  name: "REA+ devicetree reader",
  version: "1",
};
const fileFailure = artifactInspectorFailure({
  operation,
  formatErrors: [ArtifactReaderFailure, RangeError],
  notReadable: "Not a supported flattened devicetree",
});
const budgetFailure = (
  name: string,
  maximum: number,
  message: string,
  cause?: ArtifactReaderFailure,
) =>
  new AnalysisResourceConstraintError(
    operation,
    name === "max_file_bytes" ? "file-size" : "memory",
    message,
    { [name]: maximum },
    {
      ...(cause === undefined
        ? {}
        : {
            cause,
            ...(cause.cleanup === undefined ? {} : { cleanup: cause.cleanup }),
          }),
      remediationAction: `Raise ${name} (CLI --${name.replaceAll("_", "-")}) or select a smaller devicetree. Unchanged limits reproduce this refusal.`,
    },
  );

/** Byte-only adapter: no kernel, device, bindings database or external process. */
export class DevicetreeProvider implements DevicetreePort {
  constructor(readonly resources = new ArtifactResourceScope()) {}
  async inspect(input: InspectDevicetreeInput, options?: ExecutionOptions) {
    try {
      const selected = await this.resources.run(() =>
        readStableArtifact(
          input.path,
          input.max_file_bytes,
          options?.signal,
          undefined,
          this.resources,
        ),
      );
      const parsed = parseDevicetree(
        selected.bytes,
        {
          path: input.path,
          sha256: selected.sha256,
          bytes: selected.bytes.length,
        },
        input,
        options?.signal,
      );
      if (!parsed.ok) {
        const limit = devicetreeLimitOf(parsed.error);
        if (limit !== undefined)
          return err(
            budgetFailure(limit.limit, limit.maximum, parsed.error.message),
          );
        return err(
          parsed.error.kind === "unsupported"
            ? new AnalysisUnsupportedTargetError(
                operation,
                input.path,
                parsed.error.message,
              )
            : new AnalysisInputError(operation, undefined, [
                {
                  path: ["path"],
                  reason: "invalid_value",
                  message: parsed.error.message,
                },
              ]),
        );
      }
      return ok(
        createAnalysisExecution(parsed.value, identity, {
          subject: {
            path: input.path,
            format: "file",
            sha256: selected.sha256,
          },
          locations: [{ kind: "artifact-path", path: input.path }],
          limitations: parsed.value.limitations,
        }),
      );
    } catch (cause) {
      if (cause instanceof AnalysisError) return err(cause);
      if (options?.signal?.aborted === true && cause === options.signal.reason)
        return err(new AnalysisCancelledError(operation, { cause }));
      if (cause instanceof ArtifactReaderFailure && cause.reason === "limit")
        return err(
          budgetFailure(
            "max_file_bytes",
            input.max_file_bytes,
            cause.message,
            cause,
          ),
        );
      return err(fileFailure(input.path)(cause));
    }
  }
  close(): Promise<void> {
    return this.resources.close();
  }
}
