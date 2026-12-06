# MIPS relocatable object qualification — 2026-12-06

REA+ now admits a bounded modern-record ELF32 o32/MIPS32r2 ET_REL profile in
both byte orders, with stock hard/FPXX or the existing private preanalysis
soft-float convention. This advances item62. Analysis coordinates, source bytes,
relocated private memory and unresolved runtime linkage remain distinct.

## Admission and authority

The new profile requires modern ABI version0, ISA32r2, GPR32, no CPR2/ISA
extension/ASE, explicit o32 and only optional NOREORDER in header flags. Hard
FP1/FP5 requires CPR1 size1; soft FP3 requires no CPR1. EI_OSABI/EI_ABIVERSION
must be captured0/0, and every ABI/GNU declaration table fully examined without
unresolved coverage limitations. GNU facts must be compatible/neutral and cannot
replace the modern record for ET_REL. Recordless, PIC/CPIC, shared, other ABI/ISA,
encoded or incomplete declarations retain their specific refusals.

Distinct selection `mips-relocatable-elf-declarations-v1` commits source type1,
identification, ABI/GNU facts, model and provider-assigned coordinate policy.
Hard/FPXX pins stock32/default; soft reuses the source-bound private compiler
module before analysis. Existing ET_EXEC profiles keep their fields and
limitations. Header-pinned validation remains symmetric for current targets
and committed selections. Caller overrides, extensions, existing projects,
packed-Program checkpoints and Windows remain outside the new profile. Public
result snapshots and actual primitive-cache replay are separately qualified.
No Java bridge change, target execution, UI, account/profile/service use or tool
installation occurs. Arc and its helpers/shipped JavaScript are never launched.

## Independent artifacts and sources

[Frozen receipt](upstream-mips-relocatable-2026-12-06/fixture-oracles.json)
SHA-256 `5493efcf654915ea9565067d0e01088f70d74c5a56e3d178babccfa19f583b3c`.
The corpus has38 files:11 ordinary admitted inputs, two admitted controls with
incomplete relocation metadata and25 admission refusals. Seven baselines are
actual Clang23.1.6 `-c` outputs: LE/BE hard, soft and FPXX plus soft long-calls.
They are not linked, reassembled or wrapped. Metadata variants retain the
original allocated code/data. The independent reader checks266 function slices,
1467 relocation records including nonallocated sections, symbols, in-place
addends, pair relationships, seven GNU sources and exact tool readbacks. No
provider placement, relocated memory or runtime binding is asserted by that
producer. Compiler output and authored negative/supplemental metadata are labeled.

Source functions exercise local/global code and data, BSS, function pointers,
undefined code/data, a name-inferred powf prototype, shared HI16, multiple HI16s
for one LO16 and signed-low carry. A character-copy float bitcast avoids C
aliasing UB. Neither the source signature nor inferred library archive types
establish a runtime powf implementation or complete original prototypes.

[Policy review](upstream-mips-relocatable-2026-12-06/policy-review/relocation-policy-review.md)
pins installed Ghidra12.1.4 source members and primary LLVM/BFD references. Ghidra
HI16 queues return PARTIAL. A dangling high can keep that status even after an
import-log/error bookmark is written; table status alone is not successful
pairing. Ordinary HI16 processing can fabricate GOT/GP analysis state. R_MIPS_26
low-field agreement is also insufficient: the independent verifier reconstructs
the complete jump target using the high bits of P+4 and checks alignment/region.
No broader support is inferred for arbitrary relocations, GP/TLS/GOT protocols,
shared loaders or hardware behavior.

## Real provider verification

Runtime `upstream-mips-relocatable-runtime-2026-12-06-attempt01` contains1982
files; source parent `2669d44e1c87f169c9ddba6058a64d175fd1d324`. Native probe and
full matrix are separate receipts. The actual SDK uses named contracts,
advertised schemas and the declared2020-12 dialect, verifies text/structured
agreement and parses every Evidence record. Queried addresses derive from
observed file mappings plus independently known section-relative offsets.

