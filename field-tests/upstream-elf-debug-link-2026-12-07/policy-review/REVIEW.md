# ELF debug-link policy review — 2026-12-07

The frozen upstream reference is commit
`f7849cad3fe3bffb207b4dc30f34394978c20297`. `upstream-pins.json` records the
reviewed files' SHA-256 values. No product file was edited by this review.

## Confirmed source behavior to avoid copying

The upstream `.gnu_debuglink` facet accepts extra bytes beyond the four CRC
bytes as clean `present` metadata. `source-probe.json` reproduces this in both
byte orders: appending `cafebabe` to an otherwise valid declaration leaves
status `present` and comparable CRC `89abcdef`. The direct section-facet probe
executes unchanged source-extracted declarations, with the actual upstream
`BinaryReader` and its four-file transpiled dependency closure. It does not
exercise a complete ELF/provider/CLI/MCP release.

The [GDB format description](https://sourceware.org/gdb/current/onlinedocs/gdb.html/Separate-Debug-Files.html)
places the four-byte CRC after the terminated name and section-relative padding.
[Pinned binutils `dwarf.c`](https://gnu.googlesource.com/binutils-gdb/+/fc9fb2983d1953f2b2984f8d3c498966cd592312/binutils/dwarf.c)
checks the end and rejects “extraneous bytes at the end of the section.” The
local qualified facet policy should retain the raw declaration/range and report
malformed trailing data, without treating its CRC as an admitted comparison.
This is a demonstrated difference against that documented/decoder policy;
not every external reader is claimed to reject it.

The same probe also preserves positive controls: nonzero alignment padding is
accepted, CRC is read in the ELF's byte order, and `.gnu_debugaltlink` starts its
build-ID immediately after the name's NUL. No zero-padding requirement should be
invented. The [PR15597 explanation](https://sourceware.org/pipermail/binutils/2013-August/082203.html)
clarifies the alternate layout; its build-ID is not a debuglink CRC.

Upstream GNU-owner selection uses display text truncated at the first NUL,
including when composing separate-debug build IDs. The previously qualified
[ELF-note review](../../upstream-elf-notes-2026-12-07/policy-review/REVIEW.md)
already demonstrates that defect; this is not a newly discovered local
regression. Reuse the local canonical owner-byte qualification instead.

An exact GNU owner/type with an empty build-ID descriptor is also skipped by the
upstream `observeBuildId` loop before it reports `absent`. Preserve such a
recognized but unqualified declaration instead of converting it into absence.
This is a composition edge to qualify with the independent oracle; it does not
establish a universal minimum build-ID length. GNU consumers have differing
minimum checks, so no blanket8/20-byte requirement is inferred here.

## Policies that are bounded choices, not newly claimed bugs

Upstream omits the same-directory debug file lookup string, but explicitly says
so in its limitations. The manual's conventional order includes build-ID,
same-directory, `.debug` and global-directory paths. Locally returning all those
conventional strings improves coverage; none establishes that a file exists.
Never search these paths, query debuginfod or open target-derived filenames.
Explicit `candidate_path` remains the only second input read.

Upstream reports `matches` if one identity check matches while the other is
unavailable, and adds a limitation. The source probe confirms that decision.
This is qualified partial comparison, not a proven full match. The local
contract can make it explicit with `partial_match`: both available and matching
checks qualify `matches`; any mismatch qualifies `does_not_match`; neither
comparable qualifies `cannot_verify`. A CRC/build-ID comparison does not establish
valid decoded DWARF, original function prototypes or structural compatibility.
A candidate's named `.debug_info`/`.symtab` declarations need similarly precise
wording; section-name presence is not successful debug-data recovery.

A six-byte xz magic-only buffer is `present` in the upstream debugdata facet.
That is header detection, not a validated compressed stream. The
[MiniDebugInfo guide](https://sourceware.org/gdb/current/onlinedocs/gdb.html/MiniDebugInfo.html)
explains the embedded compressed object. Retain the source range/hash and
magic fact; do not imply successful decompression or recovered symbols.

Source and candidate policies should distinguish complete section-name coverage
from unavailable/encoded/malformed names. Build-ID conflicts should retain all
observed sources without selecting one. Unknown note interpretation cannot
establish absence. Duplicate, compressed and NOBITS debug sections need explicit
facet states with source declarations retained.

The upstream schema's fixed4096-byte names,256-byte IDs and operation ceilings
are not established GNU format limits. The local caller source/candidate/entry/
decoded budgets should admit work before allocation and name the relevant knob
truthfully. Use arithmetic alignment, not signed32-bit bitwise truncation, when
larger source ranges are caller-admitted. A rejected candidate phase must retain
the qualified image Evidence, selected field and typed primary failure/cleanup
owner. Upstream softens some candidate integrity/limit/EIO/permission outcomes
into `cannot_verify`; the local typed-failure design is an explicit choice that
preserves those distinctions, rather than a claim the old result fabricated a
candidate identity.

`primary-source-review.json` records authoritative links and their claim limits.
The first source probe attempt used the installed TypeScript7 package, whose
compiler API is unavailable. The preserved failed log made no behavior claim;
the successful probe uses already-installed TypeScript5.9.3 (`typescript-termux`).
No target/candidate executable, service, account or UI was launched. No tool was
installed. The probe only constructs section bytes and invokes static functions.
