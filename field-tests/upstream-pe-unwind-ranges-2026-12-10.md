# PE unwind range integration — 2026-12-10

Added `inspect_pe_unwind_ranges` / CLI `inspect-pe-unwind-ranges`, selectively
adapting the x64 exception-metadata reader reviewed at upstream
`9d27f774837753b84c83e0dbbdf9e5bd595552b7`. REA+ previously had no standalone
public reader for these declarations. See the
[pinned source hashes](upstream-pe-unwind-ranges-2026-12-10/upstream-source-manifest.json)
and [operator guide](../rea-local/docs/pe-unwind-ranges.md).

## Behavior and integration choices

The reader scans every whole 12-byte x64 RUNTIME_FUNCTION in PE32+ exception
directory 3, preserving original indices, RVAs, full unsigned 64-bit image base,
raw unwind headers and source coordinates. Version 1/2 framing identifies
primary and chained declarations. Parent triples retain their source bytes,
equivalent-row counts and resolution basis. A descriptor physically in the table
selects that exact row; embedded descriptors select the lowest exactly equivalent
index. This policy preserves aliases without inventing unique runtime ownership.

Memoized iterative three-color walks distinguish actual node cycles from long
acyclic chains. A 65,536-entry path completes without a depth cutoff. Missing or
mismatched parents, unknown metadata and actual cycles propagate to dependents.
Typed entry/order/walk payload is admitted before allocation: 77 bytes per entry
plus 1,024 histogram bytes for a nonempty table. Stable radix ordering avoids
boxed per-entry comparator workspace. Row pages and global scan/state budgets
remain separate; counts-only calls still scan all admitted declarations.

Unsorted starts, adjacent intersections, empty ranges, trailing bytes, unknown
versions/flags and incompatible CHAININFO/handler flags remain explicit.
Unknown versions retain raw header bytes while named flags and code-count
interpretations stay null. ARM64 directories retain declarations with unavailable
decoded counts; absent x86 directories are known zero. No handler evaluation,
stack restoration, dynamic tables, complete function discovery or actual Windows
loading is claimed. Layout and chain constraints were checked against Microsoft's
[x64 exception reference](https://learn.microsoft.com/en-us/cpp/build/exception-handling-x64?view=msvc-170).

PE framing now has one source owner shared with the overlay inspector. The RVA
index requires one unique declared header/section owner and initialized bytes
for the entire span. Overlap, zero-fill and cross-owner spans are not borrowed.
Section display names and original section indices remain separate. Container
coordinates can cross 4 GiB; input fields remain their original dword widths.
Identity hashing streams through the existing stable descriptor owner, including
native read/cancellation/permission failures and retained failed-close ownership.

These are source-reviewed local integration improvements. Upstream code was not
executed, and no earlier shipped local unwind reader defect is claimed.

## Verification

The immutable runtime is
`rea-local/.cache/upstream-pe-unwind-ranges-runtime-2026-12-10-attempt01`
(2,058 files). Its file set and every frozen/shipping/source hash agree.
The independent [release verifier](upstream-pe-unwind-ranges-2026-12-10/verify_release.py)
imports no product modules. Receipt SHA256:
`007411cc00e1f25a4a36176627e9aaf2742702741a00c32ff6bbb2cd7b16da9c`.
See the [receipt](upstream-pe-unwind-ranges-2026-12-10/release-verification.json).

- 41 inert inputs: authored PE coordinate/graph/malformed controls and six
  read-only copies of installed distlib launchers. Originals were never changed
  or executed. Sparse bytes, executables and frozen runtimes are not committed.
- 119 actual MCP calls: the 107-call main matrix, four complete real-table
  calls, four complete graph calls and four static Arc calls. The main matrix
  includes 16 expected schema, filesystem, metadata and budget refusals.
  Successful observations survive whole retrieval and export.
- 107 actual CLI calls: 94 whole Evidence comparisons and 13 complete shared
  error comparisons, including a complete portable bundle. Explicit numeric
  limits, counts-only output and a 5,000-row page are qualified.
- Independent source seeks check 7,160 returned entries, raw headers and parent
  descriptors. LLVM 23.1.6 agrees on every triple/version/flags/code count across
  all 475 entries in both complete x64 launcher tables.
- Independent authored graphs check the complete 65-entry chain, every parent
  and root in the shuffled 1,024-entry forest, selected pages and final node of
  the 65,536-entry chain, actual cycles and their dependents, missing/mismatched
  parents, duplicate descriptors and physical indirect selection. The shuffled
  forest correctly reports 517 source-order defects while resolving its graph.
- The sparse 4,294,970,624-byte source puts record/header/parent coordinates on
  both sides of 4 GiB. This is a metadata-coordinate control with non-executable
  authored sections, not a Windows-loadability claim.
- All 43 previous PE overlay observations remain whole-Evidence-identical after
  the framing refactor, including the old sparse and 65,535-section controls.
- 55 filesystem boundary tests pass across six readers, including nine new
  unwind bindings. Foreign reads, producer schema/identity, output admission,
  actual read/permission failures, null cancellation and failed cleanup are covered.
- Source/type/lint/format/knip/module/architecture, docs, package (222 tools,
  six prompts), 1,051-file discovery and duplication checks pass. Duplication is
  2.56%, below 2.6%. Process lineage is verified with no owned descendants left.
  The optional full `check:pr`, live model-selection trials and native
  Windows/Linux runtime qualification were not run.

Unpublished failures remain distinct from final results: the first source
transplant had duplicate helpers, one shared test omitted the new streamed-reader
case, and early MCP plans collided on a label and then used the authored
missing-parent fixture for a missing-file check. The initial independent verifier
also expected an intentionally shuffled table to have no sort defects. These
source/harness expectations were corrected; earlier captures/logs were preserved.
The final public matrices use the unchanged frozen runtime above.

## Arc preservation and next work

The entire saved reducer Evidence equals the previous native-types checkpoint:
`ev_9c97f5b787426da22405cfae3a370d2976550461d9de4bff53f5915268b0fc51`.
All 2,518 instructions / 10,072 bytes, raw/normalized results, profile, identity
and limitations match. No bridge, checkpoint or Arc input changed. No app,
helper, shipped JavaScript, UI, account/profile or service was run.

Item 91 records coordinate, chain, coverage and budget ownership choices.
Continue selective reconciliation with signature annotation semantics, remaining
native diagnostics, delivery/error contracts and broader format inspectors.
Current-upstream parity and full Arc feature/persistence recovery remain open.