The main run completes516 MCP calls:491 successes,25 expected refusals and463
Evidence records. For all seven baselines the independent verifier proves253
allocated relocation words and105 high/low relationships, including65 signed-low
carry relationships, both grouping patterns and full decoded jump destinations.
Original/loaded words and symbol offsets are combined with observed section or
synthetic EXTERNAL placements. Local/external code, data and pointers are checked
without claiming runtime bindings. All49 complete function-byte ranges equal
the source plus independently computed relocation changes. Whole modified
FileBytes hashes, including nonallocated .pdr relocations, are independently
recomputed for all seven baselines; original on-disk hashes remain unchanged.

The deferred control retains two original high words with PARTIAL status; the
unsupported-type control retains its original word with UNSUPPORTED status.
They qualify faithful incomplete observations, not successful linking. Every
ET_REL Evidence record carries coordinate, synthetic-linkage and unresolved
relocation caveats. Some raw relocation byte fields are null; explicit memory
reads and original input bytes provide the stronger checks above.

Pseudocode retains the engine's raw text, including unknown inferred arguments,
global-overlap warnings and cast representation. The powf input constants appear
correctly for hard/soft/FPXX and long-call controls. These are bounded model and
liveness checks, not full pseudocode semantic equivalence or original ABI recovery.
ELF independent load-image status remains `unsupported`, with complete provider
observations retained. Provider status is not relabeled independent attestation.

Snapshot:61 Evidence records, one actual primitive-cache entry, zero workflow
entries. The cache uses a document selected from `list_documents`; explicit
replay preserves source/profile/operation/results and records snapshot provenance.
All final main/probe native lineages are verified empty. CLI verification passes
37 calls:12 whole Evidence pairs and all25 complete shared error projections.

## Verification corrections and residual work

Producer review caught a duplicate ABI-record/EI-version fixture name before
freezing; names are now unique and asserted. A missing independent-reader symbol
name-offset fact was corrected. Original attempts/readbacks remain retained.
The table comparator distinguishes the defined32-byte program-entry framing
from the source header's zero entry-size when the program table is absent.
Producer source facts and native replies were not edited to fit loader results.

PIC/shared/MIPS16, older explicit-ABI and recordless-soft profiles, complete
original prototypes/ISA conformance and broader upstream inspectors remain open.
Arc persistence, broader features and runtime outcomes remain unresolved. Source,
affected-mode/Arc and installed-package completion checks are recorded below.

## Completed release checks

All299 focused source/filesystem/process tests pass across16 files; one Windows
launch case is explicitly skipped. Build, fast checks, docs, formatting, unused
code, architecture guards and test discovery pass. The installed-package gate
passes209 tools/six prompts, CLI/MCP workflows, Evidence, setup/backup/idempotence,
disposable workspace cleanup and verified empty native lineage. The broad optional
`check:pr` gate was not run; relevant gates above are completed.

Representative existing-import regressions make96 additional native SDK calls,
including raw before/current controls.54 whole Evidence records including IDs
are equal:6 legacy MIPS,12 GNU/modern hard MIPS,6 modern soft MIPS,6 RISC-V,
2 PowerPC,15 DOL,6 raw and one Arc. The whole expected DOL BSS-offset refusal
also matches. Arc retains all2518 instructions/10072 bytes and its exact Evidence
ID, with no checkpoint-source delta.14 selected input hashes agree with original
independent receipts. Two unavailable raw inputs are recreated from exact hex;
the immediately preceding/current runtime controls use the same selected paths.
This bounds affected-mode regression coverage rather than every historical corpus.

Every live built distribution/bridge/script/package file equals the1982-file
frozen runtime. The final snapshot manifest seals UTF-8 source, documentation
and complete captures. Fixtures, native project documents and runtime caches
stay outside Git, as do the Arc DMG and two intentional Rize JSON exclusions.
No claim is made that the entire upstream review or Arc investigation is complete.
