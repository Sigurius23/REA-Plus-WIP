# Selected OTA partition reconstruction — started 2026-11-26, completed 2026-12-01

This item-62 slice adds explicit source-independent Android OTA v2 partition
reconstruction to existing artifact inspection/extraction, CLI and MCP. It
selectively adapts audited upstream REA
`f7849cad3fe3bffb207b4dc30f34394978c20297` on local parent
`07a22403ed38a5f1efa2b70bfbcae75039fd6344`. Omission preserves the previous
stored-only interpretation and complete historical Evidence.

`android_ota_partition_index` / `--android-ota-partition-index` selects an original
manifest index. The derived image is added alongside stored entries under an
indexed `reconstructed/partition-0000.img` path. Names, including duplicate or
path-like Unicode names, remain metadata. The child has no contiguous carrier
source range; its metadata supplies ordered operation/extent writes, actual source
offsets, overlaps, clipping, SHA-256 and exact partition-hash comparison. The root
identifies the selected derivation; unselected partitions remain declarations.

Only complete REPLACE/ZERO selections are supported. Writes follow manifest and
extent order, with later writes overwriting earlier ones. Every logical byte must
be covered before allocation. Compressed, source-dependent, DISCARD and unknown
operations, missing declarations/data, sparse destinations and uncovered outputs
refuse explicitly. A delta-like header or old-image metadata alone does not
prevent a source-independent selection. No source image is opened.

## Problems found and solved

- Primary-source review found that an introductory protobuf comment does not
  describe current short-data behavior: the checked consumer writes exactly the
  supplied REPLACE length and does not add padding. Missing logical bytes now
  refuse; zero filling requires ZERO. ZERO also rejects present offset/length
  fields, including explicit zero values. Source declarations on REPLACE are
  retained without inventing a dependency the executor does not read.
- Planning checks exact uint64 declarations, extent bounds, complete coverage and
  total work before image allocation. `max_firmware_output_bytes` separately
  admits the selected image (default 134217728). Parsing and reconstruction share
  element/metadata/work budgets rather than each spending the whole caller limit.
  Work includes initialization, writes/overwrites, coverage planning and final SHA.
- Ordered multi-extent mappings preserve source cursors through clipped final
  blocks. A zero-block extent after clipping no longer demands nonexistent source
  padding. Supplied bytes beyond the declared logical image are counted, not
  silently applied. This clipping is an offline analytical profile: the checked
  AOSP producer requires block-aligned targets; physical-device acceptance is not
  established.
- Exact partition hash disagreements use the shared strict or explicit untrusted
  continuation policy. A matching selected SHA establishes consistency only;
  signatures and source hashes remain unverified. Derived locations/limitations
  differ from stored ranges, and producer-specific host allocation remedies no
  longer misleadingly advise increasing an incapable host's budget.
- Shared CLI/MCP arguments preserve the selector and limits in Evidence. Default
  stored results remain unchanged; budget/unsupported refusals leave the source
  inspectable. Changed-carrier controls refuse retargeting even under continuation.
  Two public acceptance suites now share their actual stdio MCP/cleanup helper.

## Qualification

The frozen runtime contains 1,953 files and commits 27 changed source/document/test
files. Twenty-six inert fixtures were independently constructed using Python
struct/protobuf/hashlib operations. Ten hand-specified output images were also
cross-checked against independent write maps. Inputs include 4096-byte blocks,
normal alignment, both logical-clipping cases, overlaps, duplicate names, empty
images, hash disagreements and unsupported/malformed/admission cases. No fixture
or reconstructed machine code was executed.

- 385 selected tests pass across 34 files: parser/reconstruction composition,
  compiled CLI/stdio MCP, firmware/DOS COM compatibility, metadata, cancellation,
  ownership, resource admission, selectors, strict/continued hashes and identity.
- 150 qualified MCP calls: 105 successful and 45 expected refusals, including the
  four Arc calls. Converted advertised schemas, named contracts, full text/
  structured equality and Evidence are validated. Default stored inspections of
  all 26 inputs remain available even where reconstruction is refused.
- 58 CLI calls: sixteen complete current CLI/MCP Evidence pairs, 31 complete
  historical firmware Evidence matches, six extraction manifest/file pairs and
  five expected refusals. All 91 file readbacks match independent hex, byte
  counts, source mappings and SHA-256. Ten reconstructed images match their
  independent complete output oracles.
- Arc's complete reducer Evidence remains exactly
  `ev_1bea31a590d22c0700ef16b5f4f6d0444fff488bb873e1a73b31e8767677ba45`:
  2,518 instructions / 10,072 bytes under the same fixed input, 2,537 seeds and
  one-second partial analysis policy. This was an offline warm-checkpoint run.
- 37 historical snapshots authenticate unchanged captures or original versions
  of updated living files. Static, documentation, discovery (1,000 files) and
  package gates pass. The package exposes 208 tools and six prompts. Completed
  public and package verifier receipts report empty owned descendant lists.

The public checks and frozen runtime date from November 26. Work resumed on
December 1 with all 27 source commitments unchanged and the same Node v24.22.3.
The interrupted package attempt had no completion/cleanup receipt; its incomplete
log was overwritten after a restart path error. The last observed excerpt and
that loss are recorded in `resume-2026-12-01.json`; the fresh successful package
run is retained in `package.log`. Expired inert input files were restored byte
exactly from their text receipt, without changing historical captures. Initial
type/admission diagnostics and the unused copied type-alias gate failure remain
separate from passing qualification. No production behavior was changed after
runtime freeze.

## Remaining scope

Devicetree inspection is next. Compressed and source-dependent OTA operations,
unknown operation 14, source-image verification and signature authentication remain
separate unqualified scope. Legacy OTA v1, historical pre-version boot headers,
UF2 file-container/MD5/tag interpretation, recursive expansion and raw CPU/board
loading remain outside this slice. This macOS synthetic-fixture qualification
establishes neither other hosts nor real device boot/update behavior.

The fixture receipt records primary AOSP source links and observed blob IDs for
the executor, extent writer and producer configuration. Full Arc features/
persistence and Client unknown revision 3 remain open. No Arc process/helper or
shipped JavaScript was launched or executed; no account/profile, UI, service or
recorded URL was used.
