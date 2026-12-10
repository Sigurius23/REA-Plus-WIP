# Arc / REA+ handoff — updated 2026-12-10

## Start here

Continue the user's **selective upstream REA integration (item 62)**, then resume
the saved **offline Arc reverse-engineering investigation**. Work
autonomously, document actual REA+ problems in `OPEN_TASKS.md`, fix confirmed
problems, and publish completed work to the existing WIP repository. Do not
declare the full Arc investigation complete: reducer recovery is repaired,
but durable persistence and broader browser features still need tracing.

Repository root:

```text
/Users/sigur/Desktop/projekte/reverse engineering/workspace-01a14115-4dfe-72d4-b07e-0d1507a1ebf3
```

Read `rea-local/AGENTS.md`,
`rea-local/.agents/skills/reverse-engineer-anything/SKILL.md` (current version 50),
`OPEN_TASKS.md`, and `field-tests/arc-analysis-dossier-2026-11-08.md`.
The REA skill explicitly requests independent delegation in step 6; use
distinct scopes when workers are available. The devicetree workers completed
isolated parser, view, oracle and cleanup tasks; their written artifacts survive.
Do not depend on worker chat memory.

**Do not launch Arc, its helpers or shipped JavaScript. Do not visit recorded
URLs, use accounts/profiles, submit requests to its services, or collect live
UI/runtime behavior.** Owned source fixtures were compiled/analyzed and, where explicitly stated,
replayed inside the bounded emulator; they were never launched as host programs. The earlier HeyClicky UI permission does not authorize Arc execution.

## Latest function-signature checkpoint (2026-12-10)

Read `rea-local/docs/function-signatures.md` and
`field-tests/upstream-function-signatures-2026-12-10.md`.
`annotate_native_function` / CLI accepts caller-authored C prototypes alongside
names/comments, with one rollback, formal/source/convention readback and explicit
qualifier omissions. These remain analyst assumptions. Direct function-pointer
parameters require an existing typedef; a real Ghidra grouped-scalar misparse is
now refused. CLI numeric controls and complete portable bundles are qualified.
Item 92 also records the repaired ephemeral persistence-claim boundary.

Final runtime `rea-local/.cache/upstream-function-signatures-runtime-2026-12-10-attempt04`
(2,058 files). Final 05 plans pass 209 MCP calls and 11 CLI checks (six whole
Evidence/four shared-error pairs plus existing-output preflight). Eight compiler
prototype comparisons and 102 focused tests pass. A separate 144-call native-type
regression uses attempt03, before the final signature-only guard; its exact runtime
provenance/equivalence are in the report. Source/docs/package checks pass
(222 tools/six prompts). Independent receipt SHA256:
`071286b3875aaa90671a3c31deca70fb439a91dbdf228d5442beb23fe061e7fe`.

Arc retains the entire prior raw/normalized 2,518-instruction / 10,072-byte reducer.
New cold ID `ev_c48a6c8bb2d0169cbacedaa6042ffaaa0b0e7e2b684e52e4bbe20e0d15d02f7f`;
use warm ID `ev_6de4ec31d7fb6c61064eded6646eccd13f89286c301f0ffae16265743f9e1168`.
Bridge SHA `d9f54c4438a65d0421967fa160ab4dd8869e7ec9825de60da1c480bca9bbdc4a`.
Use workspace-owned checkpoint root
`rea-local/.cache/function-signature-arc-checkpoints-2026-12-10-attempt05`, key
`401afbd76d1f90c3fcb4a3af2fe8f7097a079b2c65c6d205fce88206f65f5854`.
Packed Program SHA `06b01996a7cbc78fffd110e19e31fabfbe54771402e9fdaa560b3426fb167146`;
its filename/extent are in this study's `arc-checkpoint.json`. It is already in
workspace cache rather than OS temporary storage. Analysis remains incomplete.
Old checkpoints are preserved. No definitions/signatures were applied to Arc,
and no target app/helper, shipped JS, account/profile, UI or service was run.

An earlier Arc import hit ENOSPC. Byte-identical archived catalogs/runtime files
were compacted without changing bytes/hashes; final cold/warm runs succeeded.
No further cleanup is required to complete this checkpoint. Continue remaining
upstream delivery/error, format/language/package overlap and native diagnostics;
full Arc feature/persistence recovery remains open. Full check:pr/model trials
and native Windows/Linux lanes were not run.

## Latest PE unwind checkpoint (2026-12-10)

Read `rea-local/docs/pe-unwind-ranges.md` and
`field-tests/upstream-pe-unwind-ranges-2026-12-10.md`.
`inspect_pe_unwind_ranges` / CLI `inspect-pe-unwind-ranges` statically reads x64
exception declarations, version 1/2 framing and exact parent descriptors. Typed
state, source reads and returned JSON have separate budgets; counts scan the
whole admitted table. Unknown versions/machines, aliases, source-order defects,
missing/mismatched parents and actual cycles retain qualified coverage. Metadata
is not complete function discovery or runtime stack unwinding.

Frozen runtime `rea-local/.cache/upstream-pe-unwind-ranges-runtime-2026-12-10-attempt01`
(2,058 files). Independent receipt SHA256:
`007411cc00e1f25a4a36176627e9aaf2742702741a00c32ff6bbb2cd7b16da9c`.
119 MCP calls, 107 CLI calls, 94 whole Evidence pairs, 13 whole shared-error
pairs, 55 boundary tests and package checks pass (222 tools/six prompts).
Independent source reads check 7,160 returned entries; LLVM agrees on all 475
real x64 entries. The complete shuffled graph, 65,536-node chain controls and
sparse coordinates across 4 GiB are qualified. The sparse/compiled inputs and
frozen runtime remain ignored local files; never commit or execute them.

Shared PE framing preserves all 43 previous overlay observations exactly.
Arc's whole reducer Evidence remains
`ev_9c97f5b787426da22405cfae3a370d2976550461d9de4bff53f5915268b0fc51`.
No bridge/profile/checkpoint changes; use the native-types checkpoint/backup
below. No target was executed. Item 91 records integration improvements.

Continue selective reconciliation with signature annotation semantics, remaining
native diagnostics, delivery/error contracts and broader format inspectors.
Current-upstream parity, optional native platform qualification and full Arc
feature/persistence recovery remain open. Full check:pr/model trials were not run.

## Latest PE overlay checkpoint (2026-12-10)

Read `rea-local/docs/pe-overlay.md` and
`field-tests/upstream-pe-overlay-2026-12-10.md`.
`inspect_pe_overlay` / CLI `inspect-pe-overlay` statically reports declared raw
image ends, directory-admitted certificate spans and ordinary appended hashes,
prefixes and entropy samples. Explicit section pages retain original indices;
all declarations bound the image regardless of page. Wider upstream leading-
format hints remain a reconciliation item; current hints are explicitly scoped.

Final runtime `rea-local/.cache/upstream-pe-overlay-runtime-2026-12-10-attempt03`
(2050 files) independently requalifies final structured directory-overcount facts.
Independent receipt SHA256:
`dcfb00560c6b5356b340b1ef88ccc25a59ba3d53eb6412634e5a56666119d9ca`.
The earlier01/02 byte-equivalence receipt is historical; only the test harness
changed then.65 MCP calls,57 CLI calls,44 whole Evidence pairs,13 whole errors
and46 boundary tests pass. Package discovery has221 tools/six prompts. LLVM
supplies68 independent section comparisons. The sparse>4 GiB and65535-section
controls remain local ignored files; never commit or execute them. Item90
records source/section/ownership and exact anomaly-provenance choices.

Arc's entire warm reducer Evidence remains exactly
`ev_9c97f5b787426da22405cfae3a370d2976550461d9de4bff53f5915268b0fc51`.
No bridge/profile/checkpoint identity changes; continue using the native-types
checkpoint and backup described below. No target was executed.

Continue selective reconciliation with signature annotation semantics, remaining
native diagnostics, delivery/error contracts and broader format probes. Upstream
parity and full Arc feature/persistence recovery remain open. The optional full
check:pr and live model-selection trials were not run.

## Latest native type definitions checkpoint (2026-12-10)

Read `rea-local/docs/native-type-definitions.md` and
`field-tests/upstream-native-type-definitions-2026-12-10.md`.
`define_native_data_types` / CLI `define-native-data-types` atomically stores
caller-authored C types in the private Program. Inspection now retains prototypes
and bitfield lookup facts. Caller-defined records have analyst-inference authority;
original source bytes, read-only projects and Windows P0 authority stay protected.
Owned checkpoints acknowledge persistence only after publication. Item89 records
producer authority, CLI numeric-option and truthful resource-error fixes.

Final runtime:
`rea-local/.cache/upstream-native-type-definitions-runtime-2026-12-10-attempt05`
(2044 files). Independent receipt SHA256:
`491a207f3ebd513d9d197f8796aba81e5411c69f9d7f0d1a70baae27f6f083e9`.157 public MCP calls, six CLI calls, four whole Evidence pairs,
two whole shared-error pairs and133 focused tests pass. Package discovery has
220 tools/six prompts. The optional full check:pr gate was not run.

Arc's entire2518-instruction /10072-byte reducer has identical raw and normalized
results to the previous baseline. Only Evidence/profile identity changes. Cold:
`ev_e5500d3c6e7502465677c7ce4af494215a03d0e7857be05fc70a7374324a2491`.
Use warm-restored baseline:
`ev_9c97f5b787426da22405cfae3a370d2976550461d9de4bff53f5915268b0fc51`.
Checkpoint key `6d281b6d4fce7d5f2c97671f80c9b335a204fecd4a6b70d44fb3dfea49218e49`;
bridge SHA `f9fee979383adf32778f6609e1a4535a971ae669d30cfbb1dceae397bd47ed6e`.
The new108,483,763-byte packed Program has a verified workspace backup in
`rea-local/.cache/arc-checkpoint-backups-2026-12-10/<key>/`, recorded by this
study's `arc-checkpoint-backup.json`. Old checkpoints/studies remain intact.
No definitions were applied to Arc and no target was executed.

Continue selective integration with remaining native diagnostics and delivery/error
contracts against local overlap. Upstream parity, Arc durable persistence and
broader feature recovery remain open. Do not equate adding caller types with
recovering Arc source types or completing its investigation.

## Latest Mach-O linker metadata checkpoint (2026-12-09)

Read `rea-local/docs/macho-function-starts.md` and
`field-tests/upstream-macho-function-starts-2026-12-09.md`.
`inspect_macho_function_starts` / CLI `inspect-macho-function-starts` decodes
linker starts/inline-data with source coordinates, original FAT selection,
Thumb tags, explicit budgets and qualified preceding-start candidates. It is
standalone and does not disassemble or execute the target. Item88 records
container-width, producing ownership and truthful budget-recovery fixes.

Frozen final runtime:
`rea-local/.cache/upstream-macho-function-starts-runtime-2026-12-09-attempt03`
(2043 files). Independent receipt SHA256:
`0c4a18b19caca96a40ab9d73b9913f3e08d64cf72b21b1a26200a022ba5bf934`.
66 public MCP calls,54 CLI calls,42 whole Evidence pairs,12 whole shared errors,
38 boundary tests and219-tool/six-prompt package verification pass. Six old
complete kernel records remain identical after streamed ownership consolidation.
A real sparse FAT64 source above4 GiB is qualified; never commit its bytes.

All271,299 Arc linker start addresses match LLVM in the complete production
provider vector; MCP count/first/reducer/last pages independently agree. The
vector SHA256 is
`36e1643adcd5ba0d4daa188e01d8cfe35ada563951a6b35c76be80cbda2160ab`.
The reducer entry0x1012a571c is original start index109008. Its whole Ghidra
Evidence remains
`ev_e26441eda7788364349446c3076b77c293e7b2d9fd93431ebf3a4a08495ea3f1`
(2518 instructions /10072 bytes), with the same warm checkpoint/profile.
No app, helper, shipped JS, browser profile, account or service was run.

Continue selective integration with remaining native/type and delivery/error
contracts. Current-main parity, Arc durable persistence and broader features
remain open. Linker metadata is candidate discovery, not feature recovery.
All prior sealed studies keep their original provenance and scope.

## Latest instruction-search checkpoint (2026-12-09)

Read `rea-local/docs/instruction-search.md` and
`field-tests/upstream-instruction-search-2026-12-09.md`.
`search_instructions` / CLI `search-instructions` ports the refreshed9d27f774
Listing query with explicit work/page budgets, exact scalar strings, separate
text/scalar operand provenance and Program-generation-bound live cursors. It
searches existing instruction starts; it does not execute or decode unlisted bytes.

Frozen final runtime:
`rea-local/.cache/upstream-instruction-search-runtime-2026-12-09-attempt03`
(2035 files). Independent receipt SHA256:
`0b1470546d2e49caef27facadbe458e05b10406290b6e9d3aaffb9c654c49d3c`.
88 real MCP calls, eight whole CLI/MCP Evidence pairs, six focused
boundary tests and package verification (218 tools/six prompts) pass. Earlier
failed Java/verifier attempts are retained separately. Item87 records work-count
and continuation ownership fixes, not a previously shipped local regression.

All2518 Arc reducer instruction starts/bytes match LLVM across ten pages; its
whole raw/normalized results remain equal to the prior baseline. The bridge and
instruction-search profile revision change identity legitimately. Cold ID:
`ev_d33ab50fa4759608d2afa6da8276bcf9b9128f5c04e00df3478fc04bb837572b`.
Warm source-bound reducer ID:
`ev_e26441eda7788364349446c3076b77c293e7b2d9fd93431ebf3a4a08495ea3f1`.
Six warm calls confirm whole raw/normalized equality and refuse the cold profile's
cursor. Use this warm-restored record as the next source-bound baseline; do not compare whole IDs with the older ev_bcfa record as if the
profile remained unchanged. A new108,444,376-byte packed Program has a verified
workspace backup recorded in `arc-checkpoint-backup.json`; never commit it.

Continue selective integration with Mach-O function-start overlap, then remaining
native diagnostics/delivery contracts. Arc durable persistence and broader
features remain unfinished. No app, helper, UI, profile or service was launched.

## Latest kernel build-config checkpoint (2026-12-09)

Read `rea-local/docs/kernel-build-config.md` and
`field-tests/upstream-kernel-build-config-2026-12-09.md`.
`inspect_kernel_build_config` / CLI `inspect-kernel-build-config` uses refreshed
upstream9d27f774 with REA+'s existing regular-file ownership. The explicit
`linux-ikconfig-gzip-v1` profile streams source hashing/searches, validates
framed gzip/config syntax, preserves option pages and distinguishes original
versus inflated coordinates and hashes. No genuine/running kernel or boot
behavior is established. Caller controls name search, stored/expanded decode,
retention and paging boundaries; complete-inline delivery stays unchanged.

The independent44-input/62-case receipt SHA256 is
`9826ac3fd27c18cf5b7cfb2fdb87893c7553b4dbdee8b1a4612e9484b768ce10`.
Final runtime:
`rea-local/.cache/upstream-kernel-build-config-runtime-2026-12-09-attempt02`
(2033 files).77 MCP calls /70 CLI calls and54 file-boundary/completion tests
pass, as does installed-package verification (217 tools/six prompts).
Independent checks cover209 spans,25 gzip members and137 returned rows;
all62 retained records survive whole get/export equality. Item86 records
measured coverage and stored-input admission improvements against current source.

Whole Arc reducer Evidence remains
`ev_bcfa3e366648082260ed2ab30da7249c57dcbbe533fb703fde67914c3c471321`
(2518 instructions /10072 bytes); entropy also matches. Earlier attempts,
upstream probes, restore recipes and all verification receipts remain separate.
No target, app, helper, UI, account, service or device was launched.

Continue item62 with the remaining native diagnostics and refreshed additions.
Review instruction-search and Mach-O function-start overlap early because they
may help the saved offline Arc investigation. The old frozen baseline and sealed
studies retain their original scope; this block does not establish current-main
parity for all earlier integrations. Arc persistence/features remain unfinished.

## Latest upstream source refresh (2026-12-09)

The user separately asked whether upstream added more. Read
`field-tests/upstream-rea-refresh-2026-12-09.md` and its inventory/receipts.
Live Git main was `9d27f774837753b84c83e0dbbdf9e5bd595552b7` (December9),
package7.0.0. The earlier saved source is actually November18 `f7849cad`,
although its checkout folder says November24. Static counts match the sealed
baseline260 and real local216 catalogs; refreshed upstream has285 names.
25 endpoint names and46 format IDs are added. Names are not capability claims.

Read-only review cache:
`rea-local/.cache/upstream-review-2026-12-09` (Git objects, no source checkout).
Use `git show 9d27f774:<path>` or populate a separate owned source snapshot;
never rewrite the frozen old source or sealed studies. No upstream module,
provider or target was run and no production code was changed by this audit.

The kernel build-config block is now qualified above against refreshed source.
Continue the remaining blocks with the same ownership/provenance review.
Item62 now records the refresh review. For Arc, early overlap candidates are
instruction search, Mach-O function starts, bounded reads and delivery/type
metadata improvements. Existing investigation and execution restrictions stand.
The broader integration and Arc recovery remain unfinished.

## Latest kernel-module checkpoint (2026-12-09)

Read `rea-local/docs/kernel-modules.md` and
`field-tests/upstream-kernel-module-2026-12-09.md`.
`inspect_kernel_module` / CLI `inspect-kernel-module` adds the
`linux-classic-module-metadata` profile: ordered `.modinfo`, classic CRC/name
records, exact section declarations/hashes and unvalidated signature framing.
ELF32/64 and both byte orders are qualified with four Clang declaration objects
and authored carriers. These are not kernel-built/loadable module controls.
Extended versions, compressed containers, relocations, export layouts,
cryptographic trust and kernel loadability remain unqualified.

Frozen final runtime:
`rea-local/.cache/upstream-kernel-module-runtime-2026-12-09-attempt04`
(2026 files). The main independent receipt SHA256 is
`c270b2168866efc71bfe52d994b72ac63da246db01f1093d86ea407bae2dcb18`.
61 real MCP calls /54 CLI calls and42 file-boundary/completion tests pass.
The installed package gate passes216 tools/six prompts; typecheck, lint,
format/docs/architecture/discovery, unused-code and duplication gates pass.
The final independent verifier checks791 span uses,110 declarations,67 modinfo
rows and22 version rows; all46 retained records survive whole get/export.
Item85 records the actual prepublication CLI integer-schema failure and its
owning fix. Earlier runtime/capture attempts remain separately named.

The original temporary Arc packed Program was absent. Fresh static analysis
recovered the same whole reducer result (2518 instructions /10072 bytes);
final Evidence is
`ev_bcfa3e366648082260ed2ab30da7249c57dcbbe533fb703fde67914c3c471321`.
`arc-comparison.json` shows exactly four changed leaf fields: checkpoint source
filename/hash, profile digest and Evidence ID. All other Evidence fields match
December8. Do not claim whole Evidence equality across this provenance change.
The original executable identity and bridge/profile configuration still match.

The replacement checkpoint is backed up under
`rea-local/.cache/arc-checkpoint-backups-2026-12-09/` with recorded metadata/hash
in `arc-checkpoint-backup.json`. If the configured temporary cache disappears,
restore only that owned snapshot's exact bytes/metadata before reusing its
identity. Do not fabricate the absent older checkpoint or overwrite unrelated
state. These ignored binaries remain local; they are not in Git.

Continue item62: remaining native diagnostics
(hardening, exports/initializers, DWARF, PE tables and other audited overlap),
then the remaining audited groups, then saved offline Arc persistence/features.
The scope calculator is complete. Workers remain unavailable; work sequentially.

## Latest ELF unwind checkpoint (2026-12-08)

Read `rea-local/docs/elf-unwind-ranges.md` and
`field-tests/upstream-elf-unwind-2026-12-07.md` (study started December7).
`inspect_elf_unwind_ranges` / CLI `inspect-elf-unwind-ranges` inventories
serialized `.eh_frame`/`.eh_frame_hdr` under `gnu-lsb-eh-frame`, with exact
pointer operands/bases, CIE1/3 metadata, record/CFI hashes and paged ranges.
Coverage is scoped to that profile. CFA/LSDA evaluation, `.debug_frame`, ARM
EHABI, SFrame, actual runtime unwind behavior and complete function discovery
remain unqualified. Indirect pointers are not followed; ET_REL stays partial.

