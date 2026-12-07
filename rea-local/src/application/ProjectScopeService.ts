import { PROJECT_SCOPE_PROVIDER } from "./InvestigationProviders.js";
import type { ExecutionOptions } from "./AnalysisProvider.js";
import { AnalysisCancelledError } from "../domain/analysisErrorCore.js";
import { createEvidence } from "../domain/evidence.js";
import { estimateProjectScope } from "../domain/estimateProjectScope.js";
import { analysisInputErrorFromIssues } from "../domain/inputIssueProjection.js";
import { estimateProjectScopeInputSchema } from "../domain/projectScope.js";
import { err, ok } from "../domain/result.js";

/** Shared on-request calculation; never analyzes a target or calls a paid model. */
export const calculateProjectScope = (
  rawInput: unknown,
  options?: ExecutionOptions,
) => {
  const operation = "estimate_project_scope";
  if (options?.signal?.aborted)
    return err(
      new AnalysisCancelledError(operation, { cause: options.signal.reason }),
    );
  const parsed = estimateProjectScopeInputSchema.safeParse(rawInput);
  if (!parsed.success)
    return err(
      analysisInputErrorFromIssues(operation, parsed.error.issues, rawInput, {
        cause: parsed.error,
      }),
    );
  const result = estimateProjectScope(parsed.data);
  return ok(
    createEvidence(undefined, PROJECT_SCOPE_PROVIDER, {
      operation,
      predicateType: "rea.project-scope-estimate",
      parameters: parsed.data,
      result,
      confidence: "derived",
      authority: "analyst-inference",
      subjectUnavailableReason:
        "This is a conditional calculation over caller-declared project inputs, not an observation of one executable artifact.",
      limitations: result.limitations,
    }),
  );
};
