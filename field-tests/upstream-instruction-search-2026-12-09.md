# Upstream instruction search qualification — 2026-12-09

Implemented `search_instructions` and CLI `search-instructions` from reviewed
upstream `9d27f774837753b84c83e0dbbdf9e5bd595552b7`, adapted to REA+'s named
contracts, Ghidra inventory adapter, Evidence/session lifecycle and direct CLI.
This adds a query that byte search and single-instruction inspection did not
provide. The source pin is the December9 review, not a claim of full current-main
parity. See [the user guide](../rea-local/docs/instruction-search.md).

The operation searches existing Listing instruction starts by whole mnemonic,
per-operand text and/or decoded Scalar. It preserves exact 64-bit input strings,
both scalar readings and widths, separate text/scalar operand indices, raw
instruction bytes and containing functions. Every criterion must match one
instruction; criteria can match different operands. Address-valued branch/call
targets, unlisted bytes, loaded values and split constants are not scalar matches.
Selection is one analyzed function body, inclusive bounds in one space, or loaded
initialized non-overlay memory. Skipped blocks and page-local examined coverage
remain explicit. No app, helper, shipped JavaScript, UI, account, profile, service,
URL or fixture was executed. Ghidra imported private static copies only.

## Local integration choices and fixes

- Use explicit per-call `max_instructions` rather than pulling in upstream's
  separate v7 settings subsystem. The default is100,000 evaluated instructions;
  the response names the actual parameter and value. `limit` defaults to100.
  The only schema upper bound is Java's integer/array-index representation,
  2,147,483,647; memory and transport limits remain separate. A real request
  with limit1001 succeeds on both architectures without allocating1001 matches.
- Reuse the local byte search's analyzed Program-generation commitment in cursor
  identity, with live revalidation rather than cached result replay. Target,
  profile, query, scope and document also bind; budgets may change. The error
  identifies cursor repair without guessing the differing identity component.
- Stop before evaluating another instruction at the match limit. The inspected
  upstream source evaluated a further matching instruction before returning its
  continuation, without including that evaluation in the reported count. Local
  page counts cover every evaluated instruction. An empty final continuation
  page is possible when only nonmatching instructions remain.
- Preserve `matched_text_operand` separately from the scalar-preferred
  `matched_operand`. The native fixture proves different operands can satisfy
  the criteria on one instruction. The schema checks scope ranges, match
  membership, operand indices, count/budget and completion consistency, and
  permits Ghidra's nonnegative scalar width including zero.
- The first unpublished Java draft omitted `FunctionManager`'s import; the real
  provider caught it and the producing source was corrected. Boundary test
  expectations were also corrected to include schema-defaulted parameters and
  the existing `unreadable_output` error code. Later recorder failures came from
  incorrect complete-bundle arguments and its `result` envelope assumption;
  they were verifier defects, not product defects. Their transcripts/runtimes
  remain separate. Nothing was patched inside a frozen runtime.

These are integration improvements and unpublished draft failures. They are not
claims of previously shipped local instruction-search regressions. Upstream
behavior above was reviewed in source, not executed through an upstream provider.
Item87 in [OPEN_TASKS](../OPEN_TASKS.md) records the producing fixes.

## Real public workflow

Final immutable runtime:
`rea-local/.cache/upstream-instruction-search-runtime-2026-12-09-attempt03`
(2035 hashed files). Earlier frozen attempts remain unchanged. The initial Java
import failure was recorded against the working-tree draft, not a frozen build.
The real-provider lane
is `npm run verify:ghidra:instruction-search`; the final run supplied the retained
fixture source to the frozen script. It uses installed Apple Clang21.0.0,
LLVM23.1.6, Ghidra12.1.4 and OpenJDK27; nothing was installed.

The retained [source fixture](../rea-local/tests/conformance/ghidra/instruction-search.S)
was linked as x86-64 and ARM64 Mach-O libraries and never launched. Independent
LLVM listings supply all18 instruction addresses and bytes. `nm` supplies the
exact selected entry/data/BSS addresses; expected scalar semantics come from the
authored assembly. Binary hashes and compiler/disassembler versions are retained
in `producer.json` and the per-architecture oracle receipts. Compiled fixture
binaries stay local and are excluded from Git.