Main independent receipt SHA:
`b44ac6241122e096e9cae91d25855642c2f450de6a1685286b6c7d2121ef5908`.
81 fixture cases include77 authored carriers and four Clang source/object or
independently EH-relocated controls; three supplied ARM libraries additionally
show EHABI declarations without decoded EH ranges. The compiler carriers are
not full linked/loadable-program controls. Seven full saved-upstream parser
probes establish unsorted-table agreement and native-width-null defects; local
prepublication mapping fixes and exact wide CIE operands are qualified too.
Item84 records the distinctions. Immutable receipts and restore scripts survive.

Final runtime:
`rea-local/.cache/upstream-elf-unwind-runtime-2026-12-07-attempt02`
(2019 files).97 MCP calls /90 CLI calls,34 boundary/completion tests and the
installed package gate pass (215 tools/six prompts).75 successful page Evidence
pairs, nine typed CLI/MCP refusal pairs and five whole prior-reader regressions
are verified. Independent source checks cover2516 spans,728 pointer fields,
263 records,57 returned CIEs and106 returned ranges.81 retained records survive
whole get/export equality. Earlier attempts stay separately named.

Final `mcp-arc/` reproduces whole reducer Evidence
`ev_4d4eff0f1c07bb83a4506957bba7c9de748d5e8a7ccf7d12c476e9cf940eed00`
(2518 instructions /10072 bytes). Arc, helpers, UI and services were not launched.
Continue item62 with the remaining native diagnostics and audited groups, then
saved offline Arc persistence/features. The scope calculator is complete;
workers remain unavailable, so continue sequentially.

## Latest ELF dependency checkpoint (2026-12-07)

Read `rea-local/docs/elf-dependencies.md` and
`field-tests/upstream-elf-dependencies-2026-12-07.md`.
`inspect_elf_dependencies` / CLI `inspect-elf-dependencies` inventories explicit
ELF load-time declarations without a loader, host library lookup or execution.
Missing DT pointers never select SHT-only metadata. Mapping/count/version
uncertainty stays partial; numeric maxima do not establish ABI compatibility.
Source-read-only failure Evidence explicitly has no available inventory.

Main independent receipt SHA:
`9ed45a1160c36177875d04454afec49b0fe9574af514caa1e480f7d5e1012df7`.
Six immutable receipt files describe53 inert carriers /55 cases and three real
WHOOP libraries. Source bytes and before-product LLVM observations qualify
all288 vendor imports. The saved November24 upstream parser was actually run
on five carriers; item83 records missing-DT section fallback, extended symbol
index selection and local prepublication coverage/allocation repairs.

Final runtime:
`rea-local/.cache/upstream-elf-dependencies-runtime-2026-12-07-attempt02`.
70 MCP calls /64 CLI calls,21 file-boundary tests and the installed-package gate
pass (214 tools/six prompts). Earlier attempts remain separately named; final
captures use `mcp-final/`, `cli-final/`, `mcp-arc/` and `package-final.log`.
`restore_oracles.py` verifies/restores inert bytes and explicit members from the
original supplied WHOOP XAPK, without executing any target.

The final runtime reproduces whole reducer Evidence
`ev_4d4eff0f1c07bb83a4506957bba7c9de748d5e8a7ccf7d12c476e9cf940eed00`
(2518 instructions /10072 bytes). Arc was not launched. Full Arc persistence,
features and runtime unknowns remain open. Next in item62: remaining
native diagnostics, then other audited groups, then the saved offline Arc work.
The scope calculator is complete. Workers remain unavailable; work sequentially
rather than repeatedly respawning them.

## Latest ELF separate-debug checkpoint (2026-12-07)

Read `rea-local/docs/elf-debug-links.md` and
`field-tests/upstream-elf-debug-link-2026-12-07.md`.
`inspect_elf_debug_link` / CLI `inspect-elf-debug-link` preserves declarations and
optionally compares one explicit candidate; no derived filename is opened.
Identity comparisons are conditional, with explicit partial/unavailable outcomes.
No XZ/DWARF decoding, debugger loading or target execution is implied.

Frozen independent receipt SHA:
`8702a4750bd02c893eaa8f1ed038de61665f113bb2874528a0791d873814368f`.
70 fixtures /64 cases include four real Clang/llvm-objcopy pairs across ELF class
and byte order. Final runtime:
`rea-local/.cache/upstream-elf-debug-link-runtime-2026-12-07-attempt02`
(2007 files). Final77 MCP /68 CLI calls,19 tests and the package gate pass
(213 tools/six prompts). Item82 records qualified trailing CRC/empty ID policy
and prepublication producer schema/identity repairs. Earlier failed harness/gate
attempts are retained separately; shipping captures are explicitly named.

Arc was checked statically on attempt01: whole reducer Evidence remains
`ev_4d4eff0f1c07bb83a4506957bba7c9de748d5e8a7ccf7d12c476e9cf940eed00`.
Attempt02 changes only the debug provider's output fence and formatting of two
note modules; the full matrix is repeated, and old reader whole Evidence matches.
All bridge/program-loader bytes stay unchanged. No Arc process/UI was launched.

Continue item62 with remaining native/workflow groups,
then the saved offline Arc investigation. The scope calculator is already done;
remaining broader Arc persistence/features and runtime unknowns are still open.
The three independent workers left useful parser/oracle/review files before
becoming unavailable; root completed qualification. Do not rely on their chat
state or repeatedly respawn unavailable workers. Original frozen drafts and
receipts remain unchanged; `oracles/materialize_oracles.py` restores owned inert
bytes/recipes to new scratch paths without executing them.

## Latest scope calculator checkpoint (2026-12-07)

The requested **separate human labor and AI/API estimates** are implemented and
publicly qualified. Read `rea-local/docs/project-scope.md` and
`field-tests/project-scope-calculator-2026-12-07.md`. Tool
`estimate_project_scope` / CLI `estimate-project-scope` takes explicit work packages,
scenario bases and dated caller rates; no paid calls, target execution, live
prices or calendar forecasts. Missing values stay unknown with known subtotals.
The skill invokes it only on a user estimate request. Item80 is complete.

Independent Decimal oracle SHA:
`1815071f24e2d4bb747bb827dae5848d1f79d4bf2515e3911faf3fe396479132`.
The final runtime is `rea-local/.cache/project-scope-runtime-2026-12-07-attempt02`
(2000 frozen files). 41 MCP calls /38 CLI calls qualify16 estimates,20 malformed
inputs, invalid JSON, portability and three whole-identical reader regressions.
Twenty source/filesystem/public-adapter tests pass. Item81 corrects catalog
misattribution of five standalone diagnostic tools to `pwntools-elf`; execution
identities now share constants with the catalog.

Continue selective upstream integration (item62): remaining ELF debug-link,
unwind and other native/workflow groups, then the saved offline Arc
investigation. Broader Arc persistence/features remain open. No Arc UI permission
has been added; retain the authority boundaries above. Historical research
requirements in this study are preserved; the new implementation status/report
supersede their preimplementation status.

## Latest ELF note and shared-reader checkpoint (2026-12-07)

Read `field-tests/upstream-elf-notes-2026-12-07.md` and the sealed receipts.
The final runtime is `rea-local/.cache/upstream-elf-notes-runtime-2026-12-07-attempt02`.
The fifty-source receipt SHA is
`4a459e78a68ac74c118fa64c137ba119bb834a2efc47f3464062e083354e2579`.
The standalone tool preserves PT/SHT aliases and explicit ABI/budget boundaries.
All56 MCP cases and51 CLI cases pass, including31 complete source reports and
621 occurrences; Arc reducer Evidence is unchanged. Item79 records shared
mapper/completion/descriptor ownership repairs. Siginfo qualification is exact128
bytes; the independently authored12-byte upstream-style prefix stays opaque.
The first runtime's Arc/package/siginfo checks and final runtime's fifty-source
CLI/MCP checks are distinguished in the receipts. No Arc process was launched.

User also requested an on-request scope calculator and clarified **both human
labor and AI/API costs, separately**. Item80 and
`field-tests/project-scope-calculator-2026-12-07/research-and-requirements.json`
retain the original researched requirements. The delivered calculator above
supersedes that checkpoint's implementation-next state.

## Latest byte-entropy inspector (completed 2026-12-07)

Read `field-tests/upstream-byte-entropy-2026-12-07.md` and its final receipts.
Main oracle SHA:
`c3e0fed8d0f372cc1a6150f575d2479e9a6a820814321f8851d0fbee190e1931`;
supplemental tied-run SHA:
`dc8035b68157bc7c77832b4385cdc0c4a26a013d034b31cf50f99e9f76d1a4c8`.
Runtime: `rea-local/.cache/upstream-byte-entropy-runtime-2026-12-07-attempt01`,
1986 files; source parent `86c65c2ee2e3cbbbebd170b6a8c11bbc3c0415fb`.

New standalone byte inspector reads the whole stable regular file in bounded
chunks for identity/entropy, while offset/length controls block/run reporting.
Caller max_blocks defaults32768 and is checked before byte reads; it is a
memory/output budget, not a byte-format or transport maximum. Summary retains
the full parent and reports the ten longest runs; actual tied cutoffs and
portable CLI/full-parent parity are verified. Confidence is derived; entropy
does not identify encryption/compression or additional Arc feature behavior.

Independent main/supplemental corpus: ten sources,16 numerical reports/33978
block rows.30 MCP calls/19 CLI calls and50 tests pass, including14 real filesystem
boundaries. Late cancellation and EIO projection findings are fixed as item78.
Source/docs/package gates pass (210 tools/six prompts) with complete cleanup.
All1986 runtime file bytes equal shipping; only one erased unused TypeScript
type was removed after freeze, with before/after source hashes separately pinned.
The original runtime manifest and source oracles stay unchanged.

Five offline Arc calls verify80498448 source bytes,19653 entropy blocks and47
runs; entropy6.732bits/byte is distribution evidence only. Exact whole reducer
Evidence ID remains `ev_4d4eff0f1c07bb83a4506957bba7c9de748d5e8a7ccf7d12c476e9cf940eed00`,
all2518 instructions/10072bytes. All final native lineages are verified empty.
Source/docs/full UTF-8 captures are sealed; binaries/caches/provider projects and
the three intentional local DMG/Rize exclusions remain outside Git.

Continue item62 with remaining native diagnostics, especially ELF notes,
dependencies/debug links/unwind or another inspector after comparing existing
local coverage. The GNU MIPS shared-image prerequisite remains unavailable;
do not install tools or claim object retyping proves a shared link. Broader
upstream additions, Arc persistence/features and Client unknown revision3 remain
open. Preserve the offline authority boundary above.

## Latest older explicit-ABI MIPS (completed 2026-12-07)

Read `field-tests/upstream-mips-older-abi-2026-12-07.md` and its final receipts.
Frozen30-input receipt SHA:
`d44e8b06a2ab7fc14cb9ebcd9851864b0407003d5282bd7e1e04b6008748f539`.
Runtime: `rea-local/.cache/upstream-mips-older-abi-runtime-2026-12-07-attempt01`,
1982 files; source parent `5addd9c3f2203cf51f1a6406f5fe090b2f5c0e45`.

New modern-record ET_EXEC lane: explicit o32/MIPS-I double or MIPS32r1
double/FPXX, both byte orders, complete sources and captured identification0/0.
Pin stock32/default with distinct declaration-bound selection. No Java bridge
change. Generic decoder ISA superset/load-delay limitations, FPXX width, original
prototypes/compiler and runtime state remain explicit unknowns. These compiler
controls use authored relocation-free carriers, not source-linked executables.
Six original compiler variants and292 function slices verify unchanged code/ABI
bytes. Four failed compiler/harness attempts are retained and explained; MIPS-I
double store and conditional controls are excluded after independent rejection.

245 public MCP calls/204 Evidence/21 refusals,12 whole CLI pairs/all21 complete
shared error pairs, snapshot35 Evidence/one actual primitive cache entry and
explicit replay pass.244 focused tests and build/fast/docs/format/knip/architecture/
discovery pass.98 historical/Arc calls preserve62 whole Evidence records and one
whole DOL refusal. Arc retains2518 instructions/10072bytes and the exact whole ID.
All final native lineages are empty;1982 shipping/frozen runtime files agree.
Installed-package gate passes:209 tools/six prompts, full owned workspace cleanup
and verified empty lineage. Source/docs/full captures are sealed by this study's
snapshot manifest; binaries/caches/projects and the three intentional local
exclusions remain outside Git. Existing historical seals stay unchanged.

Next: native diagnostics/another inspector or workflow slice in item62. The
upstream MIPS16 shared corpus needs GNU MIPS assembler/linker. No installed
cross-as/ld or LLVM LLD was found; `shared-prerequisite-review.json` records
searched locations and frozen upstream source hashes. Nothing was installed or
downloaded. Shared/PIC, older and recordless soft-float, other ISA/ABI modes and
full original prototype/hardware conformance remain unqualified. Do not retype
an object as ET_DYN and claim shared-link proof. Arc persistence/features and
Client unknown revision3 remain open. Preserve the offline authority boundary.

## Latest MIPS relocatable objects (completed 2026-12-06)

Read `field-tests/upstream-mips-relocatable-2026-12-06.md` and the final receipts.
Frozen38-input receipt SHA:
`5493efcf654915ea9565067d0e01088f70d74c5a56e3d178babccfa19f583b3c`.
Runtime: `rea-local/.cache/upstream-mips-relocatable-runtime-2026-12-06-attempt01`,
1982 files; source parent `2669d44e1c87f169c9ddba6058a64d175fd1d324`.

New type1 lane: ELF32 LE/BE, modern ABIv0/o32/MIPS32r2, captured identification0/0,
complete ABI/GNU inspection and only optional NOREORDER. Hard/FPXX uses stock32;
soft uses the existing preanalysis private convention. No Java bridge change.
Addresses are analysis coordinates; EXTERNAL/GOT/GP can be synthetic. Original
objects stay unchanged on disk; modified private FileBytes/memory are distinct.
PARTIAL HI16 can remain dangling, and status alone does not establish a correct
link. Source/readback/loader observations and unknown runtime bindings stay separate.

Seven baselines are direct Clang objects (no linking, wrapper or reassembly).
Independent readback:38 files,266 function slices,1467 relocation records,7 GNU
sources. Main qualification:516 MCP calls/463 Evidence/25 refusals,253 allocated
relocation words,105 high/low relationships and65 signed-low carries. All49
function byte ranges and entire modified FileBytes hashes match independent
relocation recomputation. Complete decoded R26 targets include region/alignment.
Dangling/unsupported controls preserve original unresolved words; no success is
inferred from PARTIAL. Raw relocation byte fields can be null, so explicit memory
reads and original input bytes supply the stronger proof. Prototype inference
can remain incomplete and raw pseudocode is preserved without semantic rewriting.

CLI37calls:12 whole Evidence pairs/all25 complete shared error pairs pass.
Snapshot61 Evidence/one actual primitive-cache entry/zero workflow entries;
explicit observed-document replay passes.299 focused tests pass/one Windows skip;
all relevant source/docs/package gates pass (209tools/six prompts).1982 live
runtime files equal the frozen files.96 representative regression calls preserve
54 whole Evidence records and one complete DOL BSS-offset refusal; Arc's whole
Evidence ID and all2518 instructions are unchanged.14 selected-source readbacks
pass. All final native lineages are verified empty. Source/docs/full captures
are sealed by snapshot-manifest.json; local binary/cache/project files and three
intentional exclusions remain outside Git. Existing evidence is preserved.

Continue item62 with PIC/shared/MIPS16 or another inspector/workflow slice.
Older explicit-ABI soft-float, recordless soft-float, full ISA/ABI/prototype recovery and
broader upstream additions remain unqualified. Full Arc persistence/features and
Client unknown revision3 stay open. Preserve the offline authority boundary.

## Latest recordless legacy MIPS (completed 2026-12-06)

Read `field-tests/upstream-mips-recordless-2026-12-06.md` and the final receipts.
Frozen40-input receipt SHA:
`917719f4c53e44106abcf5e3a09a24aa80ad431ea13432c486e86b1e841fe856`.
Final runtime: `rea-local/.cache/upstream-mips-recordless-runtime-2026-12-06-attempt02`,
1982 files; source parent `28c1d223d1465c3c29155253913df32aae51b4bd`.
Attempt01 is preserved; all123 whole Evidence records/IDs equal final attempt02.

New lane: ELF32 LE/BE ET_EXEC, MIPS-I/MIPS32/r2, header ABI0, optional NOREORDER,
captured EI_OSABI/EI_ABIVERSION0/0, fully examined sources, no modern ABI record.
GNU absent/0/1 accepts; GNU5 accepts onlyMIPS32/r2 (minimumMIPSII); GNU3/other
modes refuse. Pin stock32/default as explicitly inferred o32. Source compiler
ABI and authored carrier declarations are separate; no record is manufactured.
Original ABI/FPR width/prototypes and full ISA/hardware/runtime remain unknown.

Item77 fixes an observed constructor-boundary gap: committed pinned-ELF/raw/DOL
modes now dispatch validation even when the current target has another mode.
Before raw/DOL→ELF probes reach client construction with zero native starts;
fixed probes refuse before construction. Six replay/matching controls and17
legacy tests pass. No successful misattributed native session is claimed.

Final public:177 MCP calls/123 Evidence/28 refusals,12 whole CLI pairs/all28
shared error pairs, snapshot21 Evidence/one actual primitive-cache entry/zero
workflow entries.277 focused tests pass/one Windows skip. All relevant source,
docs, unused-code, architecture/discovery and package gates pass (209tools/six
prompts). Live built runtime equals1982 frozen files; test-only stale soft-float
assertion correction happens separately from the native freeze.

Representative affected-mode regressions:86 additional MCP calls including raw
before/current controls.48 whole Evidence records and one complete DOL BSS-offset
refusal are unchanged. Arc keeps its whole Evidence ID and all2518 instructions.
Twelve independent source readbacks pass; two deleted raw files are rematerialized
from exact hex at fresh owned paths, compared using the immediately preceding
runtime on those same paths. Every final native lineage is verified empty.
The final UTF-8 snapshot seals sources/docs/captures; local binaries/caches and
three intentional exclusions remain outside Git. Existing evidence is preserved.

Relocatable MIPS is now qualified above. Continue item62 with PIC/shared MIPS
or the next inspector/workflow
slice. Older explicit-ABI soft-float and recordless soft-float remain unqualified. Full Arc
persistence/features and Client unknown revision3 remain open. Keep offline
Arc authority above; do not launch the app/helpers or use profiles/services.

## Latest MIPS soft-float slice (completed 2026-12-06)

Read `field-tests/upstream-mips-soft-float-2026-12-06.md` and the final receipts.
The immutable 41-input source receipt SHA is
`9c4e391f92beef62db0c93011f9c60e779f08c90f640d6df26ddf0807763bb91`.
Frozen runtime: `rea-local/.cache/upstream-mips-soft-float-runtime-2026-12-06-attempt01`,
1,982 files, source parent `4ef9751dfcbb7d837b8b2d9bd45f315573013239`.

Modern-record ELF32 o32/MIPS32r2 soft-float selects an owned preanalysis private
LE/BE integer-register compiler convention on stock Ghidra12.1.4. Exact source
and generated resources bind Evidence; installed files remain unchanged.
Complete declaration coverage is required. Recordless soft-float, partial soft
tables, PIC/shared, other relocation forms and other Ghidra releases remain
unqualified. Bounded ET_REL support is now qualified above.
The upstream postanalysis bridge is not copied. The private model removes the
float-only variadic consume-general rule too; keeping it would spill doubles
incorrectly despite free argument registers.

Independent XML and Clang proofs, four native model contexts, 332 public MCP
calls /274 Evidence /26 refusals, 56 authored-type semantic checks, actual cache
replay, twelve whole CLI Evidence pairs and all26 shared error pairs pass.
Authored DWARF carries types, never parameter locations. Untyped original
prototypes remain unknown; model storage proof is supplemental and distinct
from public recovery. 184 tests pass /one Windows skip; source/docs gates pass.
Historical GNU MIPS preserves230 observations/48 refusals; RISC-V124,
PowerPC28 and DOL15 whole Evidence records including IDs remain identical.
RISC-V/PowerPC/DOL reused still-available earlier owned fixture paths; exact SHA
readback distinguishes them from unused new copies. The future materializer now
remaps already-rematerialized paths too. Arc preserves all2518 instructions /
10072 bytes; checkpoint source changes cold-to-hit with verified packed-Program
SHA and dependent digests only. Base profile/key/Java bridge are unchanged.
The installed-package gate passes:209 tools/six prompts, full cleanup. All native
lineages are verified empty. The snapshot manifest seals the complete UTF-8
source/docs/captures; local binaries and the three intentional exclusions stay
outside Git. Live compiled runtime matches all1982 frozen files. A test-fixture
Apache attribution header amendment is separately recorded; compiler XML bytes
and production modules are unchanged.

