import { constants as bufferConstants } from "node:buffer";
import { ArtifactReaderFailure } from "../../artifacts/ArtifactReader.js";
import { ArtifactResourceScope } from "../../artifacts/ArtifactResourceScope.js";
import { readStableArtifact } from "../../artifacts/readStableArtifact.js";
import {
  createAnalysisExecution,
  type ExecutionOptions,
} from "../../application/AnalysisProvider.js";
import { artifactInspectorFailure } from "../../application/ArtifactInspection.js";
import { inlineReportEvidence } from "../../application/InlineReportService.js";
import { ELF_DEBUG_LINK_PROVIDER } from "../../application/InvestigationProviders.js";
import type { ElfDebugLinkPort } from "../../application/binaryDiagnostics/ElfDebugLinkPort.js";
import { AnalysisError } from "../../domain/analysisErrorBase.js";
import {
  AnalysisCancelledError,
  AnalysisInputError,
  AnalysisOutputError,
  AnalysisResourceConstraintError,
  AnalysisUnsupportedTargetError,
} from "../../domain/analysisErrorCore.js";
import type { Evidence } from "../../domain/evidence.js";
import { elfArchitecture } from "../../domain/binaryTarget.js";
import {
  elfDebugLinkSchema,
  type ElfDebugLink,
  type InspectElfDebugLinkInput,
} from "../../domain/native/elfDebugLink.js";
import { err, ok } from "../../domain/result.js";
import { ElfNotesParseError } from "./ElfNoteParser.js";
import {
  parseElfDebugLink,
  verifyElfDebugCandidate,
} from "./ElfDebugLinkParser.js";

const operation = "inspect_elf_debug_link";
const sameArtifact = (
  a: ElfDebugLink["artifact"],
  b: ElfDebugLink["artifact"],
) => a.path === b.path && a.sha256 === b.sha256 && a.bytes === b.bytes;
const qualifiedReport = (
  value: unknown,
  source: ElfDebugLink["artifact"],
  candidate?: ElfDebugLink["artifact"],
): ElfDebugLink => {
  const parsed = elfDebugLinkSchema.safeParse(value);
  if (
    !parsed.success ||
    !sameArtifact(parsed.data.artifact, source) ||
    (candidate === undefined
      ? parsed.data.candidate !== null
      : parsed.data.candidate === null ||
        !sameArtifact(parsed.data.candidate.artifact, candidate) ||
        parsed.data.verification?.candidate_path !== candidate.path ||
        parsed.data.verification.status === "incomplete")
  )
    throw new AnalysisOutputError(
      operation,
      "ELF debug-link producer returned a malformed report or changed captured artifact identity.",
      parsed.success ? undefined : { cause: parsed.error },
    );
  return parsed.data;
};
const fileFailure = artifactInspectorFailure({
  operation,
  formatErrors: [ArtifactReaderFailure, RangeError],
  notReadable: "Could not inspect selected ELF debug linkage",
});
const execution = (report: ElfDebugLink) => {
  const architecture = elfArchitecture(report.machine);
  return createAnalysisExecution(report, ELF_DEBUG_LINK_PROVIDER, {
    subject: {
      path: report.artifact.path,
      sha256: report.artifact.sha256,
      format: "elf",
      ...(architecture === undefined ? {} : { architecture }),
    },
    locations: [
      { kind: "artifact-path", path: report.artifact.path },
      ...(report.candidate === null
        ? []
        : [
            {
              kind: "artifact-path" as const,
              path: report.candidate.artifact.path,
            },
          ]),
    ],
    limitations: report.limitations,
  });
};

