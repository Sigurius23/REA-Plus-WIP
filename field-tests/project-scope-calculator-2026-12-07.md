# On-request project scope and separate cost estimates — 2026-12-07

`estimate_project_scope` / CLI `estimate-project-scope` implements the user's
request for both human labor and AI/API estimates, separately. It is conditional
local calculation from caller inputs, not an automatic analysis-completeness or
binary-size productivity model. The skill routes explicit estimate requests to
this tool; ordinary analysis does not invoke it automatically.

The [guide](../rea-local/docs/project-scope.md) and complete illustrative JSON
show scope/deliverables/exclusions, known unscoped work, package quantities and
pilot/analogy/expert/actuals bases. Coherent low/central/high scenarios and dated
single-currency rate cards retain assumptions and price provenance. Missing
hours, usage and prices remain null/unknown with known subtotals; unscoped work
blocks a complete combined project total. Human person-hours do not forecast
calendar time. Cost spreads are conditional high-minus-low contributions, not
percentiles or statistical/causal sensitivity.

The method draws on the [GAO guide](https://www.gao.gov/products/gao-20-195g)'s
scope, technical baseline, work breakdown, assumptions, data, risk and actuals
update practices, plus [NASA's estimation methods](https://www.nasa.gov/wp-content/uploads/2020/07/ceh_appc.pdf).
The [provider usage guide](https://developers.openai.com/api/docs/guides/agents-api/observability)
supports disjoint input/cache accounting, reasoning inside output and accounting
across calls. The tool fetches no prices and calls no model; example rates and
pilot descriptions are explicitly illustrative, not current provider prices or
real measurements. The original research receipt remains unchanged and is
superseded by `implementation-status.json` for delivery status.

Input money/hours are exact nonnegative decimal strings with up to18 integer
and nine fractional places; costs can retain18 fractional places. BigInt units
avoid floating point and invoice rounding. AI prices apply per million tokens;
usage covers uncached input, cache reads, cache writes and output exactly once,
including retries, delegated calls and repeated context. The strict input has no
extra reasoning bucket. Other charges explicitly represent tools, compute,
provider minima or tax when applicable; effective rates can include discounts. Caller basis assertions are
preserved, not independently authenticated as measured pilots.

The independent Python Decimal oracle uses precision120 and no product imports.
Its frozen36-case receipt SHA256 is
`1815071f24e2d4bb747bb827dae5848d1f79d4bf2515e3911faf3fe396479132`.
Hand arithmetic independently cross-checks the base labor/API totals and1e-18
labor/1e-15 token-cost contributions. Cases include partial/all-unknown inputs,
explicit zeros, missing prices, unscoped work, quantities, ranked contributions,
caller whitespace/Unicode preservation and values beyond floating-point integer
precision. Twenty invalid cases cover dates, identities, arithmetic domain,
ordering, unsupported pricing units and double-counted reasoning fields.

The public SDK MCP run records41 calls:16 complete-or-partial estimates,
20 intended refusals, three reader regressions, get and export. Every result's
amounts, completeness and unknown-component ownership match the independent
oracle; parameters retain the complete original input. The output is derived,
analyst-inference Evidence with no invented executable subject. All20 retained
records match whole get/export bundles, including the entropy regression's
retained full parent. Converted advertised schemas, SDK output schemas, text/
structured content, Evidence authentication and clean process lineage pass.

CLI qualification records38 calls:16 whole MCP Evidence pairs,20 typed input
refusals, one portable complete Evidence export and one invalid-JSON refusal.
SDK validation envelopes and CLI typed failures are distinguished rather than
claimed byte-identical. Two focused cancellation cases retain exact null/object
abort reasons before parsing. Existing entropy filesystem, devicetree and Chromium
MCP/CLI acceptance checks bring the focused total to20 passing tests.

Documentation generation first caught a missing family registration for the new
tool; this is corrected. Review also confirmed an existing provider-catalog bug:
five standalone diagnostic tools were attributed to `pwntools-elf`. Shared
provider constants now own both real execution Evidence and catalog metadata.
Compiled before/after comparisons establish all five corrections and the new
calculator mapping; the four actual pwntools operations remain assigned there.
Three historical reader Evidence records remain whole-identical, and Chromium
public acceptance tests pass. This metadata repair is OPEN_TASKS item81.

Final runtime attempt02 contains2000 frozen files. Attempt01 predates catalog
registration/identity corrections and made no public capability claim. Shipping
files and source fingerprints match the final frozen runtime. Types/lint,
formatting, unused-code, architecture, generated docs and discovery gates pass;
the installed-package gate passes with212 tools/six prompts, with complete
receipts in `package-final.log` and `package-verification.json`.
The earlier root-CWD package invocation and initial field-verifier expectation
mismatches are retained as unqualified attempts. No new target analysis, Arc/UI
execution, paid call, account access or external price request occurs in this
qualification. The existing upstream integration and broader Arc work remain open.