The soft-float checkpoint left inferred-o32, now qualified above. Continue
item62 with older explicit-ABI, recordless soft-float,
unqualified relocation forms, PIC/MIPS16 shared modes or the next inspector/workflow gap. Full Arc
persistence/features and Client unknown revision3 remain open. Keep the offline
authority boundary above.

## Latest GNU-backed MIPS / compressed ELF fixes (completed 2026-12-05)

Read `field-tests/upstream-mips-legacy-2026-12-05.md` and its final receipts.
The immutable 63-fixture source receipt SHA is
`ddb9e979451faaa2c9e9920878f5e14cf00c0929ed1d0ea491347fc833f45adb`.
Frozen runtime: `rea-local/.cache/upstream-mips-legacy-runtime-2026-12-05-attempt01`,
1,980 files, source parent `f89cfb6eb8f6c92bd3448b5a3efe07d07754b35a`.

Shared ELF framing/traversal now owns lossless RISC-V/GNU sources. GNU4/8 and
compound tag32 retain bytes, duplicates, unknowns and explicit coverage. The new
lane requires explicit-o32/MIPS32r2 LE/BE ET_EXEC, complete declaration coverage,
no modern ABI record and explicit GNU FP1/5; NOREORDER set/clear is qualified.
The stock pin is a convention, and FPXX actual FPR width stays unknown. No
inferred-o32 or soft-float/relocatable/shared mode is silently enabled.

Confirmed item 76: MIPS ABI and RISC-V readers interpreted physical compressed
SHT payloads as plain declarations. Both are fixed; encoded bytes/flags/ranges
remain opaque or explicitly refused, and a PT alias cannot hide the SHT source.
The old carved modern-MIPS partial-table exception is intact. The stripped leaf
fixture has Listing instructions with `procedure:null`, no recovered function
inventory and a measured nonexecutable segment; no CFG is fabricated.

Final main plan `matrix-attempt02.plan.json`: 312 MCP calls, 230 Evidence,
48 expected refusals (47 input admission plus one missing-function query).
CLI 60 calls: 12 whole Evidence pairs and 48 whole shared error/diagnostic pairs.
Public encoded-source plan 29 calls over 20 controls, plus 20 before/after reader
proofs. Snapshot: 29 Evidence, one actual primitive-cache entry, zero workflow
entries; explicit observed-document replay passes. 220 focused tests / 17 files
and all relevant source/docs/package gates pass (209 tools/six prompts).
All final native cleanup lineages are verified empty.

Historical regressions preserve 124 RISC-V, 28 PowerPC, 15 DOL and one complete Arc
reducer observation (2,518 instructions). Deleted temporary fixtures were
rematerialized from exact immutable hex with SHA readback; only their selected
source paths and dependent Evidence IDs change. Ordinary RISC-V profile/reader
JSON and charges are unchanged. Arc keeps its saved input path and byte-for-byte
reducer; its checkpoint source changes hit-to-cold after old cache removal, with
only dependent digests changing. Base profile/key/bridge are unchanged.

The GNU checkpoint left MIPS soft-float/relocation/legacy assumptions; the bounded
modern-record soft-float slice is now qualified above. Continue the other modes
and processor/inspector/workflow gaps. Full Arc persistence/features and Client
unknown revision 3 remain open. Keep the offline authority boundary above.

## Latest RISC-V attribute / RV32 ILP32 qualification (completed 2026-12-05)

This bounded block is qualified. Continue the next item 62 slice described below.
Read `field-tests/upstream-riscv-attributes-2026-12-04.md` and the study directory.
The immutable 43-fixture producer receipt is
`974b5131e4ce00490a4a451c201c4c55c8bd9ad5d94f2b682ee9ab0159caed37`.
The final plan is `matrix-attempt04.plan.json`, using runtime
`rea-local/.cache/upstream-riscv-attributes-runtime-2026-12-05-attempt02`
(1,976 files; parent `7898fcba92816e2caf3043a693eab5ab5a620d38`).

Final MCP: 186 calls, 124 Evidence, 26 refusals, 17 admitted fixtures; independent
byte/source/semantic checks pass. CLI: 12 whole Evidence pairs and 26 complete
shared error/attribute-diagnostic pairs pass. Public snapshot: 23 Evidence,
one actual primitive-cache entry, zero workflow entries; replay is observed.
All final owned lineages are verified empty. Source/boundary: 236 pass / one
Windows skip. Shipping/runtime comparison matches all 1,976 frozen files.
Historical checks preserve eight RISC-V observations, 28 whole PowerPC and
15 whole DOL Evidence records, and Arc's complete 2,518-instruction reducer.
RISC-V changes only measured attribute metadata / exact limitation text and
its dependent digests. Arc changes only checkpoint source cold-to-hit and its
dependent digests; the packed source hash is verified. Package gate passes:
209 tools, six prompts, complete disposable-workspace cleanup. Docs, type/lint,
format, knip, architecture and discovery checks pass. The final UTF-8 snapshot
manifest seals the sources, docs and full captures; target binaries remain
outside the committed set.

The reader preserves SHT/PT sources, unknowns, duplicates, malformed bytes and
partial table/source/capacity coverage. The private `RISCV:LE:32:REA-ilp32` /
`rea-ilp32` module uses source-bound stock12.1.4 resources; installed files are
unchanged. Compiler storage proof `softfloat-proof/attempt05` passes using
separate Program contexts. `__stdcall` is the model's prototype name, not full
original ABI recovery. Automatic wide-return inference still yields void in
some cases; complete instructions and raw provider text remain intact.

Three confirmed fixes: opaque foreign-vendor framing; mode0400 private decoder
(to prevent absent-source recompilation); new-private-lane refusal for incomplete
ELF header tables after Ghidra's observed ElfSymbolTable division-by-zero crash.
The latter refines initial 19/24 policy expectations to qualified 17/26 in a
separate receipt; source byte oracles are not rewritten. Prior attempts retain
recorder errors, the real loader crash and sandbox socket/process restrictions.
Do not overwrite earlier captures or turn unavailable lineage into an empty
claim. Disk space is restored (about 2.5 GiB during serial qualification);
no evidence, research or frozen runtime was removed.

GNU-backed MIPS is now qualified above. Continue the remaining processor /
inspector/workflow gaps in item 62. Full Arc persistence/features and Client
unknown revision 3 remain open. Preserve the offline authority boundary above.

## Latest explicit DOL integration (completed 2026-12-04)

Read `field-tests/upstream-dol-2026-12-04.md` and its final plans, independent
producer/semantic verifier and sealed artifacts. Explicit `gamecube-dol` maps
PPC32 BE cached MEM1 sections and BSS-minus-data gaps with the fixed stock
PowerPC/default analysis convention. No filename detection, Gekko extension,
original ABI, boot or hardware execution is established. Caller entry omission
and accepted spelling remain distinct in complete target/Evidence identity.

Final DOL runs: 288 public MCP calls, 222 Evidence records, 38 expected refusals;
13 independently authored seeded functions; ten complete CLI/MCP pairs and
22 CLI refusals. All 32 independent source files retain their original hashes.
221 source/boundary tests pass / one platform skip across 20 files; build,
type/lint, docs, format, architecture guards, knip, discovery and the installed
package gate pass. Package exposes 209 tools and six prompts. Native cleanup
lineages are verified empty. Public snapshot round-trip preserves 15 Evidence
records but has zero provider/workflow cache entries; a separate application
boundary test qualifies actual cache replay and entry-identity rejection.

Eight historical RISC-V and 28 PowerPC complete raw/normalized observations,
and Arc's complete 2,518-instruction reducer observation, are preserved. Mapping
permission policy tokens advance; Arc also receives the measured new bridge
commitment and dependent checkpoint identity/source. Whole old Evidence IDs
are deliberately not retained. The final shipping comparison matches all 1,972
files in the frozen runtime byte-for-byte, including after removing an unused
TypeScript-only alias.

Frozen runtime: `rea-local/.cache/upstream-dol-runtime-2026-12-04-attempt02`;
source parent `4376841b8268fd9748ad72d1c80a04f39c9f02f5`. Earlier attempts are
separate. One inherited regression close path was correctly refused because
its historical output existed; its sealed hash is unchanged and the corrected
fresh-output run passes. DOL caller and double-store C return prototypes remain
unknown; raw provider text equals the normalized text, so no projection bug is
established. Source labels are oracle labels, not recovered DOL symbols.

RISC-V attributes/RV32 soft-float and GNU-backed MIPS are now qualified above.
Continue the remaining processor and inspector/workflow gaps. Full Arc
persistence/features and Client unknown revision 3 remain open. Preserve the
offline Arc authority boundary above.

## Latest PowerPC baseline integration (completed 2026-12-04)

Read `field-tests/upstream-powerpc-2026-12-03.md`; the directory records the
December 3 start and December 4 qualification. EM_PPC20 ELF32 BE ET_EXEC with
flags zero pins `PowerPC:BE:32:default` / compiler `default`. ISA attributes,
original ABI and linkage remain unknown. Generic PE/Mach-O/raw variants do not
acquire PowerPC support; EM_PPC64=21 is not this family. All caller overrides
and unqualified project/checkpoint/extension/Windows modes are refused.

Shared pinning composition keeps existing RISC-V profile values unchanged and
checks metadata, selection tag, loader and exact authenticated language/compiler.
524 source tests pass / one platform skip; 75 PowerPC MCP calls (62 successful,
13 expected refusals), 51 Evidence records, ten whole CLI/MCP pairs and twelve
CLI refusals pass. All 25 snapshot records roundtrip exactly; provider/workflow
cache entry counts are zero. Eight historical RISC-V Evidence records across
four profiles and Arc's complete 2,518-instruction Evidence remain identical.
Package/build/type/lint/docs/format/discovery gates pass. No target code executed.

Frozen product runtime: `rea-local/.cache/upstream-powerpc-runtime-2026-12-04`;
source parent `8d8ab4a6033e49840155c3e24271e323f0883d9b`. Two load bases use
independent wrappers around relocation-free LLVM23.1.6 objects, not source-linked
executables. The stock opinion leaves variant selection unspecified; no actual
automatic e500 selection was established. All native Java bridge files are unchanged.

The caller still decompiles as void while its leaf is inferred as integer;
source LR/stack/control flow is qualified but original interprocedural R3 return
typing is unresolved. Raw provider text equals normalized output; no REA+
projection bug was established. See the exact signature-boundary receipt.

Repeated ENOSPC interrupted initial checks; 458 byte-identical historical
catalog copies were APFS-cloned with all paths/content retained, recovering
about 2.8 GB. The first package gate failed with a Hopper launch error while
space was exhausted; exact cause remains unproved. It also exposed a confirmed
driver bug: failure skipped the final lineage audit. The repository driver now
always attempts cleanup/audit, retains a failed workspace and preserves primary
errors; six fault controls and a serial package repeat pass. This post-capture
development-verifier source hash and fault controls are recorded separately;
the immutable product runtime's original script copy is unchanged. Initial failed
package lineage was not recorded.

The first RISC-V regression plan accidentally retained the old snapshot output
path. Existing-file refusal protected that capture; the corrected final lifecycle
passed without overwriting it. Failed plans/logs remain alongside qualified results.

DOL is now qualified above. Advanced PowerPC/RISC-V/MIPS,
full Arc persistence/features and Client unknown revision 3 remain open.

## Latest RISC-V baseline integration (completed 2026-12-03)

Read `field-tests/upstream-riscv-2026-12-03.md` and its independent source/LLVM
receipts, frozen runtime and complete public Evidence. The baseline admits
RV32/RV64 little-endian ET_EXEC with double-float flags 0x4/0x5, pinning the
stock `RISCV:LE:{32|64}:default` language and `gcc` compiler specification.
Caller language overrides and unqualified checkpoint/project/extension modes
are refused. ISA attributes and linkage are uninspected; generic decoding does
not establish complete p-code semantics. No target code was executed.

481 selected tests pass / one Windows-only skip; 139 MCP calls (118 successes,
21 expected refusals), 101 Evidence records, 14 whole CLI/MCP pairs, 20 CLI
refusals and package/build/type/lint/docs/format/discovery checks qualify the
slice. All 25 snapshot Evidence records roundtrip exactly. Snapshot provider/
workflow cache entry counts are zero, so this is not a cache-hit claim.
Arc's complete 2,518-instruction Evidence is identical, including its ID.
The native Java bridge and previous raw runtime remain byte-identical.

Runtime: `rea-local/.cache/upstream-riscv-runtime-2026-12-03`;
source parent `7d6b43e0783a68fe77d3eb931732764b261f09b1`. The executable
controls are independent wrappers around relocation-free LLVM23.1.6 objects;
no installed ELF linker was available. Only macOS Ghidra12.1.4 was exercised.
Disk exhaustion was resolved by APFS cloning 291 byte-identical old cache
catalog copies; every path and content hash was retained, recovering about
1.7 GB. Failed sandbox tests and the CLI verifier's initial nonexistent-command
attempt are retained alongside their qualified repeats.

PowerPC32 BE, DOL and bounded RISC-V attribute/ILP32 profiles are now recorded
above. Expanded MIPS and advanced RISC-V modes remain independent follow-ups.
Full Arc persistence/features and Client unknown revision 3 remain open.

## Latest explicit raw CPU integration (completed 2026-12-03)

Read `field-tests/upstream-raw-images-2026-12-02.md` and the final frozen runtime,
source commitments, independent receipts and verification records. The new
`format: raw-binary` requires architecture, load_address and independent
entry_point. Six fixed Ghidra profiles preserve caller spellings/canonical
coordinates, file identity, complete mapping, entry mode and explicit unknowns.
The profile is static; no board, boot, reset-vector, Thumb or runtime claim.

311 selected tests pass / one Windows-only skip; 154 raw MCP calls (138 successes,
16 refusals), 36 CLI checks / 22 whole Evidence pairs, 67 historical firmware
Evidence matches, static Arc parity and the final package gate pass. Snapshot
controls establish binding and saved Evidence; their provider-cache entry counts
are zero, so they do not prove a cache hit. The separate application regression
records and looks up an actual cached execution and preserves its raw subject.

Actual issues fixed: raw entry/load conflation avoided in the new contract;
shared bridge no longer assumes every Raw Binary import is DOS COM; generic
fallback and cached-subject copies retain format-specific identity. A stale fake
handshake capability list and SDK lifecycle/validation handling in qualification
scripts were also repaired; failed attempts remain alongside the final run.

Runtime: `rea-local/.cache/upstream-raw-images-runtime-2026-12-03-final`;
source parent `cd24da74dcdcfc68311221b1f0420adbde3ae85e`. The initial frozen
runtime is retained separately. Disk exhaustion interrupted source work on
December 2; space was available on December 3 and final native checks resumed.
Four LLVM producer profiles are independent; 6502/m68k have manual recipes with
external assemblers/disassemblers explicitly skipped. Native execution was not
performed. Only macOS Ghidra 12.1.4 was exercised in this field run.

The bounded RISC-V profile is now recorded above. Continue item 62 with
PowerPC header-and-language profiles, then DOL, keeping advanced
MIPS/soft-float/relocation lanes independent. The MIPS
partial-header concern was reviewed against existing docs/profile/Evidence and
real-verifier assertions: it is intentional qualified support, not a bug.
Full Arc persistence/features and Client unknown revision 3 remain open.

## Latest devicetree integration (completed 2026-12-02)

Read `field-tests/upstream-devicetree-2026-12-01.md`, its frozen runtime/source
manifest and raw qualification records. `inspect_devicetree` / CLI
`inspect-devicetree` inspect local FDT v16/v17 with full raw property bytes,
reservations and qualified string/cell/reg/reference candidates. Retained
summary and devicetree pages include selected bytes/values and all original
limitations. Bindings, applied overlays and actual hardware remain unknown.

454 tests across 43 files, 59 devicetree MCP calls (24 expected refusals), 60
current CLI calls (35 whole Evidence pairs), 67 exact historical firmware
Evidence matches, 38 authenticated snapshots and static/docs/discovery checks
pass. The installed package gate passes with 209 tools and six prompts;
six recorded owned lineages are verified empty after shutdown.
Arc's full 2,518-instruction observation is identical. The old checkpoint
generation was unavailable, so the fresh/published checkpoint source and its
profile/Evidence digests legitimately differ; do not claim identical whole
Evidence across those profiles. A first export refused an inherited existing
historical path, preserved untouched; the qualified repeat used a new path and
completed export/close with an empty verified owned lineage.

Runtime: `rea-local/.cache/upstream-devicetree-runtime-2026-12-01`;
source parent `e775520bbae58d5ce0a1073e5bc05d65880a2ecb`. Captures/verification
span December 1–2; full raw attempt logs remain. No Arc/helper was launched.
The explicit raw-image follow-up is recorded above. Continue the remaining
RISC-V, expanded MIPS and PowerPC/DOL lanes independently.
Compressed/source-dependent OTA, unknown type 14, signatures/source verification,
recursive expansion, full Arc persistence/features and Client unknown revision 3
remain open. `dtc` was absent; independent Python fixtures qualify this slice,
not an external producer or physical device.

## Latest selected OTA reconstruction (completed 2026-12-01)

Read `field-tests/upstream-ota-reconstruction-2026-11-26.md` and its verification,
frozen source/runtime commitments, independent inputs/output oracles and replies.
Explicit `android_ota_partition_index` adds one complete REPLACE/ZERO logical image
alongside stored entries. Original indices, write/source maps, overlaps, clipping,
output admission and partition-hash comparisons are retained; omission preserves
all stored-only defaults. No implicit padding, source reads or decompression.

385 tests across 34 files, 150 MCP calls (45 expected refusals), 58 CLI calls,
16 current whole Evidence pairs, 31 historical matches, six extraction pairs,
ten image oracles and 91 readbacks pass. Static/docs/discovery (1,000 files),
package (208 tools / six prompts), 37 historical snapshots and verified empty
owned lineages qualify the completed runs. Arc's complete 2,518-instruction /
10,072-byte reducer Evidence is unchanged under the same partial profile.

Public captures are from November 26; source/runtime hashes were unchanged on
December 1. The interrupted package log was lost during restart; the resume note
records this and the final package gate passed in a fresh run. Retain all captures.
Runtime: `rea-local/.cache/upstream-ota-reconstruction-runtime-2026-11-26`; source
parent `07a22403ed38a5f1efa2b70bfbcae75039fd6344`.

The devicetree follow-up is recorded above. Compressed/source-dependent OTA, unknown
operation 14, signatures/source-image verification, full Arc persistence/features,
Client unknown revision 3, recursive expansion and raw CPU/board lanes remain open.
The logical-clipping profile does not establish producer/device acceptance.

## Latest Android boot / stored OTA integration (2026-11-26)

Read `field-tests/upstream-android-firmware-2026-11-26.md`, its verification,
frozen runtime/source commitments, independent fixtures, replies and readbacks.
Item 62 includes boot v0–v4/vendor v3/v4 and stored OTA v2 readers. Boot raw
headers/components/table/AVB facts and OTA manifest/operations/extents/raw fields
remain inline. Supported operation-data SHA-256 is checked; signature, source and
partition hashes remain unverified. OTA children are stored blobs, never claimed
as reconstructed partition images.

Fixed hidden resource caps, pre-expansion metadata admission, vendor table
argument-count limits, raw/unsafe-u64 preservation, unpadded AVB handling and
literal Unicode BOM loss. 370 tests across 31 files, 62 MCP calls (13 expected
refusals), 40 CLI calls, ten complete current Evidence pairs, 21 historical
firmware matches, five extraction manifest/file pairs and 89 readbacks pass.
Static/docs/discovery (997 files), package (208 tools / six prompts), 36 historical
snapshots and empty owned lineages qualify the slice. Arc's complete reducer
Evidence remains unchanged at 2,518 instructions / 10,072 bytes under the same
partial analysis policy.

The selected reconstruction follow-up is recorded above. Continue with
**devicetree inspection**; compressed/source-dependent requirements remain explicit. Full Arc persistence/features, Client
unknown revision 3, recursive expansion and raw CPU/board loading remain open.
Runtime: `rea-local/.cache/upstream-android-firmware-runtime-2026-11-26`; source
parent `d4a54894c46f3fac904e8fed8468633e833f1f59`. No target execution or services.

## Latest ESP flash layout / partition / OTA integration (2026-11-26)

