# Recordless legacy MIPS qualification — 2026-12-06

REA+ now admits a bounded recordless ELF32 executable profile for MIPS-I,
MIPS32 and MIPS32r2 in both byte orders. It pins a generic32 analysis convention
and explicitly records that o32 is inferred, not a source declaration. This
advances item62; full ISA/ABI recovery, relocatable/PIC/shared modes and the
broader Arc investigation remain open.

## Boundary and implementation

The supported header is ELF32 ET_EXEC with ABI field0, selected ISA0/0x50000000/
0x70000000, optional NOREORDER and no other header bits. EI_OSABI/EI_ABIVERSION
must be captured0/0. Modern ABI records must be inspected absent, and every
ABI/GNU declaration table completely examined with no unresolved limitations.
GNU FP absent/0(no floating-point)/1(double) are admitted facts; FP5(FPXX) is
admitted only for MIPS32/r2. MIPS-I plus FP5 is refused because GNU requires at
least MIPS II. GNU3 soft-float and other incompatible or unknown values remain
unqualified. Unknown OS/ABI versions, old ISA with explicit-o32, records plus
unspecified ABI, PIC/CPIC, ABI_ON32/ABI2/32BITMODE, machine/ASE, FP64/NAN2008,
other ISA, partial tables, ET_REL and ET_DYN retain explicit refusals.

The header parser now retains raw MIPS EI identification bytes, including values
with unknown semantics. Only the new legacy profile commits them as additional
admission facts. Existing modern hard/soft and declared-o32 GNU policy/profile
fields are preserved. No ABI record is manufactured or relabeled. The new
selection is `mips-legacy-elf-assumption-v1`; its basis is
`inferred-o32-elf32-exec-assumption-v1`. Stock MIPS:LE/BE:32:default and compiler
`default` select an analysis convention, without claiming original compiler,
FPR width, full prototypes or instruction/hardware conformance. The generic
Sleigh decoder is a superset. Caller overrides, extensions, existing projects,
packed-Program checkpoints and Windows remain outside the new profile.

No Arc process/helper, shipped JavaScript, UI, account/profile or service is
used. Owned fixtures are compiled and statically analyzed, never executed.
No tooling is installed/downloaded. Installed Ghidra files remain unchanged.

## Independent source facts

[Immutable producer receipt](upstream-mips-recordless-2026-12-06/fixture-oracles.json)
SHA-256 `917719f4c53e44106abcf5e3a09a24aa80ad431ea13432c486e86b1e841fe856`.
Forty carriers comprise12 positive and28 negative controls. Six source compiler
variants cover LE/BE × MIPS-I/MIPS32/MIPS32r2. The independent reader checks280
function slices and9 GNU sources. LLVM23.1.6 compiler o32 facts are retained
separately from authored carriers' unspecified ABI. Carriers wrap unchanged
relocation-free code sections without linking or patching instruction bytes.

Functions cover return42, add3, memory addition/store, signed absolute value
within its defined range, stack arguments and a direct BAL/local callee. MIPS-I
compiler load-delay NOPs remain in the code; the source-owned caller includes
an explicit load-delay NOP after restoring ra. Independent disassembly verifies
BAL target and delay-slot bytes. Integer controls do not establish floating-point
semantics or original ABI recovery.

[Independent policy review](upstream-mips-recordless-2026-12-06/policy-review/policy-review.md)
retains primary GNU/LLVM/Ghidra sources and source pins. It identified the
MIPS-I/FPXX incompatibility and the additional EI_ABIVERSION declaration channel;
both are addressed before final qualification. EI version3 can carry additional
FP ABI requirements; it is not interpreted as a universal FP64 mapping.
ABI_ON32 is refused as an unqualified declaration, without calling it n32.

## Confirmed replay guard gap — item77

Import-profile validation originally dispatched from the current target alone.
A retained raw or DOL commitment could reach construction of a provider client
on an otherwise supported ordinary ELF target without validating that old import
mode. The analogous pinned-ELF path left a committed pin unchecked when the
current target was outside the pinned families. Recomputed profile digests do
not themselves establish metadata applicability.

Constructor-only before probes confirm raw→ELF and DOL→ELF factory construction,
with zero native starts. The fix validates both current-target and committed
mode selectors. The owning pinned-ELF selection list also supplies the profile
interface type; raw and DOL markers dispatch their existing format checks even
when the selected target is another format. Scope/configuration and matching
metadata are checked before construction. No Java bridge change is needed.

