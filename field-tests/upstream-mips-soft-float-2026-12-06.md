# MIPS32r2 o32 soft-float qualification — 2026-12-06

REA+ now selects a private integer-register compiler convention before Ghidra
analysis for the bounded modern-record soft-float profile. This completes the
soft-float slice of item62; inferred-o32/older ISA, recordless soft-float,
relocatable/PIC/shared modes and other upstream work remain open. Arc's broader
static investigation remains separate and incomplete.

## Implementation and authority

The supported input is ELF32 LE/BE ET_EXEC, explicit o32/MIPS32r2, ABI flags
version0, GPR32, no CPR1/CPR2, FP ABI3, no ISA extension/ASE, flags1 zero or
ODDSPREG, flags2 zero. Header flags are exactly 0x70001000/01. Complete examined
ABI/GNU declaration coverage is required; GNU FP3/0/absence may agree with the
modern record. Unknown/conflicting declarations, compressed ABI sections,
incomplete tables and unsupported modes retain diagnostics and refuse admission.
This qualified CPR1 boundary is not a universal object-format validity claim.
Existing hard-float/carved modern and GNU-backed profiles retain their scope.

`GhidraMipsSoftFloat.ts` binds installed stock Ghidra12.1.4 source resources and
generated module bytes. The owned data-only module copies the decoder,
processor and DWARF register mapping, and derives an endian-matched compiler
specification. It removes three floating-register entries and five float-only
rules. The variadic consume-general rule must also be removed: retaining it
would consume an argument slot twice and spill a double despite free a2/a3.
Remaining stock integer, stack, join and endian rules are unchanged. Read-only
decoder copies avoid recompilation from unavailable private Sleigh sources.

The frozen upstream postanalysis bridge only patches signatures already known
to contain floating types. It also retains that variadic consume-general rule.
This integration instead selects the compiler convention before analysis and
preserves unknown original types. It does not import the upstream Java bridge.
The shared resource owner preserves earlier RISC-V module bytes and commitments.
Installed Ghidra files are not changed. Private runtime cleanup is awaited.

Caller overrides, extensions, existing projects, packed-Program checkpoints,
other Ghidra releases and Windows are outside the new profile. Public result
snapshots and primitive-cache replay are distinct from native packed Programs.
No fixture, Arc process, helper, shipped JavaScript or recorded service is run.
No tools are installed or downloaded.

## Independent source facts

[Immutable receipt](upstream-mips-soft-float-2026-12-06/fixture-oracles.json)
SHA-256: `9c4e391f92beef62db0c93011f9c60e779f08c90f640d6df26ddf0807763bb91`.
The independent producer/readback covers 41 carriers (15 positive,26 negative),
574 function slices and 11 GNU sources. Both byte orders use Clang23.1.6 code
without linking or patching code bytes. Carrier/metadata authorship is explicit.

Four typed controls have explicitly authored DWARF4 function and formal types,
with no parameter locations, frame base or manual storage. Independent
llvm-dwarfdump verification passes. They qualify behavior with supplied types;
they do not establish original compiler-DWARF recovery. Untyped controls are
kept separately. LLVM readelf's unsupported `--debug-dump=info` probe and the
fallback to installed llvm-dwarfdump are recorded rather than hidden.

[Compiler proof](upstream-mips-soft-float-2026-12-06/compiler-proof/source-review.md)
compares the exact edit recipe against an independently parsed XML model and
primary LLVM/GNU/Ghidra sources. Clang independently establishes integer-pair
bit significance: LE lower-numbered registers carry low halves; BE lower-numbered
registers carry high halves. The JVM proof uses four independent owned ProgramDB
contexts (private/stock × LE/BE), supplied formal types, and no target execution.

The actual private model assigns float return v0 and inputs a0/a1; double/int64
return v0/v1 and inputs a0/a1 or a2/a3. After one integer it skips a1; after three
integers the double starts at Stack[0x10]. Fifth integer uses Stack[0x10], and
double after five integers uses Stack[0x18]. Variadic double alignment and integer
preservation pass. Stock and private results remain separately recorded.
Cleanup is complete and the proof's final native lineage has no descendants.

## Public qualification

The frozen runtime manifest records 1,982 files and parent
`4ef9751dfcbb7d837b8b2d9bd45f315573013239`. The SDK recorder uses advertised named
contracts and actual input/output JSON Schemas, validates the 2020-12 dialect,
checks text/structured equality and parses every Evidence record. Scripts and
plans are retained beside complete replies, Evidence and process receipts.