Read `field-tests/upstream-esp-flash-2026-11-26.md`, its verification, frozen
runtime/source commitments, independent fixtures, public replies and readbacks.
Item 62 adds explicit `esp-flash-image` interpretation with raw origin/table
selectors bound to session, snapshot and Evidence identity. Partial/missing
partitions retain declarations and actual stored windows; MD5/CRC and conditional
OTA selection retain their assumptions and unknown running state.

Fixed erased OTA false corruption, leading-partition omission, resource admission
before interpretation/expansion and changed-carrier retargeting across structured
firmware. 336 tests across 28 files, 39 MCP calls (six expected refusals), 28 CLI
calls, seven complete current Evidence pairs, 14 historical firmware matches,
four extraction manifest/file pairs and 78 readbacks qualify the slice. Static,
docs, discovery (994 files), package (208 tools / six prompts), 35 historical
snapshots and empty owned process lineages pass. Arc's complete reducer Evidence
is unchanged: 2,518 instructions / 10,072 bytes under the same partial profile.

The Android stored-carrier follow-up is recorded above. The reconstruction follow-up is recorded above; continue with devicetree inspection. Explicit flash
interpretation is not device execution, cryptographic authentication, decryption
or proof of a running partition. Full Arc persistence/features, Client unknown
revision 3, recursive firmware expansion and raw CPU/board loading remain open.
Runtime: `rea-local/.cache/upstream-esp-flash-runtime-2026-11-26`, source parent
`3d168a1c2816466c8244a451e61b6777c3af4532`. Preserve all previous captures.

## Latest uImage / FIT / standalone ESP integration (2026-11-25)

Read `field-tests/upstream-uimage-fit-esp-2026-11-25.md` and its verification,
frozen runtime/source commitments, independent fixture builder/hex receipts,
public replies and stored-byte readbacks. Item 62 now includes legacy uImage,
FIT and standalone ESP32-family inspection/extraction via existing artifact tools.
Header/component/segment/configuration/hash/signature facts survive; signatures
remain unauthenticated and compression/cipher bytes remain stored bytes.

Fixed complete-FDT FIT recognition beyond prefix windows, explicit resource
admission before metadata/hash work, repeated-digest reuse, CPU diagnostics,
overlap preservation and exact invalid signature-candidate facts. A bounded
retaining decoder shares the previous stable source/stream/cleanup owner.
249 selected tests across 18 files, 76 MCP calls (25 expected refusals), 21 CLI
calls, six current full Evidence pairs, eight complete historical firmware
Evidence matches, four extraction manifest/file pairs and 30 readbacks pass.
34 historical snapshots and check/docs/discovery/package gates pass (208 tools,
six prompts). Process lineages verify no owned descendants remain. Arc's whole
2,518-instruction / 10,072-byte reducer Evidence and partial-profile caveats are
exactly unchanged. No target execution or service/account/profile use occurred.

The ESP flash-dump origin/layout, partition and OTA follow-up is recorded above;
the Android stored-carrier follow-up is recorded above. The reconstruction follow-up is recorded above; continue with devicetree. Do not mark the broader ESP/firmware or Arc
investigation complete. UF2 file-container/MD5/tag interpretation, raw CPU/board
loading, full Arc persistence/features and Client unknown revision 3 remain open.
Runtime: `rea-local/.cache/upstream-uimage-fit-esp-runtime-2026-11-25`; receipts
pin source parent `381bf4d4a089d068f0456d03ff24ec78af3d763d`. Preserve prior captures.

## Latest UF2 / DfuSe integration (2026-11-25)

Read `field-tests/upstream-uf2-dfuse-2026-11-25.md` and its verification/runtime
receipt, independent fixture hex/build script, raw public replies and readbacks.
Item 62 now includes root UF2/DfuSe inspection and extraction through existing
artifact tools. Family-specific sparse ranges, numbering/unknown coverage,
targets/elements (including empty-target names), carrier offsets and CRC facts
survive. Byte/run/element budgets are explicit and admitted early; failures and
finish state are sticky. The stable descriptor/stream/cleanup owner is shared
with HEX/S-record. CRC continuation is explicit and observed-untrusted, separate
from SHA-256 entry contradiction records.

129 tests across 12 files, 40 qualified MCP calls (12 expected refusals), 15 CLI
calls, five complete current CLI/MCP Evidence pairs, three historical HEX/S-record
Evidence matches, four extraction manifest/file pairs and 14 file readbacks pass.
33 historical snapshots authenticate unchanged captures/original living versions.
Check/docs/discovery/package gates pass; 208 tools and six prompts remain. The
first sandboxed firmware capture could not inspect process lineage; it is retained
and superseded by the qualified capture with verified empty owned lineage.
Arc's complete reducer Evidence is exactly unchanged, including the 2,518
instructions / 10,072 bytes and partial-profile caveats. No target execution.

The uImage/FIT/ESP and Android stored-carrier follow-ups are recorded above.
Devicetree and separately qualified CPU lanes remain open; the selected OTA follow-up is recorded above. UF2 file containers and MD5/tags remain explicit
unsupported scope. Full Arc, Client unknown revision 3 and broader durable
persistence remain open. Runtime is frozen in
`rea-local/.cache/upstream-uf2-dfuse-runtime-2026-11-25`; receipts pin parent
`acb1d18e0607110ac12015d0a730e69c16b514b3`. Do not rewrite historical captures.

## Latest upstream text-firmware integration (2026-11-25)

Read `field-tests/upstream-hex-records-2026-11-25.md` and its verification receipt,
source/runtime versions, inert text fixtures, raw replies and extraction readback.
Item 62 now includes Intel HEX / S-record root carriers through existing artifact
inspection/extraction. Sparse address regions, declaration/checksum facts and
unknowns survive; decoded addresses never become carrier-file offsets. Typed
byte/run budgets and stable descriptor/payload ownership are explicit.

The target-format vocabulary is shared by lifecycle, Evidence and snapshots,
including previously omitted APKS/AAB/APK-set lifecycle outputs. S0 addresses
and count-declaration scope are retained. Decoders cannot recover success after
failure/finish, late binding checks the actual decoded carrier, and failed close
remains owned. Region digests are observed hashes, not invented declarations.

82 selected tests, 43 final MCP calls (37 successful), seven CLI calls including
three complete Evidence pairs, eight file readbacks and 32 historical snapshots
qualify the slice. Both frozen runtime generations and initial failures are
preserved. The final package gate passes with 208 tools, six prompts and verified
empty lineage; check/docs/discovery pass too.
Arc's complete reducer Evidence still exactly equals
`ev_1bea31a590d22c0700ef16b5f4f6d0444fff488bb873e1a73b31e8767677ba45`:
10,072 bytes / 2,518 instructions, with the same profile and partial-policy caveats.
No target executable, helper, shipped JavaScript, device/account/profile, UI or
service was executed or used.

The UF2/DfuSe, uImage/FIT/ESP and explicit flash follow-ups are recorded above.
Devicetree and separately qualified raw CPU lanes remain open; the selected OTA follow-up is recorded above. Root text-carrier
support does not add recursive nested decoding or board operation. Full Arc,
Client unknown revision 3 and durable persistence remain open.

## Latest upstream file-backed export integration (2026-11-25)

Read `field-tests/upstream-decompile-export-2026-11-25.md` and its verification
receipt, runtime/source commitments, public replies, bundles and output text.
Item 62's decompile_all review/selective integration is complete. The new tool
and CLI decompile-all export analyzed procedures to files with a compact
manifest/index, verified target/provider/profile resume and immutable attempt
records. Conflicts and unknowns survive; explicit inline batches remain separate.
Transient reads do not retain new pseudocode bodies. Known session metadata
edits block export until reopen, including edits during an in-flight read.
Resources remain owned through failed cleanup; verified record publication is
acknowledged before later cleanup can fail. No stale-lock reclamation is inferred.

50 selected tests, 18 real Ghidra MCP calls (17 successful), two exact CLI/MCP
Evidence pairs and eight identical output files, 31 historical snapshots,
check/docs/discovery/package gates qualify. The package advertises 208 tools
and six prompts. The owned four-entry inventory exports three bodies plus one
external entry; a settled resume skips all four. Both sessions retain zero
pseudocode records from export reads. Two exploratory Hopper startup failures
are preserved and excluded from qualification; other hosts/providers remain
unverified by this slice.

Arc's fixed hash, 2,537 seeds and one-second partial policy remain selected.
All 11,330 inventory entries remain observed; only the selected reducer is
exported here. Its complete 63,696-code-unit pseudocode equals the earlier 16
pages, and the 10,072-byte / 2,518-instruction result is unchanged. The Evidence
ID changes solely because the checkpoint source is now a verified saved generation
rather than the prior cold source:null. No target/helper/shipped JavaScript,
profile/account, UI or service was executed or used.

Full Arc feature recovery, Client unknown revision 3 and durable persistence
remain open. Item 62's checkpoint extensions/host qualification remain separate;
structured offline firmware readers are the next independently proceedable
integration group. Do not equate directory export with original source recovery.

## Latest upstream analyzed-memory search integration (2026-11-25)

Read `field-tests/upstream-byte-search-2026-11-24.md` and the verification receipt.
search_bytes / CLI search-bytes now inspect initialized byte-addressed loaded
memory with masks, inclusive bounds, contiguous-block matching, exclusions and
bound continuation. Cursors commit the query/profile and Program generation;
metadata edits invalidate them. Search is live rather than immutable replay.

Owned controls caught the existing original-file mapping tool returning an
auxiliary object's offset zero as a target offset. Both consumers now share the
full immutable target source rule; genuine header offset zero remains valid.
A real concurrent Arc/package ENOSPC failure also exposed missing remote capacity
classification. The bridge now emits an owned disk code and the adapter projects
capacity remediation; unrelated remote strings stay unclassified. Ten controlled
Java cases and the MCP boundary qualify the repair. The failed runs remain saved.

90 selected tests, seven full CLI/MCP Evidence pairs, release MCP controls,
package/type/docs gates and 30 historical snapshots qualify this slice. The user
approved npm download-cache cleanup; installed packages were preserved. Arc's
serial release replay succeeds with the same 2,537 seeds and one-second policy.
Its complete normalized reducer remains exactly 10,072 bytes / 2,518 instructions.
Exact/masked queries find its start and two pages recover all 12 selected zero
bytes. New bridge/profile commitments correctly produce new Evidence IDs.

No Arc/helper/shipped JavaScript, account, profile, UI or service was executed
or used. Full Arc recovery and Client unknown revision 3 remain open. Next item
62 scope is decompile_all / bulk export; other integration groups remain open.

## Latest upstream native relationship/context integration (2026-11-24)

Read `field-tests/upstream-native-observations-2026-11-24.md` and its verification
receipt, frozen runtimes/source versions, raw MCP/CLI captures and bundles.
Six native families have retained observation/context pages. Summary is additive
for four primitives and call graphs; complete remains default. CLI portable
parents and seven exact CLI/MCP Evidence pairs qualify the shared projector.
Missing profiles retain unknown totals, distinct from examined empty caveats.

Call graphs stop admitting provider reads after cancellation or unsafe cleanup;
completed nodes, pending identities and source caveats survive in typed partial
failures. Workflow revision 2 avoids old graph semantics. Ordinary node errors
remain explicit. CLI coverage metadata now matches the earlier inventory/batch
commands, and nested delivery settings are refused before target admission.

101 selected tests, public owned/Ghidra controls, package/type/docs checks and
29 historical snapshots qualify this slice. The qualified core completed 88
MCP calls (one expected incompatible-view refusal); four final Arc calls passed.
Arc has 70 recorded reducer callees, reconstructed through 64 + 6 rows. Its
instruction Evidence remains exactly the prior 10,072 bytes / 2,518 instructions.
The 2,537 seeds and original one-second partial Program are preserved. No target
executable, helper, shipped JavaScript, profile, account, UI or service was used.

Next integration scope: analyzed-memory search_bytes and decompile_all/export.
Broader Arc feature recovery and Client unknown revision 3 remain open.

## Latest upstream native inventory/batch integration (2026-11-24)

Read `field-tests/upstream-native-pages-2026-11-24.md` and its qualified receipt,
source/deletion manifest, raw MCP/CLI captures, bundles and history receipt.
Item 62 now includes summary delivery for five native inventories/searches and
batch_decompile, native-inventory source-index pages, batch filtered item pages
and indexed Unicode-safe text pages. Complete stays default. CLI native-inventory,
batch-decompile and search share portable complete Evidence bundles for summary.

Batch reads are sequential; null pseudocode is unavailable, not an invented
output error. Duplicate selectors keep their original indices and observed
identities. Each item retains its own caveats. Cancellation (including Hopper's
typed cancellation) and unconfirmed cleanup stop admission and preserve completed
prefix facts with source identity. Workflow revision 3 separates old semantics.
The repository-skill verifier's tracked-deletion failure during the CLI helper
rename is fixed; tracked-only authority and unexpected-missing-path failures remain.

134 selected tests, 47 qualified MCP calls (46 successful), six full CLI/MCP
Evidence pairs, package/type/docs checks, test discovery and 28 historical
snapshots qualify. Live provider scope is macOS Ghidra 12.1.4; other providers'
interruption behavior is fixture-backed. The rejected 256 KiB test budget was
an invalid input, captured with zero calls and clean lineage. Actual 10 MiB
runs accept the complete procedure reply (~7.9 MB) and its summary (~13 KB).

Arc's verified existing Program still yields 11,330 retained procedure rows,
with discovery coverage unknown. The reducer's complete 63,696-code-unit
pseudocode body reconstructs from 16 pages; duplicate batch selections remain
separate. Its instruction read is exactly the prior checkpoint Evidence:
10,072 bytes / 2,518 instructions, preserving the 2,537 seeds and original
one-second partial-analysis state. No Arc/helper/fixture executable was launched.
The broader feature frontier and Client unknown revision 3 remain unchanged.

Next upstream scope: other native-observation/context views, analyzed-memory
search_bytes and all-functions decompilation/export, then the remaining item 62
groups. Checkpoint extensions/automatic route refresh/stale-lock recovery remain
open. Keep the offline boundary above and preserve all older captures.

## Latest upstream owned-checkpoint integration (2026-11-24)

Read `field-tests/upstream-ghidra-checkpoints-2026-11-24.md`, its final runtime
manifest and verification receipt. Item 62 now includes opt-in
`REA_GHIDRA_CHECKPOINT_DIR` for native Linux/macOS ELF/PE/thin Mach-O with
seeded and bounded analysis. The complete profile, packaged bridge, executable
and selected packed Program identify state. Initial analysis and acknowledged
metadata edits are published atomically under one private publisher lease.
Restores import a verified private copy with `-noanalysis` and preserve the
original completion flag and seed report. User projects and executables are
never saved. No Arc or fixture executable was launched.

The final Arc cold/warm public MCP comparison returns identical normalized
results: 10,072 reducer bytes and 2,518 instructions, retaining
`analysis_complete=false`, `analysis_timed_out=true`, and the one-second budget.
Cold query plus initial publication took 57.0 seconds; warm query 10.4 seconds
on this run. This improves repeated static analysis, not the Arc feature
frontier or Client unknown revision 3.

Confirmed fixes: retire immutable snapshots at mutation admission because
publication can fail after the in-memory edit commits; latch that failure
until close/reopen; preserve write-failure and ENOSPC context in public errors;
canonicalize absent roots beneath symlinked parents. Failed cleanup keeps its
owners. Source/composition tests pass (118), lifecycle tests pass (57 plus one
platform skip), and real CLI persistence, MCP readback, changed seeds and
corrupt/publication-refusal controls qualify the boundary.

Checkpoint extensions, Windows/special loaders, automatic profile refresh
after retirement and automatic stale-lock recovery are not established. Close
and reopen to bind saved state. A crash can leave `publisher.lock`; preserve
it until the publisher is independently confirmed stopped, or choose another
directory. The newer integration above qualifies native inventory/batch pages. The
broader Arc investigation remains open.

## Latest upstream project-copy checkpoint (2026-11-24)

Read `field-tests/upstream-ghidra-projects-2026-11-24.md` and its final
`verification-current.json`, `runtime-current-manifest.json`, CLI, history and
snapshot receipts. Item 62's selected-project slice is done. `REA_GHIDRA_PROJECT_PATH`
selects an expanded `.gpr`; optional `REA_GHIDRA_PROGRAM_NAME` selects one root
Program. The full selected pair and local Java bridge sources are committed;
Ghidra reads a verified private copy without auto-analysis or analyst edits.
Original completeness/settings are unknown, saved seeds historical. The saved
Program's declared executable SHA must identify the supplied executable;
unavailable identity, mismatch and stale copy are explicit refusals.

108 tests pass with one platform skip. Final-runtime MCP, CLI parity and
malformed controls pass, alongside build/fast/docs/package checks and 26
historical snapshots. The final seeded Arc regression preserves the previous
profile, 2,537 seed functions, 10,072-byte reducer body and 2,518 instructions.
No Arc/helper/fixture executable was run. Swift recovery implementations are
unchanged; Java bridge changes add selected-project authority/identity handling.

The newer checkpoint integration above adds owned persistence separately.
Selected-project inspection still never updates caller projects. The Arc
feature frontier and Client unknown revision 3 remain unchanged below.

## Latest controller/selector checkpoint (2026-11-24)

Read `field-tests/arc-restore-ui-2026-11-24.md`, its finding index,
qualification/CLI/history receipts and snapshot manifest. Item 75 is done:
exact `objc_class_name` (CLI `--objc-class-name`, facet objc) scans all local
class-index identities before bounded decode. It preserves aliases, uncertain
identities and selected scope, skips standalone protocol/category inventories,
and retains the aggregate budget. Distinct same-name class summaries now own
their own methods. Arc FIRApp yields 45 methods / two root-metaclass records
at the original 6,000 cap; all 1,960 identities were checked. Two controller
name misses are index-only negatives; Swift positively binds the controller.

The selected controller creates RestoreSidebarDataFlow; handler `0x1001ecfe4`
guards the Optional selected file and flow box, then starts a MainActor task.
A cast-success lane creates SyncEngine and enters removeCloudKitZone preparation
before the local restore worker; the other lane directly calls the worker.
Public constructors/selectors bind deletion-input operations and enqueue
requests, not an observed CloudKit result. Worker true reaches `0x10227a774`:
a restart preference is set, `0x10227b218` prepares `/bin/bash -c` using
`arc_restart_helper.sh`, and reported launch success leads to terminate:nil.
Errors are handled separately. The worker Boolean still does not prove saves.

2,207 MCP calls / 2,206 successful / one expected invalid-facet input, 2,023
original-byte instruction checks, 53 raw reads and six exact CLI/MCP pairs
qualify this checkpoint. Sixty-seven source tests and build/fast/docs/package
pass; 25 previous snapshots are authenticated. Eight owned runs have verified
empty lineages. A separate initial Arc CLI pass has unavailable lineage under
the sandbox and remains intact beside the qualified repeat. Both frozen
runtimes retain 1,881 files; old 32 source hashes authenticate at parent274e,
while 44 merged current source hashes authenticate against the new tree.
Production native-metadata code changed; the Ghidra bridge/Swift recovery did not.

Next offline questions: bind the final UI control/action installation and
recover the matching restart script from the fixed package; follow the generic
automatic restoreFromBackup consumer. Actual Client/backend choice, typed call
carrier, captured-instance stability and durable I/O remain open at Client
unknown revision 3. Do not launch Arc/helpers/scripts or contact services.

## Latest selected-file sidebar restore checkpoint (2026-11-24)

Read `field-tests/arc-restore-consumer-2026-11-24.md`, its finding index,
qualification/CLI/history receipts and snapshot manifest. Production code and
the frozen blob runtime remain unchanged (1,881 files / 32 source hashes).

RestoreSidebarDataFlow worker `0x100305ef0` reads the selected RestorableFile.url
through StorableDataStore<StorableSidebar>. With a present value, it reads the
default StorableWindows, attempts to save a copy with an empty windows array,
clears the restored sidebar's optional sidebarSyncState (ZoneSyncData), then
requests a sidebar save. Both saves pass W1=1. Windows errors are caught and
the sidebar stage continues; sidebar save errors are also released. The final
Boolean follows the original backup-read Optional tag, not save success.
No target I/O or UI trigger was observed. Normal Swift ABI/layout, valid
captured wrappers and relevant copy-window premises remain explicit.

Public Windows metadata `0x1043e69b0` binds descriptor `0x103dc373c` and offsets
0/8/24/32/48, size 49/stride 56. The +24 windows field receives the empty-array
import; other selected bytes are carried forward. Sidebar metadata vector
entry+0x18 binds ordinal2 sidebarSyncState; its optional ZoneSyncData type and
metadata accessor are independently checked. Generic/throwing closure types
remain unsupported; analyst composition is not normalized typed recovery.