Final run: **88 MCP calls** (46 x86-64,42 ARM64), **eight complete CLI/MCP Evidence
pairs**, and canonical whole-record get/export comparisons. Cases include:

- Whole/case-sensitive/regex mnemonic matching; exact64-bit signed and unsigned
  values; 32-bit all-ones readings; masks, displacements and combined operands.
- Address-target exclusion and contradictory AND filters; procedure, bounded,
  program, data, BSS, outside-program and x86 interior-start selections.
- Match pagination and instruction-budget pagination, resuming with changed
  limits, without lost/duplicated instruction starts. Nine examined instructions
  sum across each fixture's complete page chain.
- Cursor changes from different queries and actual metadata renaming; live
  revalidation rejects the old generation. Searches preserve function Listing
  and body observations before the metadata edit.
- Malformed criteria, scalar overflow/type, orphan mask, conflicting scopes,
  zero budget, invalid Java regex and reversed bounds; subsequent valid calls
  succeed. Direct CLI malformed queries are additionally refused before
  admitting a nonexistent target (four retained cases).
- Idempotent close, unchanged source hashes and token-verified empty descendant
  sets after owned cleanup. This is a point-in-time cleanup observation, not a
  claim that no children were ever launched.

Six focused MCP-boundary tests (new search plus existing byte search), package
checks (218 tools/six prompts), docs, typecheck/lint/format, knip, module and
architecture guards pass. Discovery assigns all1048 test files exactly once;
this is test-runner discovery, not a model tool-selection evaluation. Duplication
remains2.57%, below the unchanged2.6% threshold. The optional full `check:pr` and
model-selection trials were not run.

## Saved Arc control

The cold Arc session made17 MCP calls. Ten pages cover **all2518 reducer
instructions /10072 bytes**, with no gaps or duplicate starts; every instruction
address and byte sequence equals independent LLVM disassembly of
`0x1012a571c..0x1012a7e73`. The exact `ret` query finds one instruction and reports
all2518 starts examined. A32-instruction negative page remains incomplete and
truncated, and a query-changed cursor is refused.

The reducer's whole raw and normalized results, subject, provider, parameters
and limitations equal the previous kernel-config checkpoint. Its cold Evidence
ID is `ev_d33ab50fa4759608d2afa6da8276bcf9b9128f5c04e00df3478fc04bb837572b`.
The earlier `ev_bcfa3e366648082260ed2ab30da7249c57dcbbe533fb703fde67914c3c471321`
is not claimed identical: the new instruction-search contract revision, bridge
hash, checkpoint key/source and dependent profile/Evidence digests legitimately
change. Independent verification enumerates the actual changed profile paths.

The new private packed Program has a workspace-local hash-verified backup;
`arc-checkpoint-backup.json` identifies its exact source, metadata and108,444,376
stored bytes. No packed Program is committed. A separate warm-restore control
adds six MCP calls, checks the same whole raw/normalized reducer, and rejects a
cursor from the cold profile. Its stable source-bound reducer Evidence ID is
`ev_e26441eda7788364349446c3076b77c293e7b2d9fd93431ebf3a4a08495ea3f1`.
Both original checkpoint and workspace backup still match the recorded packed
Program SHA256. This preserves static analysis state; it is not Arc runtime persistence.

The independent [verifier](upstream-instruction-search-2026-12-09/verify_final.py)
imports no REA+ modules. It checks final runtime/source hashes, LLVM byte/coverage
oracles, whole public Evidence, exported records, source identity and qualified
Arc profile changes. `independent-verification.json` holds its final receipt, SHA256
`0b1470546d2e49caef27facadbe458e05b10406290b6e9d3aaffb9c654c49d3c`.

Other instruction architectures, Windows, overlays, custom discontiguous body
fixtures and search-specific mid-execution cancellation stress are unqualified
by this lane. Existing Ghidra cancellation ownership remains shared; this report
makes no new real-cancellation stress claim. Additional imported runtime settings
and v7 delivery/error semantics remain separate integration scope. Arc durable
persistence and broader browser-feature recovery remain open.
