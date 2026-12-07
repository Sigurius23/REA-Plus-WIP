# ELF dependency declarations — 2026-12-07

The standalone `inspect_elf_dependencies` / CLI `inspect-elf-dependencies` slice
of OPEN_TASKS item62 is implemented and qualified. Item62 and the broader offline
Arc investigation remain open. This block does not execute a selected binary,
loader, library, interpreter, target script or application UI.

The existing pwntools layout bridge already exposes basic NEEDED/interpreter
facts. The new portable reader adds focused ordered declarations, search-path
spelling/empty components/tokens, SONAME/filter/audit names, full-width raw flags
and unknown dynamic rows, GNU requirements/definitions and versioned undefined
imports. Both ELF classes/byte orders and extended table numbering are covered.
DT pointers own load-time selections; raw relevant sections remain evidence when
unselected. Exact integer mapping rejects conflicts and BSS overlaps. Encoded
sections, count disagreements, malformed chains and unavailable version indices
remain explicit. Symbol counting qualifies matching sections, SysV/GNU hash and
modern DT_SYMTABSZ; DT_SYMTAB_SHNDX can resolve an explicit extended section index.
Numeric version maxima remain conditional derivations.

The [dynamic format](https://gabi.xinuos.com/elf/08-dynamic.html) and
[GNU version format](https://sourceware.org/gnu-gabi/program-loading-and-dynamic-linking.txt)
are the primary layout references. [The user guide](../rea-local/docs/elf-dependencies.md)
records all caller budgets, read-window semantics, supported interpretation and
unknowns. There is no host library search, cache/environment lookup, network,
transitive resolution, relocation binding or loadability/ABI compatibility claim.

## Independent inputs and reproduced issues

All receipts precede their corresponding product observations. The main39-case
Python struct recipe creates inert byte carriers, not linker-produced programs.
Supplements add conflicting mappings/BSS, malformed/ambiguous version records,
ET_EXEC, compression, disagreeing section extents,140001 empty search-path
components and50000 numeric version components.53 inert carriers supply55 cases;
three distributed WHOOP libraries add three real ELF32 ARM cases. They are read
only from the explicitly supplied XAPK/APK members, with SHA-256 at every layer.
Installed LLVM23.1.6 observations were captured before product output. There is
no new source-built linked-image or runtime ABI claim from these carriers.

| Receipt | SHA-256 |
| --- | --- |
| `fixture-oracles.json` | `9ed45a1160c36177875d04454afec49b0fe9574af514caa1e480f7d5e1012df7` |
| `supplement-oracles.json` | `635f6be9cb42195931156742fda894a88528ff4e3ac61fe56e696ba35a3806b0` |
| `string-size-oracles.json` | `24e74869ef896da2e7dc0bc2b88809e5c9dcfbeaab901e39f5ccd1c42e1956f0` |
| `version-budget-oracles.json` | `7f3ac410ba9cdbc136a26f7ffe7a6d0d69211eaf7568ec13758aa8973944085a` |
| `version-threshold-oracles.json` | `90de22fe8cb222de8a3df7a7920c49fc2d0045a13304c5578c18398e02f4240e` |
| `vendor-oracles.json` | `39d1df86eb98a3b4aa3f0561718ec795e1d3639761c197bdec77d17e37a385b3` |

`probe_upstream.mjs` transpiles34 reachable modules from the saved November24
upstream tree with the already-installed TypeScript5.9.3 compiler; it does not
fetch or modify that tree. Five complete parser controls establish that absent
DT_STRTAB, DT_SYMTAB and version tags still select section metadata, without
issues, and that SHN_XINDEX causes one explicitly resolvable import to be
omitted. `upstream-probe.json` records exact source hashes and results. These
claims concern that frozen baseline, not a fresh audit of upstream HEAD.

Local draft qualification caught the missing defined-symbol version slot not
marking coverage partial. The parser now checks the entire admitted symbol
prefix. String-section size disagreement is also explicit. Final representation
review added per-component admission before numeric suffix splitting. The
50000-component control succeeds under the old3MiB accounting, refuses under
the corrected3MiB budget and succeeds at default16MiB. A2MiB preflight already
refused for other charged work; that calibration is retained. The change is
conservative representation accounting, not a measured-heap guarantee.
OPEN_TASKS item83 distinguishes upstream findings from these draft repairs.

## Public and boundary verification

The final frozen runtime is
`rea-local/.cache/upstream-elf-dependencies-runtime-2026-12-07-attempt02`.
Its manifest records producing source hashes and every runtime file. Attempt01
and its successful matrix/package/Arc observations remain separately named.
Attempt02 changes only the dependency parser's component charge; the full matrix
is repeated. The first recorder attempt stopped at its own unsafe `libc++` label;
the corrected label leaves the vendor artifact identity unchanged. Earlier
verifier syntax/overbroad retryability assertions and test-runner selection
failures are retained as harness history, not product failures.

Final receipts:

- `mcp-final/`:70 real MCP calls,214 advertised tools;45 complete report deliveries,
  13 typed fixture refusals, six public malformed/zero-budget inputs, four
  whole-identical reader regressions and complete get/export delivery.
- `mcp-independent-verification.json`:3564 source spans,852 raw dynamic rows,
  3127 symbol slots examined and363 returned imports checked against source bytes;
  all50 retained Evidence records survive complete get/export equality.
- `vendor-llvm-verification.json`: all288 undefined symbol/name/version rows and
  ordered NEEDED declarations agree with pre-product LLVM observations across
  the three real libraries (8,161 and119 imports).
- `cli-final/verification.json`:64 actual CLI calls,45 whole CLI/MCP Evidence
  pairs,14 whole typed-error pairs, portable parent equality and four whole
  prior-reader regressions. SDK-invalid arguments have a different adapter
  boundary; CLI relative paths intentionally resolve on its own host.
- `tests-shipping.log`:21 real filesystem boundary tests pass: seven dependency,
  eight note and six debug-link tests. Native EIO, permission, exact null abort,
  sticky close ownership, source-only budget partials and malformed/foreign
  producer output retain their meaning. No fixture target is executed.
- `check-shipping.log`, formatting, knip, architecture/discovery and documentation
  checks pass. `package-final.log` verifies the installed package,214 tools/six
  prompts, CLI/MCP workflows and clean process lineage.

Source read failures do not invent completed identity. Once a stable source is
captured, parsing/admission failures can retain only the separate
`rea.elf-dependencies-source-read` observation with inventory unavailable. No
partial prefix is mislabeled a complete inventory. Schema/captured-identity and
shared completion checks run before successful inventory Evidence is published.
Caller budgets separately bound source, dynamic rows, names, version records,
all scanned symbols, retained imports, hash work and expanded representation.
Unchanged limits reproduce resource refusals; larger budgets do not raise
transport capacity. The current operation delivers complete detail only.

## Saved Arc regression and remaining work

Final `mcp-arc/` performs five static calls on the saved SHA-bound Arc arm64
binary using the existing Ghidra seed/checkpoint. Whole reducer Evidence equals
the prior checkpoint:
`ev_4d4eff0f1c07bb83a4506957bba7c9de748d5e8a7ccf7d12c476e9cf940eed00`
(2518 instructions,10072 bytes). Entropy Evidence also stays identical. Both
Arc/package verifiers report no owned descendants after cleanup. Arc and its
helpers/UI/services were not launched or contacted.

The scope calculator is already complete. Continue item62 with unwind/remaining
native diagnostics and the other audited groups, then the saved offline Arc
persistence/feature investigation. Live Arc choices, runtime behavior and broad
feature completeness remain unknown. `restore_oracles.py` verifies/restores only
owned inert bytes and selected members of the original WHOOP artifact.