308 MCP calls include four missing-procedure errors; 304 succeed. There are
246 instruction-byte checks, 16 original-byte reads, two exact CLI/MCP pairs,
24 authenticated earlier snapshots and four empty verifier lineages. The first
session failed after 44 successful calls when the analyst passed an unsupported
path before invocation. `plan-complete.json` is the corrected completed plan.
The copied `mcp-complete.mjs` also fixes null Ajv input-error diagnostics, with
an expected-failure, zero-call schema control. All failed captures survive.

The generic `restoreFromBackup` helper remains a separate unresolved consumer
question: the selected-file worker calls read/save fields instead. Selected
Boost store default/global copy accessors are now decoded but establish no
actual restore invocation. Empty partial-Program xrefs and 106 supplemental
opcode shapes do not prove nonuse or a complete caller inventory.

**Next:** the restore UI/caller and post-save in-memory behavior; a provenance-
bound consumer of the generic automatic backup helper; or the remaining typed
Client origin/selection/carrier work. Client unknown remains revision 3/open.
Actual I/O/durability and wider browser features remain open. Do not repeat the
closed restore ordering, getter wrappers, Windows layout or save-error study.

## Previous bucket removal and backend-policy checkpoint (2026-11-24)

Read `field-tests/arc-removal-persistence-2026-11-24.md`, its finding index,
qualification/CLI/history receipts and snapshot manifest. Production code and
the qualified blob runtime are unchanged: 1,881 runtime files and 32 current
source hashes verify. No new product defect was found.

Helper `0x100710288` repairs the selected probe cluster using circular ideal-
bucket comparisons, copies 16-byte keys/32-byte values, clears the final hole,
decrements count and wraps word+0x24. Ten supplied-hash branch pairs and four
isolated Arc/C removal pairs agree. An occupied-next control stops explicitly
before `previousHole` at `0x1007102e8`; runtime hashing/full cluster removal are
not emulated. Synthetic inputs are not live Swift objects or cache contents.

The default BoostsStorage constructor's `0x100b3728c` predicate is now named:
`ARC_UI_TESTS == "1"` OR cached XCTest predicate OR `ARC_E2E_TESTS == "1"`.
True selects Memory witness `0x104307db8`, otherwise Firebase `0x104307a30`.
Public initializer/selector/equality observations establish this cached policy;
no ambient environment, account, actual backend or request was observed.

Getter thunks join the existing codec via the Objective-C block/capture
wrappers. Async continuation `0x101180200` tests X20 and its two final exits
return cleared/saved X20 respectively. Codec, activation and local-enable/save
flag semantics were already recovered in older reports; do not redo or count
them as new recovery. Their generic "unqueried callback" frontier was stale.

420 MCP attempts include four expected missing-procedure errors; 416 succeed.
All 29 emulations, four exact CLI/MCP pairs, 213 decoded instruction-byte
checks, 23 earlier snapshots and four empty owned lineages verify. A final
batch omitted `decode_unlisted`, correctly returning 106 limited observations;
`plan-policy-complete.json` explicitly recovered all 106 in a separate session.
All raw responses and the caller mistake survive. All sessions are closed.

**Next:** relevant earlier constructor-to-getter instance/keypath/copy inputs,
concrete override/cache/default Client choice and the invocation-scoped typed
carrier. The Client-choice unknown stays revision 3/open in the previous cache
bundle; adjacent storage policy does not resolve it. Higher restore callers/
writeback, actual I/O/durability and wider browser/apply/UI features remain open.
No runtime authority was added. Historical next-step notes below are superseded
where these newer captures explicitly close their question.

## Previous cache/context and local ownership checkpoint (2026-11-24)

Read `field-tests/arc-cache-selection-2026-11-24.md`, its finding index,
qualification/CLI/history receipts and snapshot manifest. The final blob
runtime is unchanged: 1,881 runtime files and 32 current source hashes verify.
No new product defect was found and no source/package gate was rerun.

The cache key comparison retains both raw identity and low context byte. The
TaskLocal callback bridge at `0x1006fe650` and test wrapper `0x1006fd194` are
now traced. Seven Arc/C probe pairs match across collisions/wraparound;
a deliberately full malformed table stops at the instruction limit. The
supplied hash/table are synthetic, not recovered cache state. Normal cache
entry/exit request lock/unlock; the lock class is not asserted. Nil assignment
reaches a same-key/context probe, then unqueried bucket helper `0x100710288`.

Client VWT destroy/copy pointers bind `0x100d97a34` / `0x100d97b04`. The copy
prefix writes all 368 bytes before the first external retain. Two standalone
CLI replays stop there, with exact destination bytes. Raw inputs are not valid
live Client objects and ARC is not emulated. The real worker retains the
loaded context, destroys the temporary Client through its 23-release VWT,
calls saved X23 with context X21, then releases it. Standard ABI/ARC therefore
supports the selected local post-getter pair/lifetime window. Earlier instance
relations and actual getter output remain separate; no global purity is proved.

237 MCP attempts include one rejected caller seed and four missing-procedure
queries; 232 calls succeed. The final bundle has 1,431 records, including unknown
revisions 1–3, latest still open. Four full CLI/MCP pairs, three hashed reused
records, 172 instruction-byte checks, 22 historical snapshots and four empty
lineages verify. Original seed/verification mistakes remain preserved. The corrected request
is `plan-complete.json` with `seeds-cache-corrected.tsv`; all owned sessions
are closed. This does not implement the typed invocation carrier.

**Historical next:** trace remaining constructor-to-getter instance/keypath/copy inputs
and concrete override/cache/factory selection. The then-open bucket-removal
helper and selected callback wrapper/return joins are covered above. Keep the
Client-choice unknown open at revision 3. Actual I/O,
durability and broader browser coverage remain unfinished. No new runtime
authority was added. The older notes below refer to their historical revisions.

## Latest blob text / CLI repair checkpoint (2026-11-23)

Read `field-tests/blob-text-controls-2026-11-23.md` and its final delivery
runtime, qualification, CLI, history and snapshot receipts. Items 73 and 74
are done: declared CBOR/MessagePack text retains UTF-8 controls/BOM; malformed
UTF-8 and untyped bytes are unchanged. The CLI uses `--blob-format` for decoder
selection because global `--format` belongs to output formatting; MCP/domain
`format` is unchanged. The guide and a compiled CLI regression cover it.

64 retained MCP calls include 16 final-delivery calls, four full CLI/MCP pairs,
17 passing tests/four optional skips, 21 prior snapshots and build/fast/docs/
package gates. Original failures, intermediate immutable runtimes and cleanup
receipts remain available. The original Arc range still auto-decodes as CBOR;
its decoded NUL text is now retained, without claiming it is the C selector.

**Next:** resume actual Client override/copy producers and relevant instance/
cache stability for item 63's typed invocation join. The selected static suite
hash, Dia-specific gate, test-predicate fallback and generic insertion/replacement
paths are in the preceding producer checkpoint. Actual Client selection,
closure provenance, preference I/O/durability and full Arc remain unresolved.
Keep the Client unknown open at revision 2. No new runtime authority was added.

## Latest suite/context/store producer checkpoint (2026-11-23)

Read `field-tests/arc-client-producers-2026-11-23.md` and its qualification,
CLI, history and snapshot receipts. This evidence-only pass uses the unchanged
frozen table runtime and 25 source hashes; no Arc host process was launched.

The suite hash is UTF-8 djb2-style, seed 5381, multiplier 33, wrapping UInt64;
the standard UInt64 description is appended to `com.dia.instance.`. Seven
explicit Arc/C replay pairs match, including Unicode and native literal paths;
a missing mapping stops honestly. The application gate tests whether
NSBundle.mainBundle.bundleIdentifier has prefix `company.thebrowser.dia`,
falling back to environment `__CFBundleIdentifier` only if no bundle ID exists.
The original Arc plist says `company.thebrowser.Browser`: under ordinary bundle
binding this shared custom-directory/suite branch is disabled. No host bundle
or environment was queried. Current suite and persistence remain unobserved.

The cached test predicate checks membership of the three XCTest environment
keys, first argument URL's `xctest` filename/extension, then XCTestObservationCenter
-> sharedTestObservationCenter -> observers -> XCTestMisuseObserver ->
currentTestCase, retaining its nil/cast/trap paths. Generic store instructions
now show present-value same-key replacement and insertion under ordinary
Dictionary/COW/VWT semantics. Broad memory effects and active Client/copy
stability remain open. Setter thunk incoming references exist even when the
bounded Program's direct caller list is empty.

796 attempts include ten expected unlisted-procedure errors; three captures,
four exact CLI/MCP pairs, 696 byte checks, 20 historical snapshots and four
empty lineages verify. The main bundle has 1,114 records and both revisions of
the still-open Client unknown (latest revision 2). Its preceding policy and
hash bundles are imported. The exact-selector recovery is a separate bundle.

**Historical next action, completed in the newer repair checkpoint:** item 73: CBOR/MessagePack declared UTF-8 strings currently use
a printable-only heuristic, so valid NUL/control text disappears from the
strings view. Preserve the original failing auto-CBOR capture. Separate valid
UTF-8 from raw-byte printability at the producer, qualify with owned fixtures
and public CLI/MCP, then retest the original selector range. Afterwards resume
actual Client override/instance/invocation proof; do not claim full Arc done.

## Latest dependency/default policy checkpoint (2026-11-23)

Read `field-tests/arc-dependency-policy-2026-11-23.md`, `selection-policy.json`,
qualification/CLI receipts and snapshot manifest. Production/runtime source is
unchanged from `98bd69a11` and frozen `b3acb5f00` qualification. This pass uses
public native instructions/bytes, selected metadata and one explicit residual
unknown; no Arc host process, profile, UI, shipped JS or service was used.

The scope pattern `0x1036f3c00` binds DependencyValues -> NavigationIDPath.
Getter/setter thunks reach `0x10085b0d4` / `0x10085b18c`; key metadata
`0x10428b940` backpoints to NavigationIDPathKey `0x103d4d1e4`, with exact
TestDependencyKey witness `0x1045c82f0` and Value NavigationIDPath. This
selects a different nominal key from Client metadata/witness. Full generic
store effects are still unproved; do not turn key identity into broad purity.

The wrapper's ordinary merge uses current storage entries to replace captured
ones and installs captured cache plus merged storage for keypath projection.
This is a native/ABI analyst derivation, not a new automatic memory-flow field.
Context overrides live/preview/test map to 0/1/2; otherwise preview flag then
cached test predicate determine the default. The newer producer checkpoint traces the full selected static test-predicate
route; current process values remain unobserved. Live/preview retained Client getters copy the same global; the
test-default first closure `0x100003b60` is MOV W0,#0; RET, nil context. Thus
valid Client typing and X0=49 alone cannot select the shared helper.

Global preferences initializer `0x100d91000` attempts `initWithSuiteName:` for
a present optional suite, otherwise or on nil takes `standardUserDefaults`.
The gated user-data-dir suite route constructs prefix `com.dia.instance.`;
the newer producer checkpoint closes the suffix helper and gate, while
current suite remains unknown. This is distinct from the
already recovered Application Support/Arc JSON store default path.

Final export: 335 records and explicit open unknown
`unk_c0e6ba9f746d440571369f088d47997bb6ee28307db89ca5026e9d1fe44c5d04`.
337 public attempts include two missing-procedure errors, one failed partial
capture and two completed captures. Two exact CLI/MCP metadata pairs, 261
source instruction checks, 19 authenticated prior snapshots, unchanged 1,881
runtime files/25 source hashes and four empty lineages verify. No new product
bug or new source/package gate is claimed. Program metadata bytes may contain
loader-applied rebases/binds; the receipt distinguishes original words and
unused synthetic import targets. Failed captures remain intact.

**Next:** trace remaining Client override producers and relevant typed copy/
instance stability, preserving input-dependent choices. The selected scope's
key identity and ordinary context/default branches are now documented. The newer producer checkpoint traces the
selected inner generic store `0x1006fde3c`, cached-test predicate and suite suffix. Actual preference I/O/durability,
qualified typed invocation mapping and full Arc remain incomplete. All owned
sessions are closed. No new runtime authority was added.

## Latest conditional helper replay checkpoint (2026-11-23)

Read `field-tests/arc-dispatch-replay-2026-11-23.md` and its qualification,
CLI parity and snapshot manifests. Production code is unchanged from
`b3acb5f00`; this is a bounded emulator/static-byte follow-up, not Arc runtime
observation. The new isolated project-cache Python environment supplies exact
Unicorn 2.1.2/Capstone 5.0.6 via the plan's `REA_UNICORN_PYTHON`. No host app,
profile, UI, helper, shipped JavaScript or target service was used.

Owned helper controls return 10/20 for indices 0/1. Arc inputs 49/50 now each
reach the outer return after 22 instruction entries. Final X0/X1 words are
retained alongside public original literal-byte reads for
`hasDismissedBoostsInterstitial` (30 bytes) and `hasDismissedJSWarningBanner`
(27 bytes). The first two Arc replays stopped at shared tails beyond their
explicit code range; those captures remain intact. Explicitly adding 128 bytes
at `0x1005ab7c8` completes both. The helper output is a conditional replay;
actual BLR X23 callee identity and active Client selection stay unresolved.

Verification: 13 successful MCP calls, four exact CLI/MCP Evidence pairs,
1,881 unchanged frozen runtime files/25 source hashes, 18 prior snapshots and
four empty owned lineages. No new product defect or fresh product gate is
claimed. Existing full source/build/package qualification is in the preceding
selected-index checkpoint. Continue the typed invocation/default-selection
join; preference I/O/durability and broader Arc features also remain open.

## Latest selected-index dispatch checkpoint (2026-11-23)

Read `field-tests/arc-table-dispatch-2026-11-23.md` and its final qualification,
CLI parity, runtime and snapshot manifests. New target-free
`inspect_native_table_dispatch` is implemented and qualified on an owned
source-built assembly fixture and the fixed Arc slice. It decodes selected
mask16/LDRH/scaled-target observations without changing a program CFG.

Arc indices 49/50 map to `0x1005ab4e8`/`0x1005aa834`. The actual call at
`0x1012ab840` retains X0=49 but stays `indirect-unresolved`; no invocation
mapping is installed. Direct call `0x100d910f0` reaches the selected helper,
but this narrow primitive has no adjacent literal at that call. No enum domain
or helper-wide count is inferred. A direct call with a supported literal suffix
can return a conditional singleton for an explicitly requested mapped index;
known direct bypasses withhold it, and indirect entry stays a named premise.

Final verification: 25 affected tests, 14 public MCP calls with two expected
errors, seven exact CLI/MCP Evidence/error pairs, 17 authenticated prior
snapshots, 1,881 final frozen runtime files and 25 source hashes. Build, fast,
docs, architecture and package checks pass. Initial qualification caught and
fixed misleading file-cap guidance; baseline artifacts/runtimes remain intact.

**Next:** continue the typed invocation join from the constructed-child route
below: exact active keypath/TaskLocal Client selection, actual stored code/context
origin and relevant instance/copy stability. The first observation-only carrier
is now implemented; full item 63 and full Arc analysis remain incomplete.
Do not install the reflected 297-case enum as a global helper bound. No Arc
runtime authority was added. The new tool needs no Ghidra process/session.

## Latest constructed-child / projection checkpoint (2026-11-23)

Read `field-tests/arc-instance-flow-2026-11-23.md`, qualification/fact index,
flow/child-route verification and snapshot manifest. This pass uses the
unchanged item 72 runtime; no production repair is claimed.

The selected wrapper's 18-instruction call-free store window writes incoming
keypath to indirect result+16. Root+496 follows only under the named later
copy/alias premises. Owned Swift IR/native controls corroborate projection's
indirect X8 result, root X0 and keypath X1. No C return model was applied.

The constructed Root is consumed as _IfLetReducer.child. Descriptor
`0x103d4d5d0` names seven fields; vector word 6 gives child ordinal 1's
uint32 metadata entry at +0x34. Its value stays dynamic. Distinguish parent
Reduce conformance `0x1036f45d0` from composition _IfLetReducer conformance
`0x1036f3c28`; their shipped patterns are not observed runtime witness tables.

Composition pattern word 4 -> `0x10087847c` -> `0x1008770c4` -> child helper
`0x10087794c`. The child address uses that dynamic +0x34 entry. Child metadata
and witness come from composition metadata+0x18/+0x28. Helper `0x100871440`
copies/takes that child into _DependencyKeyWritingReducer (`0x103d4d4c8`,
fields base/update). Helper `0x1008718c8` captures metadata/witness/Self/State/
Action and passes operation callback `0x1008719b4` to `0x10070d148` at
`0x10087194c`. If entered with this context, the callback loads witness+0x20
and dispatches saved Self. For exact Root metadata/witness this is slot 4
`0x1012a9870`, which calls reducer `0x1012a571c`. Update entry `0x1008716a4`
has a noncontiguous shared tail at `0x1008715b0`; preserve both body ranges.

Scope entry is now traced too: `0x10070d148` -> `0x10070d1ec` invokes the
update callback, skips the operation on nonzero X21, and passes the saved
operation/context to the standard synchronous TaskLocal.withValue import.
Trampoline `0x10071069c` unpacks that pair; `0x10070d2f8` sets X20 to its
context and invokes the original code at `0x10070d31c`. Import authenticity and
normal zero-error/ABI/storage semantics remain premises. Its later return-value
processing was not analyzed as part of this input-origin question.

**Historical next step (observation primitive now implemented above):** qualify
the typed invocation carrier with the existing typed/raw/foreign-owner controls. Preserve unresolved active Client
code/context and relevant stable instance/copy windows. Do not
repeat the keypath-word, projection ABI, composition field or final witness
load studies. Child state/action predicates, normal metadata/VWT/runtime ABI
and callback-entry/copy premises stay explicit. This is a conditional static
route, not a live event or proof of active TaskLocal/default Client selection.
Actual Client code/context, every later captured Root instance and full Arc
remain unresolved. Never install a helper-wide 297-case CFG override.

Verification: 117 successful new public calls, two exact CLI/MCP Evidence pairs,
sixteen authenticated older snapshots, unchanged 1,872-file runtime/six source
hashes and empty owned lineages. No fresh build/source suite/package/enum matrix
is claimed. One original full-image capture correctly failed for disk capacity
(two attempts: one open success / one disk error); it and its cleanup are
retained. Seven exact-byte catalog copies from this run were hardlinked without
losing content. The user freed space; 11 GiB was checked, and full-image retry
succeeded. No excerpt fallback exists. An automatic approval review usage-limit
failure was resolved by retrying the same reviewed action after continuation.

All sessions are closed. Source/compiled fixture code was never executed.
Workers remain unavailable. This follows local `370825a90`; no push was done.

## Previous generic member-template checkpoint (2026-11-23)

Read `field-tests/arc-member-templates-2026-11-23.md`, its fact index,
qualification/CLI/substitution receipts and snapshot manifest. Item 72 is done.
Optional `generic_member_type` retains complete depth-zero parameter references
and flat external symbolic applications under an exact checked top-level
ordinary unconstrained owner signature. Function, concrete application and
member template are mutually exclusive; historical omissions remain valid.
External descriptor semantics stay `unresolved-external`: a symbol name is
not validated external arity, constraints, authenticity or runtime binding.

Arc Dependency's keyPath field now retains import `_$ss7KeyPathCMn`, root
DependencyValues `0x103d46e58` and parameter 0 at `0x103d46d88`. Owner
`0x103d46d5c` and signature `0x103d46d78` match the selected Root application
exactly. `declaration-substitution.json` joins the two public Evidence records
and substitutes exact UserDefaultsClient `0x103d648c4` in a separate analyst
derivation. Under the standard Swift import-binding premise that describes
KeyPath<DependencyValues, UserDefaultsClient>. Automatic substitution, external
signature validation and generic physical layout remain unimplemented/unresolved.

**Continue item 63** at the actual constructor/captured-wrapper relation and
relevant keypath/Client field stability, followed by a first-class
observation-only invocation-domain/mapping carrier. Do not repeat the newly
closed declaration-template identity or conditional default X0 forwarding.
The imported type declaration does not prove the actual captured value or
active default target. Never install a helper-global 297-case override.

