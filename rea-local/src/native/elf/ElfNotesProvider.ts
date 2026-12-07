import { ELF_NOTES_PROVIDER } from "../../application/InvestigationProviders.js";
import { constants as bufferConstants } from "node:buffer";
import { ArtifactReaderFailure } from "../../artifacts/ArtifactReader.js";
import { ArtifactResourceScope } from "../../artifacts/ArtifactResourceScope.js";
import { readStableArtifact } from "../../artifacts/readStableArtifact.js";
import {
  createAnalysisExecution,
  type ExecutionOptions,
} from "../../application/AnalysisProvider.js";
import { artifactInspectorFailure } from "../../application/ArtifactInspection.js";
import type { ElfNotesPort } from "../../application/binaryDiagnostics/ElfNotesPort.js";
import { AnalysisError } from "../../domain/analysisErrorBase.js";
import {
  AnalysisCancelledError,
  AnalysisInputError,
  AnalysisResourceConstraintError,
  AnalysisUnsupportedTargetError,
} from "../../domain/analysisErrorCore.js";
import type { InspectElfNotesInput } from "../../domain/native/elfNotes.js";
import { elfArchitecture } from "../../domain/binaryTarget.js";
import { err, ok } from "../../domain/result.js";
import { parseElfNotes } from "./ElfNoteParser.js";

const operation = "inspect_elf_notes";

const fileFailure = artifactInspectorFailure({
  operation,
  formatErrors: [ArtifactReaderFailure, RangeError],
  notReadable: "Could not inspect selected ELF notes",
});

/** Local note declarations only; no loader, debugger, system file lookup or execution. */
export class ElfNotesProvider implements ElfNotesPort {
  constructor(readonly resources = new ArtifactResourceScope()) {}
  close(): Promise<void> {
    return this.resources.close();
  }
  async inspect(input: InspectElfNotesInput, options?: ExecutionOptions) {
    try {
      return await this.resources.run(async () => {
        const selected = await readStableArtifact(
          input.path,
          Math.min(input.max_file_bytes, bufferConstants.MAX_LENGTH),
          options?.signal,
          undefined,
          this.resources,
        );
        const parsed = parseElfNotes(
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
          const issue = parsed.error;
          if (issue.kind === "cancelled")
            return err(
              new AnalysisCancelledError(operation, {
                cause:
                  options?.signal?.aborted === true
                    ? options.signal.reason
                    : issue,
              }),
            );
          if (issue.kind === "limit")
            return err(
              new AnalysisResourceConstraintError(
                operation,
                "memory",
                issue.message,
                {
                  limit: issue.limit ?? "max_decoded_bytes",
                  maximum: issue.maximum ?? input.max_decoded_bytes,
                  ...(issue.required === undefined
                    ? {}
                    : { required: issue.required }),
                },
                {
                  cause: issue,
                  remediationAction: `Raise ${issue.limit ?? "max_decoded_bytes"} (CLI --${(issue.limit ?? "max_decoded_bytes").replaceAll("_", "-")}) or select a smaller source. Unchanged limits reproduce this refusal; larger budgets increase retained memory and output.`,
                },
              ),
            );
          return err(
            issue.kind === "unsupported"
              ? new AnalysisUnsupportedTargetError(
                  operation,
                  input.path,
                  issue.message,
                  {
                    cause: issue,
                  },
                )
              : new AnalysisInputError(operation, { cause: issue }, [
                  {
                    path: ["path"],
                    reason: "invalid_value",
                    message: issue.message,
                  },
                ]),
          );
        }
        const architecture = elfArchitecture(parsed.value.machine);
        return ok(
          createAnalysisExecution(parsed.value, ELF_NOTES_PROVIDER, {
            subject: {
              path: input.path,
              format: "elf",
              sha256: selected.sha256,
              ...(architecture === undefined ? {} : { architecture }),
            },
            locations: [
              { kind: "artifact-path", path: input.path },
              ...parsed.value.tables.map((t) => ({
                kind: "file-offset-range" as const,
                start: t.location.offset,
                end: t.location.offset + t.location.bytes,
              })),
            ],
            limitations: parsed.value.limitations,
          }),
        );
      });
    } catch (cause) {
      if (cause instanceof AnalysisError) return err(cause);
      if (options?.signal?.aborted === true && cause === options.signal.reason)
        return err(new AnalysisCancelledError(operation, { cause }));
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
              cause,
              ...(cause.cleanup === undefined
                ? {}
                : { cleanup: cause.cleanup }),
              remediationAction:
                input.max_file_bytes < bufferConstants.MAX_LENGTH
                  ? "Raise max_file_bytes (CLI --max-file-bytes) or select a smaller ELF. Unchanged limits reproduce this refusal."
                  : "Select a smaller ELF; retained source bytes exceed this Node host's Buffer representation limit.",
            },
          ),
        );
      return err(fileFailure(input.path)(cause));
    }
  }
}
