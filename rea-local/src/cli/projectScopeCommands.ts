import { z } from "incur";
import type { Logger } from "pino";
import { calculateProjectScope } from "../application/ProjectScopeService.js";
import { CLI_COMMANDS } from "../cliCommandNames.js";
import { parseCliJsonInput } from "../cliJsonInput.js";
import { logCliCommand } from "../cliLogging.js";
import { projectAnalysisError } from "../domain/analysisErrorProjection.js";
import { jsonValueSchema } from "../domain/jsonValue.js";
import { runCliRetainedAnalysis } from "./retainedAnalysis.js";
import type { CliInstance } from "./types.js";

/** One-shot conditional scope calculation with optional portable Evidence. */
export const registerProjectScopeCommands = (
  cli: CliInstance,
  logger: Logger,
): void => {
  cli.command(CLI_COMMANDS.estimateProjectScope, {
    description:
      "Estimate requested project labor and AI/API costs from explicit work packages and rates",
    args: z.object({
      inputJson: z
        .string()
        .describe("Inline estimate JSON or local JSON file path"),
    }),
    options: z.object({
      evidenceOutput: z
        .string()
        .min(1)
        .optional()
        .describe("New portable Evidence bundle for this estimate"),
    }),
    run: ({ args, options }) =>
      logCliCommand(logger, CLI_COMMANDS.estimateProjectScope, () =>
        runCliRetainedAnalysis(
          async (signal) => {
            const input = await parseCliJsonInput(
              args.inputJson,
              "estimate_project_scope",
            );
            if (!input.ok) return input.error;
            const result = calculateProjectScope(input.value, { signal });
            return jsonValueSchema.parse(
              result.ok ? result.value : projectAnalysisError(result.error),
            );
          },
          {
            operation: "estimate_project_scope",
            detail: "complete",
            evidenceOutput: options.evidenceOutput,
          },
        ),
      ),
  });
};