/** Stable bounded reads of only the explicitly selected image and candidate. */
export class ElfDebugLinkProvider implements ElfDebugLinkPort {
  constructor(readonly resources = new ArtifactResourceScope()) {}
  close(): Promise<void> {
    return this.resources.close();
  }
  async inspect(input: InspectElfDebugLinkInput, options?: ExecutionOptions) {
    let partial: Evidence | undefined;
    try {
      return await this.resources.run(async () => {
        const accounting = { used: 0 };
        const image = await readStableArtifact(
          input.path,
          Math.min(input.max_file_bytes, bufferConstants.MAX_LENGTH),
          options?.signal,
          undefined,
          this.resources,
        );
        const parsed = parseElfDebugLink(
          image.bytes,
          { path: input.path, sha256: image.sha256, bytes: image.bytes.length },
          input,
          options?.signal,
          accounting,
        );
        if (!parsed.ok) throw parsed.error;
        const report = qualifiedReport(parsed.value, {
          path: input.path,
          sha256: image.sha256,
          bytes: image.bytes.length,
        });
        if (input.candidate_path === undefined) return ok(execution(report));
        partial = inlineReportEvidence(
          operation,
          execution(report),
          input,
          report,
          "derived",
        );
        const candidate = await readStableArtifact(
          input.candidate_path,
          Math.min(input.max_candidate_file_bytes, bufferConstants.MAX_LENGTH),
          options?.signal,
          undefined,
          this.resources,
        );
        const verified = verifyElfDebugCandidate(
          report,
          candidate.bytes,
          {
            path: input.candidate_path,
            sha256: candidate.sha256,
            bytes: candidate.bytes.length,
          },
          input,
          options?.signal,
          accounting,
        );
        if (!verified.ok) throw verified.error;
        return ok(
          execution(
            qualifiedReport(verified.value, report.artifact, {
              path: input.candidate_path,
              sha256: candidate.sha256,
              bytes: candidate.bytes.length,
            }),
          ),
        );
      });
    } catch (cause) {
      const field = partial === undefined ? "path" : "candidate_path";
      const cleanup =
        cause instanceof ArtifactReaderFailure
          ? cause.cleanup
          : cause instanceof AnalysisError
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
          (cause instanceof ElfNotesParseError && cause.kind === "cancelled") ||
          (cause instanceof ArtifactReaderFailure &&
            cause.reason === "cancelled") ||
          (cause instanceof Error && cause.name === "AbortError"))
      )
        return err(
          new AnalysisCancelledError(operation, {
            ...context,
            cause: options.signal.reason,
          }),
        );
      if (cause instanceof ElfNotesParseError) {
        if (cause.kind === "limit")
          return err(
            new AnalysisResourceConstraintError(
              operation,
              "memory",
              cause.message,
              {
                field,
                limit: cause.limit ?? "max_decoded_bytes",
                maximum: cause.maximum ?? input.max_decoded_bytes,
                ...(cause.required === undefined
                  ? {}
                  : { required: cause.required }),
              },
              {
                ...context,
                remediationAction: `Raise ${cause.limit ?? "max_decoded_bytes"} (CLI --${(cause.limit ?? "max_decoded_bytes").replaceAll("_", "-")}) or select smaller inputs. Unchanged limits reproduce this refusal; the expanded budget is shared by image and candidate.`,
              },
            ),
          );
        if (cause.kind === "unsupported")
          return err(
            new AnalysisUnsupportedTargetError(
              operation,
              input[field] ?? input.path,
              cause.message,
              context,
            ),
          );
        if (cause.kind === "cancelled")
          return err(new AnalysisCancelledError(operation, context));
        return err(
          new AnalysisInputError(operation, context, [
            { path: [field], reason: "invalid_value", message: cause.message },
          ]),
        );
      }
      if (cause instanceof ArtifactReaderFailure && cause.reason === "limit") {
        const knob =
          field === "path" ? "max_file_bytes" : "max_candidate_file_bytes";
        return err(
          new AnalysisResourceConstraintError(
            operation,
            "file-size",
            cause.message,
            {
              field,
              [knob]: input[knob],
              max_buffer_bytes: bufferConstants.MAX_LENGTH,
            },
            {
              ...context,
              remediationAction:
                input[knob] < bufferConstants.MAX_LENGTH
                  ? `Raise ${knob} (CLI --${knob.replaceAll("_", "-")}) or select a smaller file. Unchanged limits reproduce this refusal.`
                  : "Select a smaller file; complete retained source bytes exceed this Node host's Buffer representation.",
            },
          ),
        );
      }
      let error =
        cause instanceof AnalysisError
          ? cause
          : fileFailure(input[field] ?? input.path)(cause);
      if (error instanceof AnalysisInputError && field === "candidate_path")
        error = new AnalysisInputError(
          operation,
          context,
          error.issues.map((issue) => ({
            ...issue,
            path: [field, ...issue.path.slice(1)],
          })),
        );
      if (partial !== undefined) error.retainPartialObservation(partial);
      return err(error);
    }
  }
}