The completed first-attempt MCP matrix makes 332 calls: 306 successes,26 expected
input refusals and 274 Evidence records. All 15 admitted controls reach native
analysis through instruction reads. Eight baseline combinations cover LE/BE,
hard/soft and typed/untyped, with instructions and pseudocode for all 14 source
functions. Byte reads, last-byte file offsets, direct branch/delay-slot target,
observed language/compiler and original/modified input hashes agree with the
independent receipt. Source physical bytes are checked again after analysis.

All 56 authored-type pseudocode controls preserve the supplied return/formal
names and concrete identity, selection, store, addition and stack semantics.
Untyped outputs remain separate observations; e.g. integer concatenation or
undefined types can represent a double without recovering the original type.
Full prototype, aggregate ABI, arbitrary varargs, ISA execution conformance and
runtime behavior are not claimed. ELF load-image status remains `unsupported`
for the independent mapping comparison, even though provider observations and
source hashes are available; it is not relabeled verified.

Snapshot: 35 Evidence records, one actual primitive-cache entry, zero workflow
entries. The cache uses a document selected from `list_documents`; explicit
snapshot replay preserves source/profile/operation/results and records the
snapshot limitation. Native lineage is verified empty.

Validation-script corrections are retained: accept either order of commutative
unsigned addition, and distinguish parser `target_unavailable` from provider
`capability_unavailable`. Those were verifier assumptions, not product defects.
Two focused-test routing attempts were rejected before tests ran (compiled
boundaries require `test:focused`; DOL test filename corrected). Final focused
source/launch/client run: 184 pass, one Windows-only skip across 12 files.

## Adapter and source checks

CLI verification passes 38 calls: twelve complete Evidence records equal their
MCP counterparts and all 26 typed refusals equal every shared error field,
including complete retained source diagnostics. Original inputs remain unchanged
and final CLI native lineage is verified empty.

The 184 passing focused tests and one Windows-only launch skip cover declaration
policy, private module ownership/pins/cancellation, shared RISC-V resources,
existing processor profiles and process launch/client cleanup. Build, fast
checks, formatting, docs, unused-code, architecture and test-discovery gates
pass. The final rebuilt runtime equals all 1,982 frozen runtime bytes. A later
Apache attribution header changes only the test fixture's source hash; decoded
compiler XML and production bytes are unchanged, recorded separately from the
original freeze. Upstream license text and module license statement are retained.
The independent integration review finds no actionable admission, commitment,
configuration or ownership regression.

## Historical regressions

All historical native SDK plans complete with verified empty cleanup lineages.
GNU MIPS preserves 230 complete raw/normalized observations plus48 typed refusal
codes and retained GNU diagnostics; only newly selected temporary source paths
and dependent Evidence IDs change. RISC-V preserves124, PowerPC28 and DOL15
**whole Evidence records including IDs**, using their still-available earlier
owned byte-identical fixture paths. Their26 RISC-V refusals and one DOL refusal
retain the checked diagnostics. Independent SHA readback checks every selected
input as well as the freshly prepared copies.

The copied regression plans initially retained previously rematerialized paths
for RISC-V/PowerPC/DOL. The analysis used valid exact original bytes; the path
usage audit distinguishes those reused inputs from the unused new copies.
The materializer now remaps actual selected paths too on future reproduction.
This qualification-harness correction does not change captured observations or
claim that a newly created path was analyzed when it was not.

Arc's saved reducer has the same complete raw/normalized output:2518 instructions,
10072 instruction bytes. Only the measured checkpoint source changes cold-to-hit
and the dependent profile/Evidence digests. The actual packed-Program SHA is
verified; base profile, key and Java bridge are unchanged. Arc is never launched.
This does not complete Arc persistence, features, original prototypes or runtime
behavior.

## Completion checks

The installed-package gate passes:209 tools,six prompts, CLI/MCP workflows,
Evidence, setup/idempotence/backup, owned disposable workspace cleanup and native
lineage. No descendants remain. This is separate from the real-Ghidra checks.
`check:pr` was not run; the relevant focused and source/package gates above pass.

`snapshot-manifest.json` seals all selected UTF-8 source, documentation and raw
captures with exact hashes. Runtime caches, fixture binaries, packed Programs,
the Arc DMG and the two intentionally untracked Rize JSONs are excluded.
Installed Ghidra resources and existing research evidence are preserved.
No claim is made that all upstream gaps or the Arc investigation are complete.
