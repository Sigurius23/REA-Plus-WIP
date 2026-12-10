# Function-signature annotations — 2026-12-10

Extended `annotate_native_function` / CLI `annotate-native-function` with explicit
caller-authored C prototypes, selectively adapting upstream
`9d27f774837753b84c83e0dbbdf9e5bd595552b7`. Existing name/comment edits remain
available. See the [source hashes](upstream-function-signatures-2026-12-10/upstream-source-manifest.json)
and [operator guide](../rea-local/docs/function-signatures.md).

## Behavior and corrections

One private Ghidra transaction covers parsing, dependency checks, comments,
renaming, signature application and readback. The prototype name is a placeholder;
`name` owns renaming. Readback includes the formal signature, signature source,
calling convention, refreshed dossier and explicitly dropped qualifiers, with
original UTF-16 locations and parameter indices. Existing unambiguous types and
function-pointer typedefs are supported; define missing types first.

Application verifies return/parameter types, parameter names, varargs, explicit
conventions and requested no-return flags. Unknown/ambiguous types, unsupported
constructs, duplicate/untyped parameters and observed reinterpretations are
refused. Thunk prototypes are not redirected to another function. Original source
bytes are unchanged. Formal prototypes omit storage-derived parameters; database
storage/conventions are observations under the chosen compiler model, not an
independent proof of the original ABI or runtime behavior.

The non-cancellable parser has explicit `signature_max_utf16` admission (default
2,048, maximum 4,096) and `parenthesis_max_depth` (default 8, maximum 12), plus
the existing resolved-type depth guard. These inherit conservative upstream 12.2
parser-cost probes; local 12.1.4 timing maxima are not claimed. Raising admission
does not make unsupported C valid. Refusals name actual controls and are
non-retryable with unchanged text/limits. Cancellation retains the existing
owned-process retirement boundary; in-parser cancellation timing was not measured.

Qualification exposed two producing-boundary problems, recorded in item 92:

- Ghidra 12.1.4 silently parsed `int placeholder(int (((value))))` as a function
  pointer parameter (`_func_4 * value`). Separate Clang/DWARF controls on both
  architectures confirm this declarator is an integer parameter. Comparing application with that already
  misparsed prototype was insufficient. The final parser owner rejects direct
  function-pointer parameter results, requiring an existing typedef. Both real
  architectures now refuse this case and retain the previous integer signature.
  Upstream source was reviewed, not executed; no upstream runtime failure is claimed.
- The earlier persistence-capable output schema allowed an ephemeral producer
  to claim `persists_after_close: true`. The provider decoder now binds that flag
  to its configured owned publisher; successful publication remains the client's
  responsibility. The existing contradictory-output regression caught this gap.

Annotation Evidence now has `analyst-inference` authority, including name/comment
edits; caller assumptions cannot become immutable shipped-artifact snapshots.
CLI numeric options use explicit coercion into the named contract. The annotation
CLI also gained the shared `--evidence-output` path: it preserves a whole portable
record and refuses an existing output before target admission. An initial test
had assumed this previously absent option; it was added and verified rather than
described as an old product failure.

## Verification

Final runtime: `rea-local/.cache/upstream-function-signatures-runtime-2026-12-10-attempt04`
(2,058 files). Shipping/frozen file sets and hashes agree. The
[independent verifier](upstream-function-signatures-2026-12-10/verify_release.py)
imports no product modules. [Receipt](upstream-function-signatures-2026-12-10/release-verification.json)
SHA256: `071286b3875aaa90671a3c31deca70fb439a91dbdf228d5442beb23fe061e7fe`.

- Final 05 plans make 209 actual MCP calls, including 49 expected refusals and
  ten static Arc calls. There are 78 successful Evidence observations. Complete
  retrieval/export is compared within each target lifetime, including before
  intentional close/reopen. Session retirement correctly clears active Evidence;
  it does not implicitly export the previous lifetime.
- Source-built x86-64/ARM64 dylibs and separate Clang 21 / LLVM 23.1.6 DWARF
  controls independently verify eight return/parameter prototypes. Integer,
  floating, struct-pointer and callback typedef cases, varargs, placeholder names,
  explicit renames, qualifiers, line comments, exact/maximum text admission,
  grammar/identity refusals and rollback are covered. Inputs were never executed.
- Eleven CLI checks: six whole Evidence comparisons, four complete shared-error
  comparisons and one existing-output refusal with unavailable Ghidra, proving
  preflight ordering. A portable bundle preserves the complete combined edit.
- Fresh cold/warm owned checkpoints retain prototypes, source and comments;
  ephemeral close discards edits/types. Source SHA256 and Listing instructions
  remain unchanged. Actual process lineages finish with no owned descendants.
- The full existing native-type workflow passes another 144 MCP calls on runtime
  attempt03. This precedes the final signature-only guard. The independent verifier
  checks every old frozen hash and proves the only runtime-file difference is
  `ReaGhidraBridge.java`; shared type-definition helpers/JS are unchanged. These
  are preserved regression results, not relabelled final-attempt04 executions.
- All 102 affected contract/profile/snapshot/MCP tests pass. Final source/type/
  lint/format/knip/module/architecture and package checks pass (222 tools, six
  prompts); docs, 1,051-file discovery and duplication checks pass. Duplication
  remains 2.56%, below 2.6%. Full `check:pr`, live model-selection trials and
  native Windows/Linux qualification were not run.

Earlier runtimes, captures and failures remain historical. Besides the real
parser/persistence problems, the verifier initially expected Evidence to survive
session retirement and accidentally treated a DWARF function-pointer type's
anonymous parameter as a source function parameter. Both oracle ownership rules
were corrected. The first build also required regeneration after the skill bump.
One Arc cold run hit native disk exhaustion. Byte-identical catalogs and frozen
runtime files were compacted with APFS copy-on-write copies, preserving bytes and
hashes; later cold/warm runs succeeded. No research inputs or old checkpoints
were deleted to make space.

## Arc preservation and continuation

All 2,518 reducer instructions / 10,072 bytes and the entire raw/normalized result
equal the preceding PE-unwind baseline. Bridge/profile identity intentionally
changes to `atomic-function-entry-metadata-signatures-v2`.

- Cold: `ev_c48a6c8bb2d0169cbacedaa6042ffaaa0b0e7e2b684e52e4bbe20e0d15d02f7f`.
- Warm: `ev_6de4ec31d7fb6c61064eded6646eccd13f89286c301f0ffae16265743f9e1168`.
- Workspace checkpoint root:
  `rea-local/.cache/function-signature-arc-checkpoints-2026-12-10-attempt05`.
  Key: `401afbd76d1f90c3fcb4a3af2fe8f7097a079b2c65c6d205fce88206f65f5854`.
  Its packed Program/hash are recorded in the
  [checkpoint receipt](upstream-function-signatures-2026-12-10/arc-checkpoint.json).
  Analysis remains explicitly incomplete; old checkpoints are intact.

No annotations were applied to Arc. No app, helper, shipped JavaScript, GUI,
account/profile or service was run. Broader upstream delivery/error and format/
language/package reconciliation, and Arc feature/persistence recovery, remain open.
