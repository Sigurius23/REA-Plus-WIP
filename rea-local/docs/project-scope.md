# Project scope and cost estimates

Ask REA+ for an estimate when you need one. `estimate_project_scope` and CLI
`estimate-project-scope` calculate separate human labor and AI/API estimates from
explicit work packages, quantities and dated rates. They run locally without a
model, active target, network request or live pricing lookup. Ordinary analysis
does not invoke the calculator automatically.

```bash
rea estimate-project-scope /absolute/path/estimate.json --json
rea estimate-project-scope /absolute/path/estimate.json --evidence-output /new/estimate-evidence.json --json
```

The positional argument accepts inline JSON or a local JSON file. MCP accepts the
same object directly. Both return the same complete, derived Evidence, including
all supplied inputs and rate provenance. MCP retains it for get/export; CLI can
save a portable Evidence bundle without overwriting an existing file.

## Build the estimate

Define the objective, deliverables, exclusions and assumptions. Break the work
into independently explainable packages: inventory/extraction, feature tracing,
unresolved dependencies, verification and reporting, as applicable. List known
unquantified work under `project.unscoped_work`.

For every package, record a quantity/unit and a basis: measured pilot, relevant
analogy, actuals or explicit expert judgment. Record coherent low, central and
high scenario assumptions. A binary's byte size does not establish semantic
complexity, completeness or analyst productivity. If evidence is insufficient,
leave values unknown and suggest a bounded pilot. Update the estimate as pilots
and actuals become available. This follows the scope, work-breakdown, assumptions,
data and update practices in the [GAO guide](https://www.gao.gov/products/gao-20-195g)
and the estimation methods in [NASA's handbook](https://www.nasa.gov/wp-content/uploads/2020/07/ceh_appc.pdf).

All effort, usage and other charges in a package are **per unit**. `quantity`
multiplies them once. Use one currency for every price. Rate cards include their
own `as_of` date and `source`; a rate date cannot follow the estimate date. The
calculator does not fetch prices, convert currencies or decide whether a rate
is current. Supply your applicable agreement, provider tier and discounts.

## Human effort and API billing

For each role, supply ordered `hours_per_unit` decimal strings or null. Hourly
rates are decimal strings or null; an absent role price also remains unknown.
Person-hours measure effort; they do not forecast calendar duration or assume
parallelism.

For each model/billing profile, supply ordered token counts in four disjoint
buckets: `uncached_input`, `cached_input`, `cache_write` and `output`. Prices are
per million tokens. Normalize the provider's actual billing counters once:
some APIs include cached tokens in total input. Output already includes reasoning
when reported that way; do not add it again. [OpenAI's usage guide](https://developers.openai.com/api/docs/guides/agents-api/observability)
documents these relationships and accounting across agent/model calls.

Include root and delegated calls, retries, repeated context and tool results in
the per-unit usage. `billing_basis` explains that accounting. Separate rows may
represent different models or pricing profiles. Charges for tools, other
modalities, storage, compute, provider billing minima or tax belong in
`other_cost_per_unit` when applicable. Explicitly enter zero when none apply.

The formulas, evaluated separately for each scenario, are:

- Labor: sum of quantity × hours per unit × hourly rate.
- AI/API: sum of quantity × billable tokens per unit × bucket price /1,000,000.
- Other: sum of quantity × other cost per unit.

Input money/hours support18 integer and nine fractional decimal places. Token
counts and quantities are safe JSON integers; quantity is positive. Exact
integer arithmetic preserves up to18 fractional cost places without floating
point or invoice rounding. Negative values, unordered scenarios, duplicate
identities, unsupported pricing units and extra reasoning buckets are refused.

## Read the result

Use [the complete illustrative input](./examples/project-scope.json) as a template;
its rates and pilot are invented examples, not current prices or measurements.
It produces:

| Estimate           |     Low | Central |     High |
| ------------------ | ------: | ------: | -------: |
| Human person-hours |     2.5 |       5 |       10 |
| Human labor, EUR   |  250.25 |   500.5 |     1001 |
| AI/API, EUR        |   0.346 |   0.609 |    0.992 |
| Other charges, EUR |     0.2 |     0.4 |      0.6 |
| Combined, EUR      | 250.796 | 501.509 | 1002.592 |

Each estimate has a `known_subtotal`, `complete` flag and explicit unknown
components. A zero known subtotal with unknown rates is **not free work**.
Null means unknown; zero is a declaration. Empty labor/AI arrays explicitly
state that no corresponding work is included. Known zero usage needs no price.
Completeness applies only to declared components; unscoped work makes the
combined project total incomplete.

`range_contributions` ranks each package's known high-minus-low cost spread.
It helps identify which declared package to refine first, while marking incomplete
contributions. These are conditional planning scenarios, not percentiles,
confidence intervals, causal sensitivity or a supplier quote. Scope/basis
statements remain caller assertions; Evidence authenticates the calculation's
inputs and result, not the truth of an alleged pilot measurement.
