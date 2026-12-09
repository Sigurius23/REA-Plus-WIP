import { ArtifactResourceScope } from "../../artifacts/ArtifactResourceScope.js";
import type { ExecutionOptions } from "../../application/AnalysisProvider.js";
import {
  AnalysisInputError,
  AnalysisResourceConstraintError,
  AnalysisUnsupportedTargetError,
} from "../../domain/analysisErrorCore.js";
import {
  machoFunctionStartsSchema,
  machoFunctionStartsMatchesSelection,
  type InspectMachoFunctionStartsInput,
} from "../../domain/native/machoFunctionStarts.js";
import { MACHO_FUNCTION_STARTS_PROVIDER } from "../../application/InvestigationProviders.js";
import type { MachoFunctionStartsPort } from "../../application/binaryDiagnostics/MachoFunctionStartsPort.js";
import { inspectStreamedFileReport } from "../StreamedFileReport.js";
import {
  MachoFunctionStartsFailure,
  parseMachoFunctionStarts,
} from "./MachoFunctionStarts.js";
/** No engine, implicit file lookup or target execution; descriptor ownership is shared with streamed readers. */
export class MachoFunctionStartsProvider implements MachoFunctionStartsPort {
  constructor(readonly resources = new ArtifactResourceScope()) {}
  close(): Promise<void> {
    return this.resources.close();
  }
  inspect(input: InspectMachoFunctionStartsInput, options?: ExecutionOptions) {
    return inspectStreamedFileReport(
      this.resources,
      {
        operation: "inspect_macho_function_starts",
        provider: MACHO_FUNCTION_STARTS_PROVIDER,
        label: "Mach-O linker metadata",
        predicate: "rea.macho-function-starts-source-read",
        schema: machoFunctionStartsSchema,
        parse: parseMachoFunctionStarts,
        matches: (r, i, a) =>
          r.artifact.path === a.path &&
          r.artifact.sha256 === a.sha256 &&
          r.artifact.bytes === a.bytes &&
          machoFunctionStartsMatchesSelection(r, i),
        format: () => "mach-o",
        limitations: (r) => r.limitations,
        expectedFailure: (cause, context) => {
          if (!(cause instanceof MachoFunctionStartsFailure)) return undefined;
          if (cause.kind === "budget")
            return new AnalysisResourceConstraintError(
              "inspect_macho_function_starts",
              cause.field === "max_entries" || cause.field === "max_read_bytes"
                ? "cpu"
                : "memory",
              cause.message,
              {
                limit: cause.field ?? "unknown",
                maximum: cause.maximum ?? 0,
                ...(cause.required === undefined
                  ? {}
                  : { required: cause.required }),
              },
              {
                ...context,
                remediationAction:
                  cause.field === "max_output_bytes"
                    ? "Raise max_output_bytes (CLI --max-output-bytes) or lower limit/select one returned kind. Unchanged output limits reproduce this refusal; higher budgets increase retained output."
                    : `Raise ${cause.field} (CLI --${cause.field?.replaceAll("_", "-")}) or select smaller metadata tables. Every admitted declaration is scanned independently of the returned page; unchanged scan limits reproduce this refusal.`,
              },
            );
          if (cause.kind === "selection")
            return new AnalysisInputError(
              "inspect_macho_function_starts",
              context,
              [
                {
                  path: [cause.field ?? "architecture"],
                  reason: "invalid_value",
                  message: cause.message,
                },
              ],
            );
          return new AnalysisUnsupportedTargetError(
            "inspect_macho_function_starts",
            input.path,
            cause.message,
            context,
          );
        },
      },
      input,
      options,
    );
  }
}
