# Mach-O function-start integration — 2026-12-09

Added `inspect_macho_function_starts` / CLI `inspect-macho-function-starts` from
reviewed upstream `9d27f774837753b84c83e0dbbdf9e5bd595552b7`, adapted to REA+'s
stable-file, Evidence, CLI/MCP and cleanup ownership. Existing `inspect_macho`
reported load commands but did not decode these linker tables. This is a new
capability, not a claim that the broader upstream integration or Arc feature
investigation is finished. See [the guide](../rea-local/docs/macho-function-starts.md).

The reader preserves ULEB128 start/delta coordinates, ARM32 Thumb tags, mapped
section names, raw/named inline-data kinds and preceding-start candidates.
Original universal indices, CPU identifiers, source ranges and partial/unknown
coverage remain visible. Deltas use the first `__TEXT` base as LLVM does; a
missing or different Mach-header base is disputed. Data offsets use the mapped
header (or base0 for MH_OBJECT). Ownership is a greatest-valid-decoded-preceding
candidate, never proof of a containing function or runtime behavior.

## Ownership and admission

Upstream's reviewed source has a fixed4 GiB identity ceiling and uint32-derived
container/end fences. The local reader keeps serialized field widths separate
from FAT64 container arithmetic and admits exact JavaScript-safe positions.
A real sparse FAT64 file of4,294,968,576 bytes places its selected slice at
4,294,967,296; native MCP and CLI both succeed. No upstream provider was run on
this case: this records a source-reviewed policy difference and qualified local
extension, not a previously shipped local Mach-O-reader regression.

Whole source identity streams through one admitted regular descriptor; parser
windows are at most64 KiB. Hashing, cumulative parse reads, declared structures,
metadata records, decoded entries and serialized output have separate explicit
caller controls. There is no hidden4096-row page ceiling. Real limit5000 calls
succeed on a small table without allocating5000 rows. The reported next-step
requirement can be a lower bound while a complete total is unknown.

The producing boundary checks source identity, original selection, pages,
coverage, budgets and source ranges before retaining a complete inventory,
including after an unconfirmed close. Failed cleanup keeps the descriptor owner
and prevents another read. `StreamedFileReport` now owns this rule for both the
new Mach-O reader and kernel build-config inspection, replacing duplicated
kernel acquisition code. Six historical complete kernel Evidence controls are
unchanged. Source-only failure wording is centralized; this report does not
claim every historical error's Evidence ID is identical.

An unpublished guard initially used a generic operation name for an impossible
producer out-of-source read; it now reports the invoking operation. Two real-file
fault-injection cases pin the correction. A draft compile caught its missing
argument at the call site before execution. Shared read tests also cover native
permission attribution, read EIO, null-reason cancellation, producer corruption,
out-of-source ranges, failed-close retention and explicit cleanup. The internal
ELF-only helper name was replaced with `stableSourceReadContract`; all consumers
moved and no compatibility alias remains.

Qualification caught misleading recovery text in the local draft: reducing a
page does not reduce whole-table checks. Final errors distinguish output-budget
recovery from scan recovery. Counts-only requests still refuse exhausted entry
and read budgets, and unchanged limits remain non-retryable. These producing
fixes are recorded as item88 in [OPEN_TASKS](../OPEN_TASKS.md).

## Verification

Final immutable runtime:
`rea-local/.cache/upstream-macho-function-starts-runtime-2026-12-09-attempt03`
(2043 hashed files). Earlier frozen runtimes, draft captures and the compile
failure remain separately named; no frozen runtime was edited.

Independent corpus:28 authored files /39 request cases, including Mach-O32/64
and both byte orders, full-width addresses, ARM Thumb tags, malformed/truncated
integers, missing terminators, padding, duplicate/short/oversized commands,
disputed/missing bases, inline-data issues, FAT32/FAT64/swapped declarations,
ambiguous/indexed selection, cross-slice clipping, all admission controls and
paging/counts. Five compiler controls add ARM64/x86-64 dylibs and object files,
plus an explicit universal ARM64 selection. Installed Apple Clang21.0.0, lipo
and LLVM23.1.6 produced/inspected these fixtures; none was launched. LLVM and
`nm` supply independent linker-address/data-entry expectations. Metadata-only
32-bit/BE/Thumb controls are authored, not claims of a real32-bit producer lane.

Final public main matrix: **58 MCP calls**, **54 CLI calls**, **42 whole
CLI/MCP Evidence pairs** and **12 whole shared-error pairs**, including portable
Evidence export. Forty-one retained records survive canonical get/export
comparison. Six complete historical kernel records cover raw/gzip, paging/name
selection, bzImage and raised banner retention. The separate Arc matrix adds
**eight MCP calls**. Advertised named schemas are validated after SDK conversion,
and native source/coordinate fences run on returned data.

**38 file-boundary tests** pass across Mach-O, kernel config, kernel module and
ELF unwind. Source typecheck/lint/format, knip, module/architecture guards, docs
and installed-package checks pass; the package exposes219 tools/six prompts.
Test discovery assigns all1049 test files exactly once. Duplication is2.56%,
below the unchanged2.6% threshold, without exclusions. The optional full
`check:pr` and model tool-selection trials were not run.

## Arc result and remaining scope

The saved80,498,448-byte Arc-arm64 source still has SHA256
`6056139d78d9be98d2da8e64b2e7aab7c2946a130df392fa19af39a77963d578`.
REA+ examines **271,299 declared starts**,356,808 table bytes and zero complete
data-in-code entries, with complete declaration coverage. Positional parser
reads total369,096 bytes, separately from the whole-source hash pass.

The complete vector returned by the real production file provider equals LLVM
on every address and order; its canonical address-vector SHA256 is
`36e1643adcd5ba0d4daa188e01d8cfe35ada563951a6b35c76be80cbda2160ab`.
This full-vector control is explicitly a production-provider boundary probe,
not an MCP transcript. Public MCP independently checks count-only, first,
reducer and last pages; returned raw deltas are checked against original bytes.
The saved reducer start `0x1012a571c` is original index109,008.

The private Ghidra restore preserves the **entire prior reducer Evidence**,
including its analysis profile and ID:
`ev_e26441eda7788364349446c3076b77c293e7b2d9fd93431ebf3a4a08495ea3f1`
(2518 instructions /10072 bytes). No bridge or checkpoint identity changed.

The [independent verifier](upstream-macho-function-starts-2026-12-09/verify_release.py)
imports no REA+ modules and checks runtime/source hashes, actual source bytes,
LLVM vectors, whole public Evidence/errors, retention, kernel regression and Arc
identity. Its final receipt SHA256 is
`0c4a18b19caca96a40ab9d73b9913f3e08d64cf72b21b1a26200a022ba5bf934`:
265 source-span checks,140 raw-delta checks and60 raw data-entry checks, alongside
the entire271,299-address comparison. Owned MCP/CLI/package descendants were
absent in token-verified final observations; that is a point-in-time cleanup fact.

No Arc/app/helper, target fixture, shipped JavaScript, UI, browser profile,
account or service was executed/accessed. Static Ghidra and installed compiler/
LLVM tooling were used. Source fixtures and private checkpoints stay local;
Git contains text/source/receipts only. Windows behavior, every malformed segment
combination, SG_HIGHVM producer controls, cryptographic trust and a complete
function/feature graph remain unqualified by this lane. Arc durable persistence
and broader browser features remain open; linker metadata alone does not close
those questions. Continue item62 with remaining native/type and delivery/error
contracts before claiming current-main parity.