Frozen runtime: `rea-local/.cache/arc-runtime-member-templates-2026-11-23`,
1,872 files and six source/document hashes. Verification: 88 source tests,
41 final public MCP calls plus 18 baseline, four exact CLI/MCP pairs,
build/fast/docs/installed-package checks, fifteen historical snapshots and
empty qualified lineages. Six owned template fields, parameters 0/1/2,
constrained/nested/foreign boundaries, three malformed derivatives, a foreign
import identity control and budget degradation qualify the new interpretation.
The native bridge, enum recovery, runtime-call registry, Ghidra profile and
physical metadata adapter are unchanged. Metadata uses the Apple byte reader
in Ghidra-selected sessions; no new full decompiler/enum matrix is claimed.
Initial sandbox cleanup uncertainty, compile errors and control-preparation
failures are retained separately from final successful qualification. No Arc
or fixture code was executed. Workers remain unavailable. This follows local
`0ce5b24f5`; no push was performed. Full Arc remains incomplete.

## Previous concrete generic application checkpoint (2026-11-23)

Read `field-tests/arc-generic-applications-2026-11-23.md`, its fact index,
qualification/CLI/forwarding receipts and snapshot manifest. Item 71 is done.
The selected field reader now has optional `bound_generic_type` for complete
flat concrete applications of top-level version-zero generic structs with
ordinary key parameters and no encoded requirements/packs. It checks the
original module/header/parameter identities and exact argument count. Shared
bounded atom/operator parsing preserves symbolic NULs and padding. Function
and application records are mutually exclusive. An enum generic argument
supplies no closure parameter domain. Interpretation stays declaration-only:
no member substitution, instantiated layout, live buffer or native ABI claim.

Arc Root has seven of eight applications decoded. Field 6 `_userDefaultsClient`
now binds wrapper `0x103d46d5c`, module Dependencies `0x103d46d50`, signature
`0x103d46d78` (one parameter / zero requirements / one key argument / flag
0x80), and exact Client argument `0x103d648c4`. MainQueue remains unsupported.
Root's 640-byte nongeneric layout/offsets and four supported Client closure
declarations are unchanged; the independent generic-layout refusal remains.

**Continue item 63** at generic member-template interpretation/substitution.
The keyPath member's symbolic reference `0x103b91e3d` binds imported class
`_$ss7KeyPathCMn` in libswiftCore; its raw mangling contains the generic value
parameter. This flat local-struct lane does not decode that foreign class
signature or substitute the selected Client into its template. Relevant
wrapper/keypath/Client stability and actual captured-instance/default relation
are still open, followed by a first-class observation-only invocation mapping.
Do not restart exact Root/wrapper/Client identities, constructor typed use,
protocol entry, keypath instantiation/default paths or the new application proof.

The local default X0 corridor is now separately authenticated in
`forwarding-verification.json`: adapter 0x100d92ebc changes X1 and branches to
0x100d910dc; the reader prefix preserves X0 through BL 0x100d910f0 to helper
0x1005aa5e4. Eight exact native encodings corroborate three reused qualified
public observations. If this exact default code path is selected, the observed
49 reaches the helper as 49. This is a conditional analyst derivation, not a
new automatic invocation/target proof or helper-global 297-case override.
Normal stable instruction/context/stack and no async-register interference
premises remain explicit; actual default selection is unobserved.

Frozen runtime: `rea-local/.cache/arc-runtime-generic-applications-2026-11-23`,
1,872 files. Verification: 78 source tests, 31 final public MCP calls plus
13 baseline, four exact CLI/MCP pairs and build/fast/docs/package checks.
Five owned positive and four unsupported-boundary cases, two parameters,
same-name arguments, enum non-domain behavior and budget degradation qualify.
Three deliberately malformed derivatives reject missing/extra arguments and
oversized signature bounds. Fourteen historical snapshots authenticate. All
owned lineages are verified empty. Native bridge/recovery/runtime-call/profile
and physical metadata reader code are unchanged; no new full enum or allocator
matrix is claimed. New field checks use the native Apple byte reader within
Ghidra-selected sessions, not new Ghidra algorithm verification. No Arc or
fixture code was executed. Workers remain unavailable. This follows local
`20235139d`; no new push was requested. Full Arc remains incomplete.

## Previous generic declaration / typed Root-use checkpoint (2026-11-23)

Read `field-tests/arc-generic-declarations-2026-11-23.md`, its fact index,
qualification, CLI parity and snapshot manifests. Item 70 is done. The native
field reader inventories generic struct/enum declarations separately from
its nongeneric function-atom interpretation. Optional `is_generic` retains the
original descriptor flag. Generic substitutions, requirements and instantiated
layout remain unresolved. Keep the physical metadata reader's new explicit
original-descriptor generic guard; it no longer relies on narrower owner
admission. A forged owner-matching metadata record is a negative control.

Arc Dependency `0x103d46d5c` now retains `initialValues`, `keyPath`, `file`,
`fileID`, `line`. Root field 6 still preserves raw Dependency<Client> mangling;
there is no new automatic specialization or generic instance layout support.
Owned generic structs/enums and same-name foreign owners remain distinct.
A concrete closure in a generic owner can decode independently, while generic
parameter types and native argument ABI remain unresolved.

New item 63 native trace: caller `0x10150478c` calls candidate initializer
`0x1012a5544` at `0x10150486c` with X8=SP+0x1680, then sends that source in X1
and exact Root metadata `0x104316db8` at caller stack+0x20 to `0x100876de8`
(call `0x10150490c`). The consumer saves source in X26, metadata in X28;
`0x100876ee8` uses VWT+0x20 with X1=source/X2=metadata. This is
**initializeWithTake**, not copy: VWT `0x104316d50`, slot `0x104316d70` ->
`0x1012b4074`, which sets W2=0x280 and tail-calls memcpy. Under normal VWT,
valid/live/disjoint storage and stable metadata, it is an operation-specific
typed constructor-output use. Intervening unknown calls/aliases still prevent
claiming unchanged constructor bytes or the exact later captured instance.

Public conformance `0x103788ae8` binds BoostsEditor:Reducer table `0x1046270d8`.
Slot 4 -> `0x1012a9870` copies 640 bytes from incoming X20 to SP, sets X20=SP
and calls `0x1012a571c` at `0x1012a98b4`. Slot 5 -> `0x1012a98d0` ends in
BRK at `0x1012a9984`; do not invent a reducing method from slot order. These
supply separate typed-use/protocol-entry anchors, not a complete instance flow.

**Continue item 63** at supported concrete generic specialization/substitution,
relevant unchanged keypath/Client windows, captured-instance/default relation,
argument forwarding and an observation-only invocation-domain/mapping carrier.
Do not restart generic declaration inventory, Root layout, keypath-return,
pattern selection, default witness targets or these typed-use anchors.
No helper-global 297-case override. Full Arc and browser/durability remain open.

Frozen runtime: `rea-local/.cache/arc-runtime-generic-declarations-2026-11-23`,
1,872 files. Verification: 67 source tests, 55 final-runtime public calls plus
18 baseline calls, four exact CLI/MCP pairs and build/fast/docs/package checks.
Thirteen historical snapshots authenticate. All owned lineages are verified
empty. Native bridge, enum recovery, Swift-error model, runtime-call registry
and Ghidra profile code are unchanged; no fresh full enum matrix is claimed.
The guide's stale v9 profile label is corrected to existing v10. Metadata field
checks use the native Apple reader; constructor/witness checks use real Ghidra
with its explicit one-second partial policy and caller-asserted seeds.
No target/fixture code was executed. Workers remain unavailable. This checkpoint
follows local `4da794cf7`; no new push was requested.

## Previous keypath / dependency-selection checkpoint (2026-11-23)

Read `field-tests/arc-keypath-origin-2026-11-23.md`, its `fact-index.json`,
`qualification-verification.json`, `cli-verification.json` and snapshot.
Item 69 is complete. The shared exact-import runtime registry preserves the
C pointer return of `swift_getKeyPath` (two pointer arguments, X0 result), with
unknown memory effects and the same identity/override protections as item 68.
The profile component is `swift-runtime-c-signatures-v2`; the public contract
is `swift-keypath-c-abi-v1`. Do not apply that C signature to Swift metadata
response imports such as `swift_getAssociatedTypeWitness`.

All eight keypath returns in candidate initializer `0x1012a5544` are retained.
It emits eight 80-byte Dependency wrappers and 640 output bytes; the seventh
uses pattern `0x103788708`, stored by Dependency.init at wrapper+16. This is
compatible with BoostsEditor field 6 at 480, but source paths and layout alone
do not prove constructor declaration ownership or actual captured Root origin.

Selected pattern root/leaf symbolic atoms bind `DependencyValues` descriptor
`0x103d46e58` and Client `0x103d648c4`. The external property descriptor
`0x10373ccb8` has a zero header, selecting local getter thunk `0x1012b283c` ->
`0x1003b5454`. It passes Client metadata `0x1042c8ac0` and TestDependencyKey
witness `0x1045ee8b0` to lookup `0x1006fb0c0`. Public conformances bind that
witness and the DependencyKey witness `0x1042c8348` exactly. The lookup checks
storage/casts/context, then its cache path is `0x1006fbea4` -> callback
`0x1006fe650` -> selector `0x1006fc894`. Cache-miss context 0 resolves the
DependencyKey slot 2 getter (`0x100d929a0` for this static conformance). Context
1 uses TestDependencyKey slot 2 (`0x100d8c154`, same global Client copy);
other valid context uses slot 3 (`0x100d8c1dc`, different closure construction).
Method names are absent; do not invent them or claim actual active selection.

**Continue item 63** at generic wrapper/type representation and candidate
constructor ownership/use, then relevant keypath/Client stability through
aliases, unchanged argument forwarding and an observation-only invocation-domain
carrier. A conditional default-target path is now traced; active injected
values are not observed. Do not restart completed allocator, Root physical
layout, keypath-return, pattern or witness-target work. No helper-wide 297-case
CFG/type override. Broader browser and durability work remains open.

Frozen runtime: `rea-local/.cache/arc-runtime-keypath-abi-2026-11-23`, 1,872
files. Verification: 86 source tests, 94 successful final-runtime public MCP
calls, four exact CLI/MCP pairs, six real boundary probes, stock Swift-error
coexistence and build/fast/docs/package checks. Twelve historical snapshots
authenticate. All qualified lineages are empty. Arc retains 23 allocator
returns, 28 reducer mappings/10,072 bytes and the 14-instruction/56-byte helper
with zero tables. Original recorder expiration and sandbox launch failures
remain distinct from qualified success; read the report's harness notes.
No target or fixture library was executed. Workers remain unavailable.
This checkpoint follows local `a3b2505f8`; no new push was requested.

## Previous allocator / captured-origin checkpoint (2026-11-23)

Read `field-tests/arc-invocation-origin-2026-11-23.md`, its
`qualification-verification.json`, `cli-verification.json` and `fact-index.json`.
Item 68 is complete: exact supported libswiftCore `swift_allocObject` imports
now receive their declared C ABI, preserving X0 allocation results rather than
the metadata input. The helper copies the installed Apple C compiler prototype
into the private Swift Program; it supplies no memory-effect/noescape summary.
Public `native_api.runtime_call_signatures` retains assumptions and identities.
Wrong libraries, local namesakes, user/imported signatures, call-site overrides
and analyst-created external labels are protected. Do not apply the contract
from a display name or interpret the result as library authenticity/purity.

The actual constructor now retains all 23 allocation returns. Its assembly and
body are unchanged. Final verification: 86 source tests, 28 final-runtime public
MCP calls, five whole-Evidence CLI pairs, six production-boundary probes,
Swift error-model coexistence and build/fast/docs/package checks. Research and
baseline transports total 159 public calls (158 successes/one correct file-size
refusal). The first authority counterexample and harness failures remain
explicit. Archived Java sources under a script root caused stale probe classes;
the uniquely named final probe sources are authoritative. Private diagnostics
are not normalized public Evidence. All owned lineages are empty.

New item 63 facts: the reducer allocates a 0x2a0 context and copies 0x280 bytes
of its environment into context+0x10. Async descriptor `0x1037887f8` selects
`0x1012b3670`, which passes that environment to `0x1012ab2d0`; the entry stores
it at async frame+0x348, later used by the selected worker. Adjacent descriptor
`0x1037887f0` selects the entry itself, not this capture thunk.
Exact Root metadata `0x104316db8` -> `BoostsEditor` owner `0x103d7b1ac` has
size 640 and offsets `0,80,...,560`: field 6 `_userDefaultsClient` is at 480.
Its raw generic typeref at `0x103bd6880` matches the worker's type-instantiation
reference. Wrapper `0x1012b2920` passes source X24 and this exact metadata to
VWT copy target `0x1012b3904`; this is a conditional typed source anchor, not
proof of all intervening aliases or active dependency values.

**Continue item 63** at generic Dependency/keypath construction and
selected/default Client code/context origin, then field stability/forwarding
and observation-only invocation mapping. The captured Root and physical field
offset are now concrete; do not restart those steps. No helper-wide 297-case
type/CFG override. Reducer remains 28 mappings/10,072 bytes; Setting helper
14 instructions/56 bytes/zero tables. Full Arc remains incomplete.

Final runtime: `rea-local/.cache/arc-runtime-allocation-abi-final-2026-11-23`,
1,872 files. Eleven historical snapshots are authenticated. The enum recovery
class is unchanged; no new run of its 110-case matrix is claimed. No target,
helper or fixture library was executed. Workers remain unavailable due to quota.
This checkpoint and the previous four commits are local and unpushed.

## Previous selected call / origin checkpoint (2026-11-22)

Read `field-tests/arc-closure-origin-2026-11-22.md`, its `fact-index.json`,
`qualification-verification.json` and `cli-parity-verification.json`.
Do not restart completed field-type or physical-layout work. The new optional
instruction `call_preparation` is a conditional observed fallthrough suffix,
not full reaching state or an ABI/type/target resolver. Native MOVZ/MOVN and
logical MOV-equivalent encodings, including Ghidra's ORR spelling, determine
values; operand Scalars cannot distinguish a vector lane index from a constant.
Two failed experimental captures and source versions are retained; final
qualification passes all 20 semantic native controls.

Actual call `0x1012ab840` in `0x1012ab5c8` loads code/context from X22+0x10,
retains the context, destroys that same Client source through wrapper
`0x1000078a4`, sets W0=0x31 and X20=context, then BLR X23. The wrapper binds
metadata `0x1042c8ac0` / VWT+8 destroy. Its 13 instructions cover 52 bytes.
The source-type anchor requires normal VWT, valid live/disjoint storage and
selected-field stability across that window. Retain is not assumed pure.
The surrounding function uses an async frame; the selected closure's own
normal synchronous ABI remains a separately stated premise.

Enum accessor `0x1005ad394` returns metadata `0x10426d770`, bound exactly to
descriptor `0x103d41568`; VWT `0x10426d6f0` size/stride 2, flags 0x00200001,
alignment 2. Under the normal valid one-argument typed-closure premises,
X0=49 cannot be an aligned indirect enum pointer. This conditional selected
ABI discrimination does not bind the actual code/context to the default
constructor. Metadata `argument_abi` stays globally unresolved. Owned constant
49/50 controls still distinguish ordinary/frozen direct i16 from resilient
indirect storage. Exact import identities do not imply pure calls or immutable
dependency selection; the v10 hidden-argument safety rule is unchanged.

Final runtime: `rea-local/.cache/arc-runtime-call-preparation-final-2026-11-22`,
1,871 files. 67 final public MCP calls, five whole-Evidence CLI/MCP comparisons,
85 source tests and fast/build/docs/package checks pass. One earlier parity
attempt retained differing one-second measured outcomes; final fixture parity
uses the same 60-second policy. Arc remains explicitly partial at one second,
with 2,508 caller-asserted seeds. All completed lineages are empty. Reducer
mapping equality remains 28 / 10,072 bytes, Setting helper 14 / 56 / zero tables.
Ten historical snapshots are authenticated. No new run of the old 110-case
enum matrix is claimed. Independent workers remain unavailable due to quota.

**Next item 63 step:** close selected code/context origin and field stability,
then unchanged argument forwarding and an observation-only invocation mapping
carrier. Current positive facts are sufficient to narrow that task, not to
install a helper-wide 297-case bound. Full Arc remains open. This checkpoint
and the previous three commits are local and unpushed.

## Previous static metadata / ABI checkpoint (2026-11-22)

Read `field-tests/arc-closure-abi-2026-11-22.md`, its `analysis-addendum.md`,
`qualification-verification.json`, `abi-control-layout.json` and `fact-index.json`.
The metadata tool's optional `swift_metadata_address` now binds one static
nongeneric struct instance to the selected indexed owner. It decodes the
uint32 field-offset vector, VWT layout and copy-slot identity with separate
coverage. Shared helper identity cannot replace the owner backpointer; unknown
copy targets preserve independent offsets. Complete function declarations now
explicitly leave `argument_abi` unresolved.

Arc: metadata `0x1042c8ac0` -> owner `0x103d648c4`; vector `0x1042c8ad0` contains
23 offsets `0,16,...,352`; VWT `0x1042c8a58` size/stride 368 -> copy target
`0x100d97b04`. Thus boolForSetting is at physical offset 0. Fresh Ghidra reads
bind wrapper `0x100cce81c` to that metadata and VWT+16 call. Getter source is
SP+0x170 at `0x100d929f8`. Under normal VWT/stable metadata/valid source premises,
this is a concrete conditional source-type anchor, not a full invocation proof.
The copy body stores the first pair before its later calls; post-call stability
and relevant code/context origin remain unknown.

Owned 297-case controls demonstrate ordinary/frozen direct i16 versus resilient
indirect pointer closure passing despite the same reflected type/case count
and current enum size 2. Do not implement a direct-register lowerer from that
metadata alone. Enum VWT flags differ (0x00200001 / 0x02200001); no general ABI
rule is inferred from that one compiler-specific trait. The merged nominal
owners share copy helper 0x2004 and still fail a mismatched backpointer check.

Final runtime: `rea-local/.cache/arc-runtime-closure-abi-final-2026-11-22`,
1,871 files. Verification: 136 tests, build/fast/docs/package; 41 public MCP
calls (39 successes/two intentional invalid requests), three exact CLI/MCP
comparisons, final exports and empty lineages. Metadata uses native-macos;
selected Ghidra calls use v10 plus 2,507 caller-asserted seeds. No bridge change
or repeat of the 110-case engine matrix. Earlier captures/source versions and
nine historical snapshots are preserved/authenticated. Only test grouping
changed after the final freeze for lint; all production source hashes match.

**Continue item 63** with selected ABI and closed code/context origin, then
unchanged forwarding and an observation-only invocation carrier. Physical field
offsets and the conditional VWT-source anchor are now available; do not restart
that metadata work or silently turn the source premise into a global type.
Full Arc and the broader runtime/durability limits remain open. No target was
executed. This checkpoint and the previous two local commits are not pushed.

## Latest selected field-type checkpoint (2026-11-22)

Read `field-tests/arc-field-types-2026-11-22.md`, its `qualification-verification.json`
and `fact-index.json`. Item 63 has a completed **field-type inspection step**,
not a completed typed invocation proof. The existing metadata operation adds
opt-in `swift-fields` with required exact `swift_type_address`; `all` inventories
retain their previous scope. Exact complete supported symbolic field function
shapes and pure-enum declaration ordinals are observation-only, with false
`program_mutations`. Field ordinals are not physical offsets.

Arc's exact `boolForSetting` declaration is now producer-bound as
`@Sendable (ArcUserDefaultSettings) -> Bool`, enum descriptor `0x103d41568`,
zero payload / 297 empty cases. The full index scan examines 11,125 entries
with no unresolved identity for this selection. All 23 fields are retained;
four supported functions decode, nineteen types remain unsupported. The owned
merged typed/UInt16/foreign-owner controls keep nominal identities separate;
return-only enums supply no parameter domain. New compiler controls also pin
unsupported optional/async/throwing/zero-argument/generic shapes.

The public MCP run has 20 successful calls and two intentional invalid-input
errors; two CLI runs match exact Evidence. Exports, schema/Evidence/raw-byte
verification, two closes per session and empty lineages pass. This operation
uses the native-macos byte reader inside Ghidra-selected public sessions;
no Ghidra analysis or fixture/Arc execution was requested. The frozen runtime
has 1,870 files at `rea-local/.cache/arc-runtime-field-types-qualified-2026-11-22`.
All qualified production/test source hashes match. The earlier runtime/captures
and recorder/verifier failures remain separate and preserved. Regression tests
caught and fixed coverage ordering/field-budget propagation before the qualified
public retest. There are 124 affected source tests; fast/build/docs/package checks
pass, including installed CLI/MCP and empty package-verifier lineage. Eight prior
snapshots authenticate against their original committed source versions.

