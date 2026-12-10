# Native type definitions — 2026-12-10

Added `define_native_data_types` and CLI `define-native-data-types` from selectively
reviewed upstream `9d27f774837753b84c83e0dbbdf9e5bd595552b7`. REA+ previously exposed
inspection only. Source review and hashes are retained in
[the study](upstream-native-type-definitions-2026-12-10/upstream-source-manifest.json).
This completes one integration block; upstream parity and the full Arc
investigation remain open.

## Result

The tool stores named C structs, unions, enums and typedefs in the private Ghidra
Program under `/rea_caller_defined`. It validates dependencies, rejects conflicting
names, records unrepresented pure qualifiers and reads back every stored type.
One transaction owns parsing, validation, storage and rollback, including the
parser's otherwise surprising database writes with `storeDataType=false`.
Definition-only admission reuses the upstream tokenizer and safety checks; unused
function-signature editing paths were not imported.

Readback now supports function prototypes and bitfield base/lookup facts, while
preserving REA+'s existing metadata recovery extensions. Caller-defined types and
successful definitions carry `analyst-inference` Evidence authority through both
adapters. Their layouts are observed under caller assumptions, not recovered
source declarations. These records remain in ordinary Evidence bundles and do
not enter immutable shipped-artifact snapshots.

No original executable bytes are written. Definitions disappear on close unless
the owned checkpoint publisher acknowledges persistence. Read-only selected
projects and Windows P0 retain their mutation exclusion. This does not apply
types to data or change function signatures. See
[the guide](../rea-local/docs/native-type-definitions.md).

## Issues found and resolved

Item89 in `OPEN_TASKS.md` records three integration issues:

- The existing provider execution boundary had no authority channel, so the
  default Evidence classification would have labelled supplied types as shipped
  artifact facts. The producing provider now supplies authority; CLI/MCP preserve
  it and snapshot admission respects it.
- Directly reusing a strict numeric contract field in the CLI rejected a supplied
  numeric flag as text. CLI-local coercion now feeds the named shared contract;
  MCP keeps its numeric input schema strict.
- Parser admission limits initially became generic retryable input errors.
  Length/depth guards now return non-retryable resource constraints, with truthful
  text-bound and chain-remediation instructions. Unchanged limits reproduce them.

These were found before publishing the new tool. No prior shipped local
`define_native_data_types` defect or upstream runtime failure is claimed.

## Qualification

Final immutable runtime:
`rea-local/.cache/upstream-native-type-definitions-runtime-2026-12-10-attempt05`
(2044 files). The manifest commits the changed source and every frozen runtime
file. The independent Python verifier imports no product modules and checks
shipping/frozen hashes, retained responses, whole public Evidence/errors and Arc
controls. Receipt SHA256: `491a207f3ebd513d9d197f8796aba81e5411c69f9d7f0d1a70baae27f6f083e9`. Its receipt is
[release-verification.json](upstream-native-type-definitions-2026-12-10/release-verification.json).

Apple Clang21 source-built x86-64/arm64 dylibs were analyzed with installed
Ghidra12.1.4/JDK27. Compiler record layouts and LLVM23 DWARF provide independent
controls. Fixture binaries and packed Programs remain outside Git.

- 144 real fixture MCP calls plus13 static Arc calls:157 total, including28
  expected refusals.84 fixture Evidence observations are checked through complete
  retrieval and export.
- Six real CLI calls: four whole CLI/MCP Evidence pairs and two whole shared-error
  pairs, including the explicit text-bound option. Native CLI's documented error
  envelope has an additional `error` display string; every shared projection
  field is compared without discarding differences.
- Struct offsets/sizes/alignment, packed layout, union, enum, typedef, recursive
  pointers, bitfields, varargs function pointers and arrays of function pointers.
- Idempotency, multi-definition conflict rollback, syntax/dependency/attribute/
  include/macro/expression/duplicate/K&R/overflow/depth/NUL refusals, exact and
  maximum text bounds, stale cursor refusal, unchanged function body, ephemeral
  discard and cold/warm owned checkpoint persistence.
- 133 focused tests pass. Source/type/lint/format/knip/module and architecture
  checks, documentation, package discovery (220 tools/six prompts),1049-file
  test discovery and duplication checks pass. Duplication remains2.56%, below2.6%.
  The optional full `check:pr` suite was not run.

The local parser source review confirms the API and nested transaction behavior.
The conservative text/chain ceilings inherit upstream12.2 parser-cost/stack
findings; this study does not claim to reproduce those timings. No maximal
pointer-chain performance benchmark, in-parser cancellation stress, Windows or
Linux runtime qualification, or new real selected-project mutation test is
claimed. Existing authority boundary tests and the Java dispatch guard remain.

## Arc regression

The fixed Arc-arm64 input remains SHA256
`6056139d78d9be98d2da8e64b2e7aab7c2946a130df392fa19af39a77963d578`.
Both cold and warm runs retain the entire reducer's2518 instructions /10072 bytes.
Whole raw and normalized results equal the previous Mach-O study baseline.
Only top-level `evidence_id` and `analysis_profile` change; the new bridge and
checkpoint provenance are retained rather than erased to force ID equality.

- Cold reducer: `ev_e5500d3c6e7502465677c7ce4af494215a03d0e7857be05fc70a7374324a2491`.
- Warm reducer: `ev_9c97f5b787426da22405cfae3a370d2976550461d9de4bff53f5915268b0fc51`.
- Bridge SHA256: `f9fee979383adf32778f6609e1a4535a971ae669d30cfbb1dceae397bd47ed6e`.
- Checkpoint key: `6d281b6d4fce7d5f2c97671f80c9b335a204fecd4a6b70d44fb3dfea49218e49`.

A verified workspace backup of the new108,483,763-byte packed Program is recorded
in [the backup receipt](upstream-native-type-definitions-2026-12-10/arc-checkpoint-backup.json).
The older checkpoint and sealed studies remain intact. Arc was only inspected;
no caller types were added to its Program. No Arc app, helper, shipped JavaScript,
profile, account, UI or service was executed or contacted.

## Retained attempts

Earlier attempts are separate from final qualification. Smoke01 used the wrong
`open_binary` field and failed before provider execution; smoke02 succeeded.
Qualification02 used incorrect instruction-search continuation assertions;
qualification03 omitted CLI `--json`. Final03 exposed a verifier checkpoint
permission mistake (0755 instead of required0700). Final04 passed the main matrix;
its separate CLI-budget probe then caught the actual numeric-option defect.
Final05 passed the final product matrix; its first extra budget verifier expected
an object under native CLI's display `error` string. The corrected final05b
verifier compares the documented shared error projection. No frozen runtime or
previous captured result was rewritten.
