import {
  SCOPE_TOKEN_BUCKETS,
  type EstimateProjectScopeInput,
  type ProjectScopeEstimate,
} from "./projectScope.js";
import { scopeDecimalText, scopeDecimalUnits } from "./scopeDecimal.js";

const scenarios = ["low", "central", "high"] as const;
type Scenario = (typeof scenarios)[number];
type Range = Record<Scenario, bigint>;
type Unknown = ProjectScopeEstimate["labor_cost"]["unknowns"][number];
interface Sum {
  values: Range;
  unknowns: Unknown[];
}
const sum = (): Sum => ({
  values: { low: 0n, central: 0n, high: 0n },
  unknowns: [],
});
const merge = (...items: Sum[]): Sum => {
  const result = sum();
  for (const item of items) {
    for (const scenario of scenarios)
      result.values[scenario] += item.values[scenario];
    result.unknowns.push(...item.unknowns);
  }
  return result;
};
const report = (value: Sum, places = 18) => ({
  known_subtotal: {
    low: scopeDecimalText(value.values.low, places),
    central: scopeDecimalText(value.values.central, places),
    high: scopeDecimalText(value.values.high, places),
  },
  complete: value.unknowns.length === 0,
  unknowns: value.unknowns,
});

/** Price only declared work, using exact input rates and disjoint usage buckets. */
export const estimateProjectScope = (
  input: EstimateProjectScopeInput,
): ProjectScopeEstimate => {
  const laborRates = new Map(
    input.labor_rates.map((r) => [r.role, r.hourly_rate]),
  );
  const modelRates = new Map(input.model_rates.map((r) => [r.model, r.rates]));
  const totalHours = sum(),
    totalLabor = sum(),
    totalAi = sum(),
    totalOther = sum();
  const spreads: { package_id: string; spread: bigint; complete: boolean }[] =
    [];
  const workPackages = input.work_packages.map((work) => {
    const hours = sum(),
      labor = sum(),
      ai = sum(),
      other = sum();
    const quantity = BigInt(work.quantity);
    const unknown = (component: string, reason: string): Unknown => ({
      package_id: work.id,
      component,
      reason,
    });
    for (const line of work.labor) {
      const rate = laborRates.get(line.role);
      if (line.hours_per_unit === null) {
        const missing = unknown(
          "labor:" + line.role,
          "Hours per unit are unknown.",
        );
        hours.unknowns.push(missing);
        labor.unknowns.push(missing);
        continue;
      }
      const zero = scopeDecimalUnits(line.hours_per_unit.high) === 0n;
      if (rate == null && !zero)
        labor.unknowns.push(
          unknown("labor:" + line.role, "Hourly rate is unknown."),
        );
      for (const scenario of scenarios) {
        const effort =
          scopeDecimalUnits(line.hours_per_unit[scenario]) * quantity;
        hours.values[scenario] += effort;
        if (rate != null)
          labor.values[scenario] += effort * scopeDecimalUnits(rate);
      }
    }
    for (const line of work.ai) {
      const rates = modelRates.get(line.model);
      for (const bucket of SCOPE_TOKEN_BUCKETS) {
        const usage = line.tokens_per_unit[bucket],
          rate = rates?.[bucket];
        if (usage === null) {
          ai.unknowns.push(
            unknown(
              "ai:" + line.model + ":" + bucket,
              "Token usage per unit is unknown.",
            ),
          );
          continue;
        }
        if (rate == null) {
          if (usage.high !== 0)
            ai.unknowns.push(
              unknown(
                "ai:" + line.model + ":" + bucket,
                "Price per million tokens is unknown.",
              ),
            );
          continue;
        }
        for (const scenario of scenarios)
          // Token count * nine-place rate / 1e6, represented in 18-place cost units.
          ai.values[scenario] +=
            BigInt(usage[scenario]) *
            quantity *
            scopeDecimalUnits(rate) *
            1000n;
      }
    }
    if (work.other_cost_per_unit === null)
      other.unknowns.push(
        unknown("other", "Other charges per unit are unknown."),
      );
    else
      for (const scenario of scenarios)
        other.values[scenario] +=
          scopeDecimalUnits(work.other_cost_per_unit[scenario]) *
          quantity *
          1_000_000_000n;
    const combined = merge(labor, ai, other);
    spreads.push({
      package_id: work.id,
      spread: combined.values.high - combined.values.low,
      complete: combined.unknowns.length === 0,
    });
    for (const [total, part] of [
      [totalHours, hours],
      [totalLabor, labor],
      [totalAi, ai],
      [totalOther, other],
    ] as const) {
      for (const scenario of scenarios)
        total.values[scenario] += part.values[scenario];
      total.unknowns.push(...part.unknowns);
    }
    return {
      id: work.id,
      title: work.title,
      quantity: work.quantity,
      unit: work.unit,
      labor_hours: report(hours, 9),
      labor_cost: report(labor),
      ai_api_cost: report(ai),
      other_cost: report(other),
      combined_cost: report(combined),
    };
  });
  const combined = merge(totalLabor, totalAi, totalOther);
  combined.unknowns.push(
    ...input.project.unscoped_work.map((reason) => ({
      package_id: null,
      component: "unscoped-work",
      reason,
    })),
  );
  spreads.sort((a, b) =>
    a.spread > b.spread ? -1 : a.spread < b.spread ? 1 : 0,
  );
  return {
    project_name: input.project.name,
    as_of: input.as_of,
    currency: input.currency,
    method: "bottom-up-scenarios",
    coverage: "caller-declared-work-packages",
    scenario_basis: input.scenario_basis,
    labor_hours: report(totalHours, 9),
    labor_cost: report(totalLabor),
    ai_api_cost: report(totalAi),
    other_cost: report(totalOther),
    combined_cost: report(combined),
    work_packages: workPackages,
    range_contributions: spreads.map((s) => ({
      package_id: s.package_id,
      known_cost_spread: scopeDecimalText(s.spread, 18),
      complete: s.complete,
    })),
    unscoped_work: input.project.unscoped_work,
    limitations: [
      "Conditional on caller scope, quantities, scenario assumptions, usage and dated rates; these inputs are not independently validated facts or a supplier quote.",
      "Low/central/high are ordered planning scenarios, not percentiles, confidence intervals or independent risk distributions. Range contributions show known high-minus-low costs, not causal sensitivity or statistical risk.",
      "Labor is person-hours, not elapsed calendar time. Costs are separate labor, AI/API and other charges in one currency; no FX, provider minimum billing, discounts, invoice rounding or tax is added unless represented in the supplied rates/other charges.",
      "Known subtotals omit unknown components. Complete applies only to declared components; unscoped work prevents a complete combined project total. Empty labor/AI arrays explicitly declare zero corresponding work.",
      "AI input buckets must be mutually exclusive and output must already include reasoning. Quantities/usage must include every planned call, context replay, retry and delegated call exactly once. Other billed modalities and tools belong in other charges or separately priced homogeneous model rows.",
      "No binary-size productivity assumption, paid call, target analysis, network price lookup or automatic invocation is performed. Re-estimate using measured pilots/analogies and actuals as the investigation develops.",
      "Arithmetic uses exact decimal strings without rounding: input rates/hours accept nine fractional places; multiplication may produce eighteen fractional cost places.",
    ],
  };
};