**Continue item 63** with native ABI argument lowering, exact typed root and
physical field offset, closed memory-window code/context origin, ordered
argument forwarding and an observation-only invocation mapping carrier. Never
install a helper-global bound/JumpTable override from this declaration alone.
The earlier v10/110-case safety qualification remains valid historical evidence;
this independent reader did not change Ghidra recovery code or repeat it.
All broader Arc/runtime/durability limits below remain. Changes in this
checkpoint and local `60c75d904` have not been pushed.

## Latest ABI frame-escape safety checkpoint (2026-11-22)

Read `field-tests/arc-frame-escape-2026-11-22.md` and its
`qualification-verification.json`, `retest-verification.json` and
`qualification-index.json`. The previous restore/preview checkpoint is pushed
as `305e5acb0fa1`. All owned sessions below are closed with verified empty
lineage. The new frozen runtime is
`rea-local/.cache/arc-runtime-frame-escape-final-2026-11-22` (1,869 files).

Continuing item 63 reproduced a prerequisite bug. At unknown calls, both
historical frame escape and post-call spill retention checked only X0-X7.
An owned linked fixture passes the tag-spill address through X8 to a writer
that stores 65,536; v9 nevertheless publishes a 30-case unchanged-tag bound.
One shared predicate now includes X0-X8, Swift self/context X20 and async
context X22. The source/profile changes are `abi-signed-word-cfg-v10`.
The X19 non-argument control still recovers all 30 cases. This is item 67;
it does not establish item 63's typed invocation context or closure origin.

Verification: build, 42 provider tests, fast/docs/package checks; the complete
**110-case native suite (16 positive / 94 negative)**, **440 MCP replies** and
**14 CLI/MCP comparisons**. The exact unchanged counterexample and fixed Arc
are retested with **15/15 replies**, final exports and two explicit closes per
session. The counterexample's v10 result has no REA+ Swift-bound table. Arc's
existing reducer mappings remain **28 cases / 10,072 body bytes**; the Setting
helper remains **14 instructions / 56 bytes / zero recovered Swift tables**.
The large reducer uses summary plus its exported complete parent, not an
oversized inline retry. Its derived view correctly has no source profile;
the verifier authenticates the exact parent's v10 profile instead.

Original failed/partial runs are preserved and classified explicitly. The
first v10 trial rejected all seven unsafe controls; its positive control
recovered correctly but a stale duplicated-proof verifier assertion failed.
That assertion now checks the shared proof plus each case's exact link. No
old capture/review was edited. A first offline retest-verifier assumption about
the derived view's profile was also corrected, with its failed log retained.

**Next remains item 63:** complete symbolic closure-field type parsing and
normal ABI lowering; exact typed root and selected code/context origin with
closed memory windows; an observation-only per-invocation domain/mapping
carrier. Do not populate a helper-global type or JumpTable override from one
typed caller. The earlier owned merged typed/UInt16/foreign-owner fixtures
remain decisive negatives. Worker usage limits prevented a new independent
typed-context review; continue sequentially unless workers become available.
Full Arc, higher restore caller/writeback, broader apply/UI/browser paths and
runtime dependencies/I/O/pixels remain open. No selected target was executed.

## Latest restore/preview checkpoint (2026-11-22)

Read `field-tests/arc-restore-preview-2026-11-22.md`, then the directory's
`analysis-addendum.md`, `capture-verification.json` and `fact-index.json`.
The preceding feature/storage checkpoint is pushed as `a7fd989921b1`.
Production source and the 1,869-file frozen runtime are unchanged. All owned
sessions are closed with verified empty lineage.

Restore ordering is now a stable descending sort of
`date ?? Date.distantPast`; equal keys retain directory enumeration order.
The classifier uses the original basename prefix and a separate backup flag;
date validity is not an exclusion. The selected leaf returns the first
eligible successfully decoded value, discards per-candidate read errors and
does not request a save. Its now-captured queue callback also adds no save.
A higher invoking application caller and later writeback remain unknown.
Exact suffix collection typing stays qualified: the complete mangling is
retained, but the selected imported-slot name queries returned null.

Preview's field type is `(WebContentFrameIdentifier) -> (any WebContent)?`.
Exact descriptor identity, pair flow and the official Swift ABI bind the
`+0x2e8` call as protocol-witness dispatch. Two observed local conformances
map word 93 to Chromium `0x10054bbf4` and Stub `0x100006b90`. The former calls
`captureViewport:` with an NSImage block and forwards its image argument to
the supplied Swift callback. The selected continuation payload is NSImage?.
The latter is a return stub. Modern/fallback callbacks converge through
distinct trampoline addresses. Discovery is partial and runtime selection,
callback delivery and image pixels are unobserved. Reflected
`webView: ArcWebContents` is not promoted into a proved receiver-field mapping.

Verification: 227/227 successful public replies, 115 original-byte-matching
instruction probes, advertised/named schemas, Evidence/export membership,
four preserved review artifacts and all frozen runtime/source hashes. The
199-call first session expired and correctly reports failed/partial; its
late continuation did not run. The fresh 28-call follow-up exports, closes
twice and verifies empty lineage. Item 66 behaves correctly; no new production
defect or native producer qualification is claimed. Old captures/reviews are
unchanged; the addendum resolves the earlier review's pending ABI premise.

Next: item 63's safe invocation-scoped typed-context producer; complete
apply/UI effects and broader browser routes; selected higher restore
caller/writeback. Active injected dependencies, actual I/O, durability and
pixels remain unobserved. Full Arc is not complete. The previous checkpoint's
restore-ordering and unnamed preview-slot gaps are superseded by this section.

## Latest feature/storage checkpoint (2026-11-22)

Read `field-tests/arc-features-storage-2026-11-22.md` and
`field-tests/arc-storage-features-2026-11-22/{capture-verification,fact-index}.json`.
The prior directory checkpoint is pushed as `8e48a0914d6d`. Production source
and the 1,869-file frozen runtime are unchanged; this is research plus a field
recorder correction, not a new native producer qualification. All owned
sessions are closed and lineages verified empty.

The post-model `featuresUsed` write is now closed as a selected static chain:
original model -> feature-label array -> dictionary -> separate awaited
`setData:merge:completion:` with merge 1. It uses the same document receiver;
its error forwards after primary model success. Labels in order: css, js,
font, textTransform, textZoom, zaps, colorScheme. Read the independent predicate
review for exact gates/field offsets. The color baseline makes nested payload
comparison unreachable for this question. These labels do not prove execution
or rendering, and the feature request is additional to the two model merges.

The selected StorableBoostsData contract expects version 0. `StorableVersion`
fallback improves error diagnosis; it does not migrate payloads. Local enable
read failure proceeds from an empty Set; its save passes backup flag 0 and
releases a save error, retaining the insertion result. Read backup attempts
can still leave the original error. Backup names insert a formatted date
before .json; format yyyy-MM-dd-HH-mm-ss-SSS. Public bytes bind POSIX locale,
setCalendar (not setTimeZone), copy/0600 attributes, synchronization, close and
best-effort temporary removal. The selected retention schedule is empty.
Do not claim runtime fsync, crash consistency, every generic backup policy or
a selected restore caller; ordering/writeback remain qualified.

Two sessions total 309/309 successful replies. The first expired after 73 and
is correctly classified partial despite its original recorder's 'completed'
summary; cleanup is verified. The second has 236 replies, final export and two
explicit closes. New harness expiration is verified as a real target-free
expected failure. This field-recording defect is item 66. The independent
predicate review was saved before worker quota limits; root completed storage
queries/interpretation and verification without a formal storage-agent report.

Next: item 63's safe typed-context producer; preview method slot +0x2e8; final
apply/UI effects, browser reducers, restore ordering/caller behavior and other
broader feature routes. Runtime dependency selection and actual local/remote
readback remain unobserved. Earlier 'featuresUsed full effects' and broad
no-sync/version-policy gaps below are superseded by this section/report.

## Latest default-directory checkpoint (2026-11-21)

Read `field-tests/arc-base-url-2026-11-21.md`, plus its capture verification
and fact index. Item 65's code/evidence is pushed as `c59033f73ad0`; this
follow-up changes research/docs only and reuses its qualified frozen runtime.
All sessions below are closed; no provider or owned DMG mount remains live.

The selected shipped ordinary default constructs **user-domain Application
Support / Arc / StorableBoostsData.json**. `URLForDirectory` uses directory 14,
domain 1, create true; exact installed SDK constants and public selector
bytes bind the API. NSBundle `CFBundleName` supplies `Arc`, verified by public
`inspect_plist` on exact original-DMG plist bytes. Its 5,697-byte hash matches
the old extraction manifest. Supplemental byte retrieval uses the existing
owned read-only reader, closes it and verifies empty helper lineage.

Precedence: when a classifier byte equals 1, a nonempty first matching
`--user-data-dir=...` suffix can override; otherwise the selected Client
`stringForSetting` tag 0x10 can provide `customApplicationDataBaseURLPath`.
Then the user-domain Application Support/bundle-name fallback applies. The
stored preference route is tied to the actual default adapter/reader and
`stringForKey:` selector, not its field name alone. `--log-file` sets a
separate optional log URL/flag. The classifier's semantic name is still
unknown; do not label it development/release merely from the current plist.

Three new sessions: 163 calls, 159 successful/four initial admission errors.
The later profile adds exactly 18 original function-start/code-reference
entries (2,481 total); both later sessions succeed throughout. All export,
close twice and verify empty lineage. Production code is unchanged; no new
native matrix/package run was needed for this analysis-only follow-up.

Next independently useful questions: trace the post-write `featuresUsed`
update; inspect local version/migration/backup/error/durability policy; prove
the remaining typed-context carrier for item 63; then continue the broader
browser feature routes. Actual injected runtime dependencies, current
arguments/preferences, filesystem readback and full Arc remain unproved.
The earlier default-directory gap below is superseded by this section.

## Latest detached-instruction checkpoint (2026-11-21)

Read `field-tests/arc-unlisted-instructions-2026-11-21.md` and
`field-tests/arc-typed-dispatch-2026-11-21/retest-verification.json` first.
The prior witness-data checkpoint is pushed as `d647436b459d`.
Item 65 adds explicit unlisted byte decoding to the instruction probe; it
creates no function/Listing/CFG/reference objects. The frozen runtime is
`rea-local/.cache/arc-runtime-unlisted-2026-11-21` (1,869 files). All sessions
from this checkpoint are closed with verified empty lineage.

Verification: 43 focused tests; fast/build/docs/package gates; ARM64/x86-64
native fixtures with 44 MCP calls (four expected input rejections), two exact
CLI/MCP cases; 137/137 current Arc replies. An earlier typed-root session
made 20 calls, 18 successful and two retained admission errors. The enum
recovery class is unchanged; the 102-case matrix was not repeated.

The selected location tag `0x32` produces `StorableBoostsData.json`. Its branch
`0x100d98aa0 -> 0x100d98ad0 -> 0x100d98f68 -> 0x100d98fd0` is now represented
by public instruction Evidence, without changing the old function body.
The last helper appends the filename to its supplied URL, obtains the parent
URL when the flag is zero, checks existence with NSFileManager and creates
missing directories with intermediates enabled. Failure builds a fatal-error
message at ApplicationPaths.swift line 383. This is selected static code,
not observed filesystem behavior. The factory's generic dependency is exactly
`Dependency<ApplicationPaths>`; reflected field zero is `baseURL`. Trace its
actual construction/default/injected value next before assigning a full path.
Do not call an equal-size UserDefaultsClient value the location dependency.

Item 63 remains open. The owned optimized controls merge typed enum, unchecked
UInt16 and same-name foreign enum callers into one helper. A typed caller does
not establish a global domain for that shared helper. Start with an
observation-only per-invocation proof carrier; do not install the existing
owner-wide JumpTable override based on one closure's type. The design review
and source/assembly oracles are retained in the new directory. The exact
UserDefaultsClient VWT wrapper binds a conditional source snapshot under the
normal Swift ABI/valid-source premise; it does not prove a constructor's
signature, origin across unknown writes or active default selection.

## Latest witness-data repair (2026-11-21)

The callback checkpoint below is pushed as `4f870986e`. Read
`field-tests/arc-witness-data-2026-11-21.md` and
`field-tests/arc-dispatch-provenance-2026-11-21/retest-verification.json` next.
Item 64 adds structured inherited/associated witness data to the native byte
reader and optional canonical row fields. It resolves the exact inherited
TestDependencyKey table and `Value = UserDefaultsClient` descriptor
`0x103d648c4`. Code targets and broader discovery's 401 unknown identities are
unchanged. Unsupported data encodings retain partial facts.

The typed-data repair passes 92 source tests, fast/build/docs/package checks,
ten real compiler variants, seven discovery comparisons, 40/40 public MCP
replies and two exact Arc CLI/MCP cases. Both new MCP sessions export/close
cleanly; the package verifier's lineage is also verified empty. No live session
remains. Native Ghidra Java/recovery is unchanged; do not rerun its 102-case
matrix solely for this byte-reader change.

The new frozen runtime is
`rea-local/.cache/arc-runtime-witness-data-2026-11-21` (1,868 files, source
hashes in the new manifest). The prior retention runtime and all original
captures remain intact. Seed profile `storage-io-seeds-2463.tsv` is unchanged.
Item 63 still needs typed field/constructor/adapter provenance and owned
producer controls; getter names/signatures are not inferred from requirement
kind or slot order. The unrelated location-dispatch input is still unresolved.
Do not treat the new associated-type identity as complete table recovery or
runtime injection proof. Continue the exact boundaries listed below.

## Latest callback/local-store checkpoint (2026-11-21)

Read `field-tests/arc-callbacks-2026-11-21.md` and its `fact-index.json`,
`capture-verification.json`, `source-verification.json` and independent
`js-activation-two-writes.md` first. They supersede older "getter decoding",
"alternate setter" and "editor save trigger" gaps below. Earlier reviews and
captures remain immutable; later notes resolve their uncertainties separately.

The editor constructs `createBoost`/`setBoostData`/preview effects. The selected
converter computes `storedActive && (localID || !nonblankJS)`; a local-read
error supplies an empty Set. New local insertion is not save success. It
causes two primary model-data merges: inactive temporary, then original model
only after the first succeeds. Both errors forward. A following `featuresUsed`
update still needs tracing. Do not describe the temporary's inactive flag as
final persisted state.

The typed `StorableDataStore<StorableBoostsData>` factory `0x10118c418` reaches
`StorableDataStoreImpl`, synchronous queue wrappers and JSON/file I/O. The
writer uses a sibling `.tmp-<UUID>` URL and replacement API. Exact location,
version/migration, backup/error policy, fsync and durability remain unresolved.
Its location helper `0x100d989e4` masks to 8 bits and uses an unguarded halfword
dispatch with selected tag `0x32`; this is distinct from the 297-case Setting
converter. Neither input type nor full dispatch is proved. Existing item 63
remains open. Generic unknown throwing closures remain outside item 47's
proved named synchronous-callee profile; do not alter their x21 semantics by
assumption.

Five sessions: 354 calls, 352 successful replies, two retained procedure
admission errors for one interior branch target. One plan accidentally reused
a label; the driver stopped before invocation. Its 71 completed records and
failed status remain retained; six records follow its last bundle. The
verifier authenticates them from original public replies without claiming a
complete bundle. The other four sessions export final bundles and close twice.
**All five owned lineages are verified empty; no live session remains.**
The prior manifest is unchanged: its 826 capture/support files still match;
three living documents now have new revisions and their historic bytes are
authenticated from published `a8b426fedc`. All 1,868 frozen-runtime files match.
No production source changed, so no new native producer qualification is
claimed. Current complete source-bound profile is
`storage-io-seeds-2463.tsv` with receipt/reproducer in the new directory.

Continue with: (1) exact store location/input-type provenance and item 63's
owned positive/negative controls, (2) remaining `featuresUsed` and detailed
local-store policy/error continuations, (3) preview object-method `+0x2e8`,
then final browser reducers and the existing broader feature checklist. Use
actual catalog schemas and unique labels checked against the whole journal
before writing a continuation. Reuse frozen runtime
`rea-local/.cache/arc-runtime-retained-summary-2026-11-20` and a new output
folder; preserve all old journals. Remain offline and publish mature evidence.

## Pre-upstream preservation checkpoint (2026-11-20)

The user authorized saving the Arc baseline, then a focused integration of
upstream Ghidra persistence/retained results. Source remains pinned to
`70d5dd7d1e17b380420c7eb75c37abe1e189134a` at this checkpoint. The retained
text captures, reproducible sources, field reports and dossier are committed
together before provider changes. Their pre-integration digest inventory is
`field-tests/arc-baseline-2026-11-20/manifest.json`; the supplied DMG, cached
native slices, compiled fixtures, frozen runtimes and provider projects remain
local. No Arc code or shipped script has been executed.

Use the Git tag `arc-baseline-before-upstream-2026-11-20` to return to the saved
source/research state. The historic session outcomes and next semantic work
below still apply. Later integration notes must state which upstream features
actually passed local qualification. Broader upstream parity is a separate
backlog in item 62; it must not block the bounded Arc-focused update.

The following November 16 Git/publication account is historical; its source
commit is already pushed. This checkpoint saves the previously untracked
supporting material locally before integration.

## Focused upstream continuation (2026-11-20)

Baseline commit `d62dd2f4f826f20cc54bfa22bade6d4cf102799e` and tag
`arc-baseline-before-upstream-2026-11-20` are pushed. The first selective
upstream slice adds opt-in native function summary delivery and portable CLI
bundles, preserving the native bridge and v9 producer exactly. See
`field-tests/arc-upstream-retained-2026-11-20.md` and its machine verification.
All 44 focused tests, fast/docs/package checks, 37 real MCP calls and one fresh
CLI case pass; both real-provider lineages are verified empty.

The first new summary's parent equals the saved historical full Arc Evidence
record, including the 28 mappings and 10,072-byte body. Summary mode is a
delivery choice, absent from the parent's parameters. Use it for selected
native pages. CLI summary requires a new `--evidence-output` bundle path.
Automatic Ghidra Program checkpoints remain open because upstream's stock
profile rejects our seeds/extensions and requires separate ownership/profile
integration. Do not silently remove the seed overlay to enable it.

The selected State name, parent and all 21 stored names are now read through
public tools. `field-tests/arc-upstream-retained-2026-11-20/state-field-bindings.json`
maps declaration indices and trace keys to names with Evidence IDs. Runtime
instance offsets and durable writes are still unproved. Current frozen runtime:
`rea-local/.cache/arc-runtime-retained-summary-2026-11-20`; its manifest records
1,868 files. Actual verification Node is 24.22.3, Ghidra 12.1.4, existing JDK 27.

## Persistence continuation (2026-11-21)

The next public sessions are retained in
`field-tests/arc-persistence-2026-11-20/`; the current report is
`field-tests/arc-persistence-2026-11-21.md`. Use `metadata-bindings.json`,
`selected-preference-path.json` and `capture-verification.json` first. They
supersede the older claim below that the preference client/key names and
NSUserDefaults route are unproved. Actual runtime injection and disk readback
remain unobserved.

`Dependency<UserDefaultsClient>` uses field 0 `boolForSetting` at instance
offset 0 and field 10 `setBool` at `0xa0`, independently verified in static
metadata. Exact Setting descriptor `0x103d41568` has 0 payload/297 empty cases.
Tags `0x31`/`0x32` are `hasDismissedBoostsInterstitial` /
`hasDismissedJSWarningBanner`; two selected table branches independently
return those exact key strings. The selected default conformance candidate
reaches NSUserDefaults suite-or-standard initialization and `boolForKey:` /
`setBool:forKey:` through captured closures. Publisher callback invocation and
flush are not observed. The new retained helper scripts recheck these facts.

The shared mutation async dependency is `BoostsClient`; its observed static
field 13 offset `0xd0` is `applyToWebContent`. Conditional companion dependency
is `AnalyticsClient`. Neither should remain labeled a proved durable save.
Default field 5/6 route through `BoostsStorage`; exact conformance identities
are `BoostsStorageMemoryImpl` and `BoostsStorageFirebaseImpl`, selected by an
unnamed byte predicate. Captured helper classes include `BoostsImageCacheImpl`
and `BoostsWebContentHelperImpl`. Application entries use the main actor.

