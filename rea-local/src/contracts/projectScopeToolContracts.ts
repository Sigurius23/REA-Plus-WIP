import {
  estimateProjectScopeInputSchema,
  projectScopeEstimateSchema,
} from "../domain/projectScope.js";
import { toolContractMetadata } from "./toolEffects.js";
import type { ToolContract } from "./toolContractTypes.js";
import { evidenceResultOf } from "./toolOutputSchemaPrimitives.js";

/** Conditional planning is a distinct, explicitly requested analyst outcome. */
export const PROJECT_SCOPE_TOOL_CONTRACTS = [
  {
    name: "estimate_project_scope",
    ...toolContractMetadata("estimate_project_scope"),
    kind: "application",
    description:
      "Calculate project scope and separate human labor/person-hours and AI/API cost estimates only when the user requests an estimate. Supply objective, deliverables, exclusions, assumptions, unscoped work, ordered low/central/high scenario bases, work-package quantities and pilot/analogy/expert/actuals evidence. Hours/token usage/other charges are per unit; quantity multiplies them once. Use one currency and dated caller rate cards: labor per hour, each model billing bucket per million tokens. Uncached input, cache reads and cache writes are mutually exclusive; output already includes reasoning. Include all planned calls, context replay, retries and delegated calls once. Missing usage/rates stay unknown with known subtotals; explicit zero differs from null and empty labor/AI arrays declare none. Returns exact decimal costs, separate subtotals, completeness, unknown components and per-package cost-range contributions with full input provenance. Not a quote, statistical confidence interval, binary-size productivity model or elapsed-time prediction. Re-estimate with measured pilots/actuals. No target, paid model call, network/pricing lookup or automatic invocation; tool is conditional arithmetic, not automatic discovery of all project work.",
    inputSchema: estimateProjectScopeInputSchema,
    outputSchema: evidenceResultOf(projectScopeEstimateSchema),
    examples: [
      {
        title: "Estimate one measured offline analysis work package",
        input: {
          project: {
            name: "Offline analysis pilot",
            objective: "Explain one native feature",
            deliverables: ["Source-bound feature report"],
            exclusions: ["Live account testing"],
            assumptions: ["Static tools are already installed"],
            unscoped_work: [],
          },
          as_of: "2026-12-07",
          currency: "USD",
          scenario_basis: {
            low: "One routine, direct calls",
            central: "Two routines and one unresolved call",
            high: "Additional alias tracing and verification",
          },
          labor_rates: [
            {
              role: "analyst",
              hourly_rate: "100",
              as_of: "2026-12-07",
              source: "Illustrative caller rate, not market data",
            },
          ],
          model_rates: [],
          work_packages: [
            {
              id: "feature",
              title: "Trace and verify feature",
              quantity: 1,
              unit: "feature",
              basis: {
                method: "pilot",
                description:
                  "Illustrative prior feature pilot; replace with actual measurements",
                references: [],
              },
              labor: [
                {
                  role: "analyst",
                  hours_per_unit: { low: "2", central: "4", high: "8" },
                },
              ],
              ai: [],
              other_cost_per_unit: { low: "0", central: "0", high: "0" },
            },
          ],
        },
      },
    ],
  },
] as const satisfies readonly ToolContract[];
