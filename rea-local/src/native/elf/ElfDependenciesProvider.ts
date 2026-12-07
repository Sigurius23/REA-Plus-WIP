import { constants as bufferConstants } from "node:buffer";
import { setImmediate } from "node:timers/promises";
import { ArtifactReaderFailure } from "../../artifacts/ArtifactReader.js";
import { ArtifactResourceScope } from "../../artifacts/ArtifactResourceScope.js";
import { readStableArtifact } from "../../artifacts/readStableArtifact.js";
import {
  createAnalysisExecution,
  type ExecutionOptions,
} from "../../application/AnalysisProvider.js";
import { artifactInspectorFailure } from "../../application/ArtifactInspection.js";
import { ELF_DEPENDENCIES_PROVIDER } from "../../application/InvestigationProviders.js";
import type { ElfDependenciesPort } from "../../application/binaryDiagnostics/ElfDependenciesPort.js";
import { AnalysisError } from "../../domain/analysisErrorBase.js";
import {
  AnalysisCancelledError,
  AnalysisInputError,
  AnalysisOutputError,
  AnalysisResourceConstraintError,
  AnalysisUnsupportedTargetError,
} from "../../domain/analysisErrorCore.js";
import { createEvidence, type Evidence } from "../../domain/evidence.js";
import { elfArchitecture } from "../../domain/binaryTarget.js";
import { ElfStructureError } from "../../domain/elfStructure.js";
import {
  elfDependenciesSchema,
  type InspectElfDependenciesInput,
} from "../../domain/native/elfDependencies.js";
import { err, ok } from "../../domain/result.js";
import {
  ElfDependencyParseError,
  readElfDependenciesSteps,
} from "./ElfDependencyParser.js";

const operation = "inspect_elf_dependencies";
const fileFailure = artifactInspectorFailure({
  operation,
  formatErrors: [ArtifactReaderFailure, RangeError],
  notReadable: "Could not inspect selected ELF dependencies",
});

/** Owns stable bytes and cooperative parsing; never consults a loader or a target-derived path. */
export class ElfDependenciesProvider implements ElfDependenciesPort {
  constructor(readonly resources = new ArtifactResourceScope()) {}
  close(): Promise<void> {
    return this.resources.close();
  }
  async inspect(
    input: InspectElfDependenciesInput,
    options?: ExecutionOptions,
  ) {
    let partial: Evidence | undefined;
    try {
      return await this.resources.run(async () => {
        const source = await readStableArtifact(
          input.path,
          Math.min(input.max_file_bytes, bufferConstants.MAX_LENGTH),
          options?.signal,
          undefined,
          this.resources,
        );
        const artifact = {
          path: input.path,
          sha256: source.sha256,
          bytes: source.bytes.length,
        };
        partial = createEvidence(
          { path: input.path, sha256: source.sha256, format: "file" },
          ELF_DEPENDENCIES_PROVIDER,
          {
            operation,
            predicateType: "rea.elf-dependencies-source-read",
            parameters: { ...input },
            result: {
              phase: "source-read-complete",
              artifact,
              inventory_status: "unavailable",
            },
            confidence: "observed",
            locations: [{ kind: "artifact-path", path: input.path }],
            limitations: [
              "Only the selected stable source read is complete; no dependency inventory is established by this partial observation.",
            ],
          },
        );
        const steps = readElfDependenciesSteps(
          source.bytes,
          artifact,
          input,
          options?.signal,
        );
        let next = steps.next();
        while (!next.done) {
          await setImmediate();
          next = steps.next();
        }
        const parsed = elfDependenciesSchema.safeParse(next.value);
        if (
          !parsed.success ||
          parsed.data.artifact.path !== artifact.path ||
          parsed.data.artifact.sha256 !== artifact.sha256 ||
          parsed.data.artifact.bytes !== artifact.bytes
        )
          throw new AnalysisOutputError(
            operation,
            "ELF dependency producer returned malformed data or changed captured artifact identity.",
            parsed.success ? undefined : { cause: parsed.error },
          );
        const report = parsed.data;
        const architecture = elfArchitecture(report.machine);
        return ok(
          createAnalysisExecution(report, ELF_DEPENDENCIES_PROVIDER, {
            subject: {
              path: input.path,
              sha256: source.sha256,
              format: "elf",
              ...(architecture === undefined ? {} : { architecture }),
            },
            locations: [{ kind: "artifact-path", path: input.path }],
            limitations: report.limitations,
          }),
        );
      });
    } catch (cause) {
      const cleanup =
        cause instanceof ArtifactReaderFailure || cause instanceof AnalysisError
          ? cause.cleanup
          : undefined;
      const context = {
        cause,
        ...(cleanup === undefined ? {} : { cleanup }),
        ...(partial === undefined ? {} : { partialObservation: partial }),
      };
      if (
        options?.signal?.aborted === true &&
        (cause === options.signal.reason ||
          (cause instanceof ElfDependencyParseError &&
            cause.kind === "cancelled") ||
          (cause instanceof ArtifactReaderFailure &&
            cause.reason === "cancelled"))
      )
        return err(
          new AnalysisCancelledError(operation, {
            ...context,
            cause: options.signal.reason,
          }),
        );
      if (
        cause instanceof ElfDependencyParseError ||
        cause instanceof ElfStructureError
      ) {
        if (cause.kind === "unsupported")
          return err(
            new AnalysisUnsupportedTargetError(
              operation,
              input.path,
              cause.message,
              context,
            ),
          );
        if (cause.kind === "cancelled")
          return err(new AnalysisCancelledError(operation, context));
        if (cause.kind === "limit")
          return err(
            new AnalysisResourceConstraintError(
              operation,
              "memory",
              cause.message,
              {
                limit: cause.limit ?? "max_decoded_bytes",
                maximum: cause.maximum ?? input.max_decoded_bytes,
                ...(cause.required === undefined
                  ? {}
                  : { required: cause.required }),
              },
              {
                ...context,
                remediationAction: `Raise ${cause.limit ?? "max_decoded_bytes"} (CLI --${(cause.limit ?? "max_decoded_bytes").replaceAll("_", "-")}) or select a smaller source. Unchanged limits reproduce this refusal; larger budgets increase retained memory and output.`,
              },
            ),
          );
        return err(
          new AnalysisInputError(operation, context, [
            { path: ["path"], reason: "invalid_value", message: cause.message },
          ]),
        );
      }
      if (cause instanceof ArtifactReaderFailure && cause.reason === "limit")
        return err(
          new AnalysisResourceConstraintError(
            operation,
            "file-size",
            cause.message,
            {
              max_file_bytes: input.max_file_bytes,
              max_buffer_bytes: bufferConstants.MAX_LENGTH,
            },
            {
              ...context,
              remediationAction:
                input.max_file_bytes < bufferConstants.MAX_LENGTH
                  ? "Raise max_file_bytes (CLI --max-file-bytes) or select a smaller file. Unchanged limits reproduce this refusal."
                  : "Select a smaller file; complete retained source bytes exceed this Node host's Buffer representation.",
            },
          ),
        );
      const error =
        cause instanceof AnalysisError ? cause : fileFailure(input.path)(cause);
      if (partial !== undefined) error.retainPartialObservation(partial);
      return err(error);
    }
  }
}
