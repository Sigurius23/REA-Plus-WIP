import { z } from "zod";
import { scopeDecimalUnits } from "./scopeDecimal.js";

const text = z
  .string()
  .min(1)
  .refine((value) => value.trim().length > 0, {
    message: "Expected nonblank text.",
  });
const decimal = z
  .string()
  .regex(/^(?:0|[1-9][0-9]{0,17})(?:\.[0-9]{1,9})?$/u)
  .describe(
    "Nonnegative exact decimal text, up to18 integer and9 fractional digits; no exponent or rounding.",
  );
const amountRange = z
  .strictObject({ low: decimal, central: decimal, high: decimal })
  .refine(
    (r) => {
      // Format failures already have field issues; never send invalid literals
      // to BigInt merely because a nonfatal child refinement also ran.
      if (!Object.values(r).every((value) => decimal.safeParse(value).success))
        return true;
      return (
        scopeDecimalUnits(r.low) <= scopeDecimalUnits(r.central) &&
        scopeDecimalUnits(r.central) <= scopeDecimalUnits(r.high)
      );
    },
    { message: "Scenarios must satisfy low <= central <= high." },
  );
const tokens = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const tokenRange = z
  .strictObject({ low: tokens, central: tokens, high: tokens })
  .refine((r) => r.low <= r.central && r.central <= r.high, {
    message: "Scenarios must satisfy low <= central <= high.",
  });

/** Mutually exclusive billing buckets, with reasoning already included in output. */
export const SCOPE_TOKEN_BUCKETS = [
  "uncached_input",
  "cached_input",
  "cache_write",
  "output",
] as const;
const tokenUsage = z.strictObject({
  uncached_input: tokenRange.nullable(),
  cached_input: tokenRange.nullable(),
  cache_write: tokenRange.nullable(),
  output: tokenRange.nullable(),
});
const tokenRates = z.strictObject({
  uncached_input: decimal.nullable(),
  cached_input: decimal.nullable(),
  cache_write: decimal.nullable(),
  output: decimal.nullable(),
});

/** Explicit bottom-up project scope; null means unknown, while zero is a declaration. */
export const estimateProjectScopeInputSchema = z
  .strictObject({
    project: z.strictObject({
      name: text,
      objective: text,
      deliverables: z.array(text).min(1),
      exclusions: z.array(text),
      assumptions: z.array(text),
      unscoped_work: z
        .array(text)
        .describe(
          "Known work not yet quantified; prevents a complete project total.",
        ),
    }),
    as_of: z.iso.date(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/u)
      .describe(
        "One caller-selected currency for every rate and cost; no FX conversion.",
      ),
    scenario_basis: z.strictObject({ low: text, central: text, high: text }),
    labor_rates: z.array(
      z.strictObject({
        role: text,
        hourly_rate: decimal.nullable(),
        as_of: z.iso.date(),
        source: text,
      }),
    ),
    model_rates: z.array(
      z.strictObject({
        model: text,
        per_tokens: z.literal(1000000),
        rates: tokenRates,
        as_of: z.iso.date(),
        source: text,
      }),
    ),
    work_packages: z
      .array(
        z.strictObject({
          id: text,
          title: text,
          quantity: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
          unit: text,
          basis: z.strictObject({
            method: z.enum(["pilot", "analogy", "expert", "actuals"]),
            description: text,
            references: z.array(text),
          }),
          labor: z.array(
            z.strictObject({
              role: text,
              hours_per_unit: amountRange.nullable(),
            }),
          ),
          ai: z.array(
            z.strictObject({
              model: text,
              tokens_per_unit: tokenUsage,
              billing_basis: text.describe(
                "How all calls, repeated context, retries and delegated calls are included; input buckets must not overlap and output includes reasoning.",
              ),
            }),
          ),
          other_cost_per_unit: amountRange
            .nullable()
            .describe(
              "Tools, compute, storage, tax or other charges, in the same currency; explicit zero if none.",
            ),
        }),
      )
      .min(1),
  })
  .superRefine((input, ctx) => {
    for (const [collection, field] of [
      ["labor_rates", "role"],
      ["model_rates", "model"],
      ["work_packages", "id"],
    ] as const) {
      const seen = new Set<string>();
      input[collection].forEach((row, i) => {
        const key =
          field === "role" && "role" in row
            ? row.role
            : field === "model" && "model" in row
              ? row.model
              : "id" in row
                ? row.id
                : "";
        if (seen.has(key))
          ctx.addIssue({
            code: "custom",
            path: [collection, i, field],
            message:
              "Duplicate identity would make ownership or pricing ambiguous.",
          });
        seen.add(key);
      });
    }
    for (const collection of ["labor_rates", "model_rates"] as const)
      input[collection].forEach((row, i) => {
        if (row.as_of > input.as_of)
          ctx.addIssue({
            code: "custom",
            path: [collection, i, "as_of"],
            message: "Rate date cannot be later than estimate date.",
          });
      });
    input.work_packages.forEach((work, i) => {
      for (const [collection, field] of [
        ["labor", "role"],
        ["ai", "model"],
      ] as const) {
        const seen = new Set<string>();
        work[collection].forEach((row, j) => {
          const key = "role" in row ? row.role : row.model;
          if (seen.has(key))
            ctx.addIssue({
              code: "custom",
              path: ["work_packages", i, collection, j, field],
              message:
                "Combine repeated roles/models in this work package to avoid double counting.",
            });
          seen.add(key);
        });
      }
    });
  });
export type EstimateProjectScopeInput = z.output<
  typeof estimateProjectScopeInputSchema
>;

const exactRange = z.strictObject({
  low: z.string().regex(/^\d+(?:\.\d+)?$/u),
  central: z.string().regex(/^\d+(?:\.\d+)?$/u),
  high: z.string().regex(/^\d+(?:\.\d+)?$/u),
});
const missing = z.strictObject({
  package_id: text.nullable(),
  component: text,
  reason: text,
});
const estimate = z.strictObject({
  known_subtotal: exactRange,
  complete: z.boolean(),
  unknowns: z.array(missing),
});
const totals = {
  labor_hours: estimate,
  labor_cost: estimate,
  ai_api_cost: estimate,
  other_cost: estimate,
  combined_cost: estimate,
};

/** Conditional exact arithmetic, not a quote, statistical interval or elapsed-time forecast. */
export const projectScopeEstimateSchema = z.strictObject({
  project_name: text,
  as_of: z.iso.date(),
  currency: z.string(),
  method: z.literal("bottom-up-scenarios"),
  coverage: z.literal("caller-declared-work-packages"),
  scenario_basis: z.strictObject({ low: text, central: text, high: text }),
  ...totals,
  work_packages: z.array(
    z.strictObject({
      id: text,
      title: text,
      quantity: tokens,
      unit: text,
      ...totals,
    }),
  ),
  range_contributions: z.array(
    z.strictObject({
      package_id: text,
      known_cost_spread: z.string(),
      complete: z.boolean(),
    }),
  ),
  unscoped_work: z.array(text),
  limitations: z.array(text),
});
export type ProjectScopeEstimate = z.output<typeof projectScopeEstimateSchema>;
