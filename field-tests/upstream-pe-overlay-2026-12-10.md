# PE overlay integration — 2026-12-10

Added `inspect_pe_overlay` / CLI `inspect-pe-overlay`, selectively adapting the
core layout/classification semantics reviewed at upstream
`9d27f774837753b84c83e0dbbdf9e5bd595552b7`. REA+ previously had PE resources and
other PE consumers, without a public appended-byte report. See the
[source hashes](upstream-pe-overlay-2026-12-10/upstream-source-manifest.json) and
[operator guide](../rea-local/docs/pe-overlay.md).

## Behavior and integration choices

Image end uses `SizeOfHeaders` and contributing declared raw section ends.
Rounded raw pointers are reported separately and never shorten the declared
boundary. Zero raw sizes and pure uninitialized sections do not extend it.
Every section is scanned independently of which rows are returned. Directory
overcounts preserve declared/physically available counts and the original field
offset, without silently pretending missing directory slots were observed.
`section_offset` / `section_limit` expose original indices through the complete
COFF uint16 count; the default96-row page is not a loader-admission rule.

The security directory is a file-coordinate declaration. An admitted table
wholly in the appended span separates at most three ranges. Header overlap,
alignment, size and source-extent defects remain explicit. A table straddling
the boundary leaves ordinary tail bytes unclassified. WIN_CERTIFICATE records,
Authenticode integrity/trust and actual Windows loading are unqualified.
These coordinate rules were checked against Microsoft's
[PE specification](https://learn.microsoft.com/en-us/windows/win32/debug/pe-format#the-attribute-certificate-table-image-only).

Ordinary ranges retain full hashes,16-byte prefixes and first4096-byte entropy
samples rounded to four decimal places by the existing entropy owner. ZIP, PE,
ELF, Mach-O and gzip leading signatures are hints. The wider upstream recognizer
hint inventory remains for reconciliation with other format inspectors; this
block does not claim that broader hint parity, embedded validity or packer recovery.

Source and ordinary-range hashing stream. PE dword fields do not restrict exact
container sums or file size to4 GiB. Parsing retains at most the COFF-bounded
section table and selected rows; hash allocation stays at or below1 MiB per
range read. The existing stable descriptor owner validates source identity,
report structure and selection before complete inventory publication, including
failed-close partial Evidence. No copied upstream buffered-file owner was added.

## Verification

The immutable final runtime is
`rea-local/.cache/upstream-pe-overlay-runtime-2026-12-10-attempt03`
(2050 files). Attempt01 recorded the first successful public matrices; attempt02
has identical runtime bytes after extracting the shared test harness for its
150-line function lint limit. Final review then replaced a directory-overcount
message with exact declared/available counts and the original source field offset.
Attempt03 independently requalifies that final representation through CLI/MCP
and static Arc. Earlier manifests, captures and the01/02 equivalence receipt remain
historical; they were not relabelled as final03 results.

The independent [release verifier](upstream-pe-overlay-2026-12-10/verify_release.py)
imports no product modules. It checks final/frozen source hashes, full source
identity, range bytes/hashes/prefixes/entropy, exact public records, installed
source preservation and owned process cleanup. Receipt SHA256: `dcfb00560c6b5356b340b1ef88ccc25a59ba3d53eb6412634e5a56666119d9ca`. See its
[receipt](upstream-pe-overlay-2026-12-10/release-verification.json).

- 46 input files: authored PE32/PE32+ coordinates, malformed headers, certificate
  cases, section slack/BSS/zero-size/misalignment, directory overcount and pages;
  plus six installed distlib launchers and six appended copies. Originals were
  never modified or executed.
- Real sparse4,294,967,556-byte PE carrier: one section's dword pointer/size sum
  yields image end4,294,967,552; tail bytes `WIDE` are independently hashed. It is
  a coordinate control, not a Windows-loadability claim. No binary is committed.
- A65,535-section control qualifies full scanning and original last index65534.
  The120-section control returns all120 rows when requested, not a forced96.
- 61 real inspector MCP calls plus four static Arc calls:65 total,16 expected
  refusals.43 complete fixture Evidence observations survive whole retrieval
  and export.
- 57 CLI calls:44 whole Evidence pairs and13 whole shared-error pairs, including
  explicit numeric file/page controls, file admission and portable bundle output.
- 37 independently checked range descriptions;68 section comparisons against
  LLVM23 readobj on the installed launcher copies. Python independently checks
  source SHA256, byte spans and entropy to the declared four-decimal precision.
- 46 filesystem boundary tests pass: eight new PE bindings and38 existing
  streamed-reader cases. They cover native read/permission failures, cancellation,
  foreign reads, invalid producer identity/schema/ranges and retained close ownership.
- Source/type/lint/format/knip/module/architecture, docs, package (221 tools/six
  prompts),1050-file test discovery and duplication checks pass. Duplication is
  2.56%, below2.6%. The optional full `check:pr` and model-selection trials were
  not run. Native Windows/Linux runtime behavior is not claimed.

The first independent oracle expected unrounded entropy. Its retained failure
was corrected to the existing entropy calculator's four-decimal contract; this
was a verifier expectation, not a product decoder defect. The initial function-
size lint failure and exact test-only extraction are also retained. Product
public matrices passed on the first attempt.

## Arc preservation and next work

The entire saved reducer Evidence equals the previous native-types checkpoint:
`ev_9c97f5b787426da22405cfae3a370d2976550461d9de4bff53f5915268b0fc51`.
This includes all2518 instructions /10072 bytes, raw/normalized data, profile,
identity and limitations. No Ghidra Java, Arc checkpoint or source input changed.
No Arc app/helper, shipped JavaScript, account/profile, UI or service was run.

Item90 records streamed/container-width, section-choice and producing-ownership
integration work. These are source-reviewed local extensions; no previously
shipped local overlay decoder defect or upstream runtime failure is claimed.
Remaining integration includes signature annotation semantics, native diagnostics,
delivery/error contracts and broader format-probe reconciliation. Full Arc
feature/persistence recovery remains open.
