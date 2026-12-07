# ELF separate-debug declarations and candidate checks — 2026-12-07

`inspect_elf_debug_link` and CLI `inspect-elf-debug-link` add static ELF32/64
separate-debug inspection for both byte orders and ordinary/extended numbering.
Named debuglink/altlink/debugdata sections retain original indices, declared and
physical ranges, stored hashes and exact filename bytes. Qualified GNU note IDs
preserve aliases, empty declarations and conflicts. The optional second file is
read only from explicit `candidate_path`; derived GNU lookup strings are never
opened. There is no target execution, filesystem search or network lookup.

The [guide](../rea-local/docs/elf-debug-links.md) documents independent64MiB
source/candidate defaults,128 per-file note occurrences and a shared16MiB expanded
budget. No fixed4096-byte filename or256-byte ID cap is claimed as a format limit.
The source parser shares actual expanded accounting with note interpretation;
caller admission precedes names, hex, rows and derived strings. Candidate note
budget failures can retain complete CRC/SHA with an unknown build ID. Whole
candidate acquisition/representation failures return typed errors and qualified
image-only partial Evidence. Source/candidate reads are sequential stable captures,
not an atomic two-file snapshot.

The frozen independent70-fixture/64-case receipt SHA256 is
`8702a4750bd02c893eaa8f1ed038de61665f113bb2874528a0791d873814368f`.
Four original Clang23.1.6 objects plus llvm-objcopy produce actual separated debug
pairs across ELF32/64 LE/BE. Other carriers are authored byte controls. Nothing
was linked or executed. Independent struct/hashlib/zlib facts establish section
ranges, raw names, CRCs and GNU-note sources before product comparisons. A
64MiB+1 sparse candidate proves default refusal and raised-caller-budget success;
a recipe represents it instead of committing the binary. Long names and IDs,
empty/short/conflicting IDs, malformed/compressed notes, unavailable names,
NOBITS/duplicate sections and explicit candidate mismatches are covered.

Final runtime attempt02 passes77 real SDK MCP calls:58 corpus reports, six budget
refusals, three advertised-schema refusals, four source/path refusals, one same-file
candidate control, three old-reader regressions and get/export. Independent
comparisons verify60 named section rows,108 canonical GNU ID-note source occurrences,
whole source/candidate hashes, CRCs and exact conventional path derivations.
All63 retained records match whole get/export bundles, including the entropy
regression's full parent. Converted schemas, text/structured content, authenticated
Evidence and clean process lineage pass. Attempt01 captures remain separate.

The shipping CLI run passes68 calls:58 whole MCP Evidence pairs, six whole typed
budget-error pairs, portable parent export and three whole prior-reader pairs.
The initial matrix already passed all64 source cases and portability; its later
entropy-summary regression omitted the required portable-output path. Corrected
supplemental captures and the complete final shipping run are retained. The first
package run collided with an active documentation artifact lock; the final gate
runs after that lock and passes213 tools/six prompts. The automatic approval
review also timed out before launching the first main command; the permitted
single retry with a narrower command succeeded. No safety rejection remains.

Nineteen focused tests pass: six new candidate/producer boundaries, eight real
ELF-note reads and five shared completion checks. Four new tests cross actual
file descriptors for missing candidates, native EIO, null cancellation and sticky
close ownership. Two additional producer-double cases deliberately return bad
schema/foreign identity after a real source read: the draft misclassified both as
caller errors and could admit foreign source partial Evidence. The new producing
output fence validates schema and captured identities before that admission.
Those two tests fail before and pass after; they are not claims of a naturally
occurring parser failure on a real application.

The independent policy review's14 source-extracted upstream facet probes use the
actual four-file BinaryReader dependency closure, not a complete upstream release.
They demonstrate permissive trailing-CRC acceptance. The
[GDB format](https://sourceware.org/gdb/current/onlinedocs/gdb.html/Separate-Debug-Files.html)
and pinned binutils checks support the local end-of-section qualification.
Padding values need not be zero. Altlink IDs immediately follow the name's NUL.
Empty canonical IDs remain unknown rather than absence; source provenance survives.
One comparable check is explicitly `partial_match`; neither available is
`cannot_verify`. These are declaration-consistency checks, not authenticity,
semantic equivalence or usable DWARF. Debugdata checks only XZ magic.

The saved Arc static regression preserves all2518 reducer instructions /10072
bytes and exact whole Evidence
`ev_4d4eff0f1c07bb83a4506957bba7c9de748d5e8a7ccf7d12c476e9cf940eed00`.
It ran on attempt01. Attempt02 changes the producer output/identity fence and
normalizes two note source files with the package formatter; bridge/loader bytes
are unchanged, the full public matrix is repeated, and shipping runtime bytes
match the frozen manifest. Types/lint, whole-package formatting, unused-code,
docs, architecture and test discovery pass. Initial failed/unqualified attempts
are retained. No target, Arc UI, accounts or services were launched or contacted.

Item82 records the declaration/producer findings. Dependency/unwind inspection,
remaining upstream integration and broader Arc persistence/features stay open.