New item 63 records a real unsupported automatic-recovery profile: anonymous
converter `0x1005aa5e4` has an unguarded UInt16 relative table. It still reports
14 instructions/56 owned bytes/0 recovered tables. The mask does not prove
the 297-case bound. Two source-owned compiler fixtures reproduce its encoding,
with/without RawRepresentable, and show why pattern similarity cannot identify
input type. The producer remains unchanged pending a typed witness/closure
provenance proof and controls. Do not mark 63 fixed from the two concrete
selected-branch derivations. See `halfword-fixture/DESIGN.md`.

The initial shorter application body missed resume `0x1011880fc`; both this and
`0x101188c58` are exact LC starts and now have a narrow source-checked overlay.
The latest seed is
`worker-preparation/firebase-request-seeds-2296.tsv`, SHA256
`acf93127aa3814707b34a12f58360eb60236d8b11fcb28c314c202db102837bf`.
The final public session is `mcp-firebase-2026-11-21/`. Check its actual
summary and new review before repeating admission. Earlier missing-function
replies belong to partial Programs, not absence from Arc.

Harness v2 rejects reused labels and existing output directories. Two v1 label
collisions were recovered from the full immutable bundle without changing the
journal. One followup continuation expired but transport cleanup verified an
empty lineage. No Arc code was launched; no production/native recovery source
changed. Fixture binaries/caches and original target/evidence exclusions remain
local. Publish text captures, sources and updated notes together after final
verification; do not stage the DMG, dylibs, projects or caches.

The seven sessions retain 373 public calls: 330 successful replies and 43
procedure-admission errors from earlier partial Programs. Canonical Evidence
and final empty owned lineages verify. The Firebase ordinary branch constructs
`boosts`/identifier, calls `setData:merge:completion:` (merge 1), and propagates
the callback error or normal completion. Both read-request constructors call
`getDocumentWithCompletion:`. Next inspect getter callbacks `0x10118374c`,
`0x101183754`, `0x101183480` and alternate setter resume `0x101182d1c`; they are
not in the latest 2296 overlay. Verify and add only justified entries before
replay. Exact `BoostsClientError` names now bind Memory raw tags 1/3 to
`doesNotExist`/`invalidData`; do not apply them to the separate Firebase error
wrapper. The editor-to-save linkage, encoding/decoding, alternate setter,
readback and broader browser features remain open.

## Git and approval state (historical November 16)

- Local `main` HEAD is **`70d5dd7d1e17b380420c7eb75c37abe1e189134a`**,
  `feat: recover dynamic Swift payload dispatch`.
- Its push to `Sigurius23/REA-Plus-WIP` **succeeded**:
  `325702b06..70d5dd7d1 main -> main`.
- A subsequent direct SSH `ls-remote` was **not executed**: automatic approval
  review hit its usage limit. The rejection explicitly said this was a review
  failure, **not a determination that the action was unsafe**. It reported a
  reset at 4:25 AM. Do not bypass that approval check with another execution
  route. Push acknowledgment exists; independent final remote readback does not.
- Only two tracked files remain modified: `OPEN_TASKS.md` and
  `field-tests/arc-analysis-dossier-2026-11-08.md`. Many **new field-test notes,
  captures and this handoff are untracked and not yet committed/pushed**.
- Some registry wording still says publication pending. The source fixes are
  already published in `70d5dd7d1`; the new supporting notes/captures are not.
  Reconcile this distinction before the documentation checkpoint.
- Prior pushed checkpoints: `325702b06` retained v8 proof/retest;
  `5628ef81c` introduced bounded Darwin probe effects;
  `076c706c6` repaired cleanup ownership across retries/startup rollback.

Git mutations/network verification use the normal approval mechanism. The
usual push command is:

```sh
GIT_SSH_COMMAND='ssh -o ConnectTimeout=20 -o BatchMode=yes' git push origin main
```

Never stage the supplied DMG, `.cache`, binaries, provider projects, modules,
or the two intentionally local large Rize JSONs. Source-built `.swift`, `.s`,
oracles, raw public replies and canonical text Evidence are appropriate proof
materials. Inspect staged blob sizes before pushing; GitHub's 100 MB file cap
and earlier LFS quota exhaustion matter here.

## Verified implementation — do not repeat the full matrix

Items **55, 60 and 61** are implemented and verified within their stated scope.

1. **v9 typed dynamic snapshot recovery.** A metadata-bound current-SP
   allocation, selected outer payload, all 156 SIMD byte origins, disjoint/live
   regions, pure getter, and closed getter-to-dispatch window recover the child
   switch. Explicit recursive-value/ABI/linkage/nonwrapping/stability premises
   remain. Earlier copy correctness, ownership and actual runtime binding are
   not proved.
2. **Original import admission.** Scan the bounded original chained-import
   table instead of spending 100,000 queries on unrelated relocations. Preserve
   raw names, unique original ordinal, zero import addends, loaded header,
   external identity and exact selected-slot checks. Reject normalized-name
   collisions and mixed unsupported binding carriers.
3. **Shared proof rendering.** Keep the complete roughly 11 KiB proof once at
   the table's data source; mapping evidence retains tag/name, word address and
   target and refers to that shared proof. This fixes unnecessary MCP response
   overflow without raising the budget or removing assumptions.

The recovery matrix passed **102 distinct real Ghidra cases: 15 positives,
87 rejections, 13 CLI/MCP comparisons**. Final owned descendants were verified
empty at `2026-11-15T13:26:31.461Z`.

Recovery-matrix Java SHA-256:

```text
9717688d73a8913fad46891c41a79b1babba5587202baeca7e8108a650c4df34
```

Current/published Java SHA-256 after the evidence-text-only follow-up:

```text
558e14b134d1236bb9101296efd0844db382d7b5428f459ef8330fe3be19ba48
```

The runtime diff proves the follow-up changes only mapping proof rendering;
all recovery code is unchanged. The 102-case matrix was not repeated for that
text change. A real unchanged-Arc comparison verifies identical mappings,
body, complete shared proof and limitations, with a successful inline reply.

Other checks passed: Java compilation; 42 profile source tests; formatting;
fast typecheck/lint; built-documentation checks; package smoke verification
with **205 tools / six prompts** and verified empty lineage. An initial
sandboxed package test failed on npm network/cache access; its authorized host
rerun passed. Both logs remain. Full `check:pr` is optional here and was not
rerun. Do not spend another hour repeating already-green native checks unless
a new semantic code change justifies it.

Proof root (`R` below):

```text
field-tests/arc-dynamic-snapshot-2026-11-15/
```

Read its companion report `field-tests/arc-dynamic-snapshot-2026-11-15.md`.
Important receipts:

- `R/evidence-audit.json`, `retention-index.json`, `text-manifest.json`:
  **212 unique Evidence records, 226 raw representations, five bundles;
  1,002 manifest entries / 243,417,192 bytes authenticated**.
- `R/retained/`: text-only final matrix plus separately labeled historical
  first positive/D-alias rejection; no binaries or projects.
- `R/final-source-freeze.json`, `final-source/`: exact 102-case producer and
  verifier snapshots. Verifier SHA starts `1930838735f94c3f`.
- `R/large-rebase-comparison.json`: unchanged 862,864-byte owned binary;
  v8 zero tables / 296 bytes → v9 24 exact mappings / 776 bytes. Both sessions
  explicitly close and verify empty lineage.
- `R/arc-v9-inline-retest/comparison.json` and `producer.diff`: current
  representation-only repair, same Arc facts, **9,298,190-byte serialized
  reply**, below the unchanged 10,485,760-byte budget; six successful calls,
  two explicit closes and empty owned lineage.
- `R/{package-final-host,docs-final,check-fast-final,source-tests}.log`.

Do not alter captured files or run a formatter across captures. New analysis,
corrections and manifests should be additive. Preserve failed attempts.

## Exact input and runtime

Original supplied package remains local/untracked:

```text
Arc-1.172.1-90370.dmg
SHA256 d1d966face8fd0a0a6f7321bc50dbac633a3df1cea0c5afc8d43e2e43e12b778
```

All current native findings concern this derived main ARM64 slice:

```text
rea-local/.cache/arc-fixed-inputs-2026-11-13/Arc-arm64
80,498,448 bytes
SHA256 6056139d78d9be98d2da8e64b2e7aab7c2946a130df392fa19af39a77963d578
```

Do not transfer addresses from the older installed Arc 1.171.0 investigation.
The fixed 1.172.1 dossier records universal/Core identities as needed.

Pinned command environment (the login shell otherwise selects an older Node):

```sh
PATH=/Users/sigur/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:/Applications/ChatGPT.app/Contents/Resources/codex-cli/codex-path:/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin
JAVA_HOME=/opt/homebrew/Cellar/openjdk/27/libexec/openjdk.jdk/Contents/Home
GHIDRA_INSTALL_DIR=/opt/homebrew/Cellar/ghidra/12.1.4/libexec
```

Node is 24.22.1; Ghidra 12.1.4; JDK 27. Install/upgrade nothing unrelated.
The package lives at `rea-local/`. Use relevant project scripts and installed
dependencies. Disk was about 9.4 GiB free at the last check; no user files were
deleted to obtain that space.

Frozen runtimes with existing locked `node_modules` symlink:

- `rea-local/.cache/arc-runtime-v9-9717688d`: old proof-rendering producer.
- `rea-local/.cache/arc-runtime-v9-compact-evidence`: current published producer.
- Each is authenticated by its corresponding `R/arc-v9-*/runtime-manifest.json`
  (1,865 files). Older v8 snapshots are also retained.

Do not change bridge Java or rebuild a runtime while a session using those
mutable files is active. Use immutable copies for concurrent investigations.

## Session settlement — no live session to inherit

The large working session `R/arc-v9-export-retry/` completed phases 0–7, then
its one-hour continuation wait expired. Latest summary:

- **99 calls / 90 successes / nine retained errors**.
- Nine errors are one expected large-response transport limit and eight
  explicit missing-function admission probes, not nine native feature failures.
- Final export is `evidence/phase-7-bundle.json`.
- No explicit `close_binary` occurred in this recorder. Client/transport
  shutdown verified empty owned descendants at
  **`2026-11-16T00:11:39.712Z`**.
- Do not try to reuse old tool session IDs (30794, 5994, 58276, etc.). Their
  processes ended. Reopen with a new output directory/plan when useful.

An earlier v8 selector close returned truthful `cleanup_incomplete` due to an
unreadable exiting process token (`sysctl_errno_22`). Later client shutdown
verified empty descendants; a later local check found its runtime directory
removed. Do not relabel the first close as successful or infer ownership loss.

## Actual Arc result and remaining limits

The repaired reducer `0x1012a571c` now has a contiguous **10,072-byte body**
(`0x1012a571c..0x1012a7e73`), **2,518 instructions**, and all **28 distinct
targets** at the switch `0x1012a5bc8`. All mappings agree with the independent
112-byte signed table at `0x1012a7e74` / anchor `0x1012a5bb8`.

Canonical full old-rendering record:

```text
R/arc-v9-export-retry/evidence/arc-reducer-v9.retained.evidence.json
ev_583079470e74897be835bc992f7970146808dc6ced3ae7dc423c29725672acc6
```

Current complete inline record:

```text
R/arc-v9-inline-retest/evidence/arc-reducer-inline.evidence.json
ev_7820ea6368f520cd61483866fba5814ed0c4a1661bb9cc22d4c6f15a6806a139
```

The first v9 recorder wrongly stopped on the response-budget error before
exporting. `arc-v9-export-retry` then exported retained canonical Evidence
immediately and continued smaller queries. This was an orchestration error;
the analysis itself completed. Preserve both attempts.

**Full assembly/body recovery is not complete high-level semantics.** Native
p-code is truncated at 3,000 operations, eight synchronous-throw sites remain
uncertain, and actual injected client/runtime instances are unobserved. A trace
page with no next cursor does not remove provider truncation/depth/unresolved
call limitations.

## Semantic work already available

The most useful current directory is `R/arc-v9-export-retry/`:

- `case-map.md/json`, `map_reducer_cases.py`, `case-map-audit.json`,
  `case-instructions/`: all 28 names/targets, decisions, visible writes,
  direct/indirect calls and effect boundaries. Its case CFG union covers
  2,029 caller instructions; prefix/other outer-action paths are separate.
- `common-mutation-followup.md/json`: the 702-instruction apply-like helper.
- `feature-findings-phase5.md/json`, `feature-findings-phase6.md/json`,
  `feature-phase-*-audit.json`: scoped findings and canonical provenance.
- All phase 7 records exist, but their new State/dependency facts are not yet
  fully integrated into the human findings.

Selector work lives under `field-tests/arc-selector-v8-2026-11-15/` and its
earlier `field-tests/arc-feature-followup-2026-11-14/` directory. It establishes:

- A flipped AppKit tracking view, setup/update/removal, exact tracking options,
  view-local point conversion and additional normalized point coordinates.
- Point filtering rounds to two coordinate units; do not call those physical
  pixels. Hover queries use reciprocal scale; returned rectangles scale forward.
- Native hover/selection State, SwiftUI radial-gradient spotlight and padded
  rounded candidate rectangles. No live viewport/page/world mapping is claimed.
- Candidate JS generator filters global matches ≤100; the native result
  consumer separately filters ≤500. Sampling target 15 is not a hard result cap.
- First candidate selection, commit through a captured callback, then reset of
  locked rectangle/candidate array/selected candidate. Root caller binding and
  durable effects still need completion.
- `selector-source-semantics.md/json`, index and inert source copy: exact
  11,068-byte source hash matches fixed-build producer Evidence. Shipped JS was
  never executed. Native single-zero-rectangle retry is a readiness heuristic,
  not a dedicated JS error sentinel. Invalid CSS in rect lookup can throw.

The dossier preserves historical E01–E88, adds separate S01–S30 and V01–V10
anchors. Do not rewrite old indices to describe new observations.

## Exact next work, in priority order

### 1. Continue State type and dependency bindings

The reducer's metadata accessor `0x1012b05e8` is fully captured (20 bytes/five
instructions); it passes cache `0x104627168` and descriptor `0x103d7b238` to
shared helper `0x100026010`. The returned metadata is used for the state field
vector. Phase 7 already captured its 40-byte descriptor and 16-byte cache.

Straight signed-relative decoding of canonical
`ev_74b6d6c45c4a63111a9c5725ac62c5fbe15b2c9de7e5217f2915f8b9273168fa`
gives:

| Field                           | Value                                                    |
| ------------------------------- | -------------------------------------------------------- |
| flags                           | `0x10051` (supported non-generic struct/singleton shape) |
| parent descriptor               | `0x103d7b1ac`                                            |
| name bytes                      | `0x103788b96`                                            |
| declared accessor               | `0x1012b05e8` (agrees)                                   |
| field descriptor                | `0x103eb510c`                                            |
| field count                     | **21**                                                   |
| field-offset-vector word offset | **2**                                                    |
| singleton cache                 | `0x104627168` (agrees; captured zero/uninitialized)      |
| incomplete metadata             | `0x104627198`                                            |
| completion callback             | `0x1012b7014`                                            |

The November 20 pass now observes name `State`, parent `BoostsEditor`, the
21-record field descriptor and every stored name. For this matched shape,
field index for metadata key `k` is `(k - 8*2)/4`, subject to alignment/range
checks; the key suffix is hexadecimal. F24 is index 5 `interstitialType`;
F60 is index 20 `hasDismissedJSWarningBanner`. F50/F54/F58 identify `boostData`,
`changeStack` and `boostDataBeforeInteractiveUpdates`. See the exact binding
JSON above. Next resolve mangled field types, dependency implementations and
actual write/readback primitives. Metadata-vector indices do not prove runtime
instance offsets or durable storage.

Preferences lead: initialize reads raw key `0x32`; dismissJSWarningBanner
writes the corresponding flag and invokes writer `(1,0x32)`; completeInterstitial
uses writer `(1,0x31)`. This is not yet proof of UserDefaults or disk I/O.
Public metadata-helper instructions derive typeref reads at
`0x103bd6880`/12 bytes and `0x103bd688e`/14 bytes; both are now captured in
phase 5. Generic dependency getter `0x1006fa470` and publisher wrapper
`0x100596e80` are missing-function admission observations, not analyzed bodies.

### 2. Continue mutation/effect-to-storage tracing

`0x1012abe5c` applies update-like values to state fields, constructs deferred
work and combines effects. Do not call these full persisted Boost objects
without the type binding.

- Async descriptor `0x103788e38` → code `0x1012bab24` → worker `0x1012ac974`.
- Worker filters changes, invokes an async dependency via typeref
  `0x103788d18`, and continues at `0x1012acc18` (phase 7 captured).
- Conditional callback `0x1012baef4` → `0x1012acc70`: optional identifier must
  be nonnil; it obtains another dependency via typeref `0x1037887e8`, builds a
  discriminator-bearing value with `0x1012bb304`, then invokes the closure.
- `0x1012a9b80`, `0x1012a93b0`, `0x1012acd58` were also captured. Consult
  actual records/case report rather than re-querying them blindly.

Resolve client types/default implementations and actual write/readback
primitives. Effect construction alone does not establish execution or durable
storage. Injection and lifetime uncertainty must remain explicit.

### 3. Reopen once with prepared broader seeds and query the missing workers

Current preparation files, all immutable/additive:

- `broader-state-restore-seeds-2044.tsv`: old 2038 plus six observed missing
  workers: tab `0x10014fa64`, sidebar `0x10043a2fc`, Restore class targets
  `0x100305344`, `0x100305b70`, `0x100305ef0`, witness `0x100306724`.
- `broader-direct-callee-seeds-2062.tsv`: adds 18 immediate B/BL targets from
  six checked-source/LC-bounded bodies. No recursive or indirect guessing.
- `prepare-broader-direct-callees.py` and receipts reproduce this source
  preparation. It is a caller-asserted seed overlay; public follow-ups must
  still corroborate roles.
- `broader-state-restore-reopen.steps.json`: twelve prepared instruction/pseudo
  requests, validated against the actual v9 catalog.

**2062 includes `0x1006fa470` but not `0x100596e80`.** The previous worker hit
quota before creating the requested 2063 overlay. Add the latter only after
checking its exact LC start/bounds; preserve the old seed files. Include its
instruction/pseudo pair and the getter pair in the next batch.

Use the **compact-evidence frozen runtime** and a new output directory/plan.
Reuse the existing method-driver pattern, actual named tool schemas and
AJV2020/canonical Evidence checks. Plans for older runs contain absolute paths;
update outputs/continuation paths before executing. Set bounded one-second Arc
autoanalysis, 330-second startup allowance and 390-second call timeout as in
the existing plans. Explicitly export before closing and perform a second
idempotent close if appropriate; retain any first-close failure honestly.

The broader fixed-build findings so far are only entry-point/static handoffs:
`BrowserWindow.nextSpace:` constructs raw tag `0x18`; navigation reload uses
`0x30`; both reach generic send `0x1008492c0`. Imported receiver-offset words
are 16, agreeing with declared viewStore fields; no live object inspected.
Tab/sidebar workers remain untraced.

Restore class descriptor `0x103d3916c`, from metadata `0x1045a1d80`, is publicly
corroborated; conformance is `RestoreSidebarDataFlow:RestoreDataFlow`.
Seven class implementation words are zero: **do not invent seven async code
targets or call this a capability defect**. Three static witness entries point
to shared stub `0x103640168`; its bytes/identity probe are already in phase 5.
Read the actual result before interpreting it.

### 4. Complete reporting and publish supporting material

The prior native fixes are pushed in `70d5dd7d1`; supporting material is now
saved/pushed in `d62dd2f4f` and its recovery tag. Keep the current retention
implementation and its field-test report together when publishing. Preserve
failures, source hashes, profile limits and current schema/coverage distinctions.
Do not stage still mutable session journals or reformat captures.

Sidebar/tabs/spaces/navigation, durable storage, account/sync, history/downloads,
general networking and security are not all answered end to end. Keep the
feature checklist honest. A package inventory, successful decompilation or
passing regression is not completion of an app feature.

## Copyable continuation instruction

> Read `ARC_HANDOFF.md`, repository instructions and the REA+ skill. Continue
> the offline Arc investigation from the latest witness-data repair, callback/local-store checkpoint
> and source-bound 2,463-entry profile. The two-write JS activation route is now
> traced; exact local-store path/policies, preview method and wider browser
> features remain open. Item 63 needs proved input-type provenance and owned
> controls before production recovery changes. All sessions are closed and the
> new witness-data runtime is frozen; Ghidra recovery remains unchanged. Preserve original evidence, fix confirmed
> tool bugs, update OPEN_TASKS/dossier and push mature work to the existing WIP
> repo. Never launch Arc, shipped scripts or application service requests.