Six source regressions cover original GNU, raw and DOL commitments replayed onto
both modern hard MIPS and x86_64 ELF, plus matching-source positive construction
controls. Seventeen legacy tests separately cover unknown/changed identification,
GNU/coverage constraints, no invented source ABI, profile mutation, overrides and
legacy→modern/nonlegacy replay. Final compiled after probes refuse raw/DOL
replay with zero constructions and zero starts. Original before captures remain
byte-for-byte pinned in the review manifest.

## Public qualification

Final runtime `upstream-mips-recordless-runtime-2026-12-06-attempt02` has1982
files, parent `28c1d223d1465c3c29155253913df32aae51b4bd`. Attempt01 remains separate;
attempt02 includes the related raw/DOL guard fixes. Both complete main matrices
pass; all123 whole Evidence records including IDs match between builds.

The final SDK run makes177 calls:149 successes,28 expected refusals and123
Evidence records. Six endian/ISA baselines inspect all seven functions with
instructions and pseudocode. Byte reads, last-byte file offsets, direct branch
and delay-slot facts, actual language/compiler and original/modified input hashes
agree with the independent receipt. All40 input hashes remain unchanged.
Complete advertised input/output schemas, named contracts, text/structured
agreement and Evidence schemas are validated through the actual SDK.

Public snapshot replay uses an observed document from `list_documents`, retains
21 Evidence records, one actual primitive-cache entry and zero workflow entries.
Source/profile/operation/results survive replay, with the snapshot limitation
retained. All final main native lineages are verified empty. ELF independent
load-image status stays `unsupported`; available provider observations are not
relabeled verified. Successful decoding/pseudocode do not prove target execution
or recover absent source ABI/FP declarations.

## Further checks

CLI parity, affected-mode historical regressions, focused source/process tests,
package gate and final source sealing are recorded below after completion.
The first broad test run exposed a stale assertion from before soft-float was
qualified: a reader-only observation without GNU inspection must fail coverage,
not the now-supported FP register mode. The name/reason now preserve that actual
boundary. A regression-plan assertion also expected every historical group to
contain a load-image query; PowerPC's captured group contains instructions and
pseudocode only, so selection now respects those actual operations.

## Completed release checks

CLI verification passes40 calls:12 whole Evidence pairs and all28 complete
shared error projections match MCP. Native lineage is verified empty.277
focused tests pass across14 files, with one Windows-only launch skip. Build,
fast checks, formatting, docs, unused-code, architecture and test-discovery gates
pass. The installed-package gate verifies209 tools/six prompts, CLI/MCP workflows,
Evidence, setup/backup/idempotence, disposable workspace cleanup and empty lineage.
The broad `check:pr` gate was not run; relevant gates above are completed.

Affected-mode regression plans make86 additional native SDK calls, including a
raw reference run on the immediately preceding frozen shipping runtime.48 whole
Evidence records, including IDs, remain equal:12 GNU/modern hard MIPS,6 modern
soft MIPS,6 RISC-V,2 PowerPC,15 DOL,6 raw and one Arc. The expected DOL BSS-offset
refusal also matches its whole original reply. Arc preserves all2518 instructions,
10072 bytes and its exact Evidence ID; no checkpoint provenance changes occur.
Twelve selected-source readbacks agree with independent original receipts. Two
unavailable raw files are rematerialized from exact hex at fresh owned paths;
the reference/current raw runs use those identical selected paths. This is a
representative affected-mode check, not every historical malformed corpus.

The DOL plan's BSS-offset call is an expected refusal, so its comparison uses
the retained reply rather than a nonexistent Evidence file. The reference-only
plan amendment and failed comparison are preserved; captured tool names and
arguments are verified unchanged. No producer expectations or native replies
are edited to fit a comparison.

All1982 live compiled/bridge/script/package files equal the final qualified
runtime. Later changes affect only tests/documentation. The final snapshot
manifest seals UTF-8 sources, documentation and complete captures. Fixture
binaries, native project documents, runtime caches, the Arc DMG and the two
intentional Rize JSON exclusions stay outside Git. All final native lineages
are verified empty. This block does not complete the entire upstream review or
Arc persistence, broader features and runtime outcomes.
