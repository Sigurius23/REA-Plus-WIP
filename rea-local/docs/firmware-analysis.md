# Firmware analysis

REA+ accepts **Binwalk 3.1.x** for region inspection and **Unblob 26.6.x** for
explicit extraction. The report parsers are verified with Binwalk 3.1.0 and
Unblob 26.6.4. Another build on those lines is accepted, the observed version
is reported, and a limitation records that the parser was not verified against
that build. This first firmware milestone is verified on Linux x64.
No device, root privilege, mount, emulation or execution of extracted programs
is needed. Arbitrary firmware bytes do not pass native executable admission;
select a returned ELF separately for supported Ghidra analysis.

## Intel HEX and Motorola S-record

Use the built-in artifact workflow for these text carriers; no Binwalk, Unblob
or native engine is required:

```sh
rea inspect-artifact ./firmware.hex --json
rea extract-artifact ./firmware.srec --json
```

In MCP, open the carrier with `open_binary`, then call `inspect_artifact` or
`extract_artifact`. Recognition requires a complete checksum-valid first record
at byte zero, independently of its filename. LF/CRLF lines and a final line
without a newline are supported. BOMs, leading blank lines, arbitrary comments
and vendor record extensions are outside this recognition profile. Other
already-recognized package formats keep their existing admission precedence.

The root occurrence's `format_metadata` reports encoding/variant, record and
payload counts, duplicate bytes, termination, header and declared start facts.
Intel types 00–05 and Motorola S0/1/2/3/5/6/7/8/9 are decoded. S0 header address
and source line are retained; that address is not a load address. An S5/S6 count
is checked against cumulative preceding data records at its own line, with an
explicit caveat when later records or multiple declarations make it unsuitable
as a final-file count certificate. CS:IP and linear starts remain declarations,
not observed execution or inferred processor settings.

Each child is an address-contiguous region with inclusive bounds, contributing
record count and line span. Identical overlaps are counted; conflicting writes
are refused. Gaps stay unwritten and produce separate files. Equal region
payloads can share a content node while keeping distinct occurrence addresses.
`source_location` is null: decoded addresses are not carrier-file offsets.
Checksums, data lengths and address bounds are checked for the whole carrier
before regions are exposed. A missing terminator preserves decoded data with an
explicit truncation caveat. Intel data records crossing the 16-bit offset boundary
are refused because supported producer interpretations disagree on wrapping.
Checksums establish record consistency, not authenticity or safe device use.

`extract_artifact` materializes the regions into its returned new temporary
directory, using existing containment/hash/cleanup checks. The carrier is never
modified. This slice decodes a selected root carrier; firmware members nested
inside other packages can be classified but are not recursively decoded.
Select their extracted carrier explicitly for a new inspection. Raw CPU loading,
board memory maps, peripheral models, device acquisition and flashing are
separate capabilities.

Optional `max_firmware_file_bytes` and `max_firmware_runs` inputs control decoder
allocation and retained run metadata. Defaults are 134217728 carrier bytes and
65536 address-discontiguous record runs. The payload arena is at most half the
carrier size and merging temporarily needs another payload copy; graph/metadata
cost is additional. These are resource policies, not format limits. CLI accepts
`--max-firmware-file-bytes` and `--max-firmware-runs`. Limits fail before the
allocation/admission they control, report `resource_constraint`, and name the
knob to change. Unchanged limits reproduce the refusal. The run knob also applies to UF2 and the byte knob to DfuSe; unrelated active
formats refuse these knobs rather than ignoring them. The schema, source
Evidence and exported bundle retain explicit caller choices.

The format references are [Keil's Intel HEX guide](https://www.keil.com/support/docs/1584/default.htm)
and the [SRecord project's format manual](https://srecord.sourceforge.net/reference-1.65.pdf).
The current filesystem/CLI/MCP qualification was run on macOS; it does not
establish a board's behavior or native analysis of raw firmware regions.

## UF2 and DfuSe carriers

These binary carriers use the same built-in workflow without external tools:

```sh
rea inspect-artifact ./firmware.uf2 --max-firmware-runs 65536 --json
rea inspect-artifact ./firmware.dfu --max-firmware-elements 65536 --json
rea extract-artifact ./firmware.dfu --json
```

UF2 recognition requires a complete first 512-byte block with all three magic
numbers. Main-flash bytes are grouped by declared family ID and address; separate
families never merge. Identical overlaps are counted, conflicting writes fail,
and gaps remain separate. Region paths include the family ID, including a
separate `no-family` space. Family names come from the revisioned registry named
in root metadata; they do not identify an attached device. Numbering facts retain
missing, repeated, out-of-order and ambiguous-copy counts. Invalid later blocks
and trailing bytes leave explicit unknown `main_flash_coverage`. Not-main-flash payloads are
counted and excluded. File-container blocks are counted without reconstructing
their files. MD5 and extension tags are counted, **not decoded or verified**.
UF2 region `source_location` is null because payloads are reassembled; load
addresses are not carrier offsets.

DfuSe recognition checks both its version-1 prefix and DFU 1.1a suffix. The parser
checks target/element sizes and address bounds, retaining each nonempty element
separately even when addresses overlap. Metadata preserves all targets, including
empty ones, their alternate settings, names and the complete raw name fields.
Each element retains its actual contiguous carrier payload offset separately
from its declared load address. Both known `DFUImageSize` variants (including or
excluding the suffix) are accepted after actual file and target bounds agree.

The DfuSe suffix CRC is calculated over the carrier except its final four-byte
CRC field. A mismatch fails inspection/extraction by default. Explicit
`integrity_policy: "record-and-continue"` (CLI `--integrity-policy
record-and-continue`) retains the exact declared/computed CRC pair in root
`format_metadata`, an `integrity` observation in inspection, and
`observed-untrusted` limitations on the carrier, derived elements and extraction.
The existing `integrity_contradictions` array describes entry SHA-256
disagreements; CRC values never occupy SHA-256 fields. A matching CRC establishes
consistency, not authenticity.

`max_firmware_file_bytes` also applies to UF2/DfuSe (default 134217728).
`max_firmware_runs` bounds UF2 retained runs **before** address merging (default
65536), so reverse-ordered blocks may need a larger run budget even when they
finally merge. `max_firmware_elements` bounds all DfuSe declarations, including
empty elements (default 65536). Irrelevant format knobs are refused. UF2 payload
storage is at most 476/512 of the admitted carrier plus a temporary merge copy;
DfuSe retains one carrier and element views. Graph and metadata storage are
additional. The same source identity, cancellation, containment and cleanup
rules apply as for text firmware. Root-carrier decoding does not add recursive
firmware decoding, CPU selection, board operation or flashing.

Format references: [Microsoft UF2 specification](https://github.com/microsoft/uf2),
[ST UM0391](https://community.st.com/ysqtg83639/attachments/ysqtg83639/stm32-mcu-products-forum/41233/1/UM0391.pdf),
and [dfu-util's producer](https://github.com/TexasInstruments/dfu-util/blob/master/dfuse-pack.py).

## U-Boot uImage/FIT and ESP32-family images

These root carriers also use `open_binary` plus `inspect_artifact` and
`extract_artifact`, or the equivalent CLI commands. Stored compression/cipher
bytes are preserved; no decompression, decryption or execution is performed.
Each extracted range has its real carrier offset, separately from any declared
load/entry address. Names and architecture IDs/labels do not establish device
identity, a valid load map or observed execution.

uImage retains the 64-byte header, raw name field, enum IDs and pinned name-table
revision, load/entry declarations, timestamps and exact header/payload CRC pairs.
Multi-image/script size tables produce separate component files alongside the
complete payload. Component alignment, truncation and size overruns are checked;
slack/trailing bytes remain explicit unknown coverage. `max_firmware_elements`
counts the payload entry plus every component, without a hidden 4096-image cap.

FIT validates the FDT structure, reservation/string extents and unique node/
property identity, then exposes `/images` inline or external data ranges.
`data-position` is absolute; `data-offset` is relative to the aligned FDT end.
Safe one/two-cell locators are supported. Overlapping ranges remain separate
with explicit metadata. Inconsistent `image-data` ownership declarations fail.
Configurations/default references and unresolved names survive. Supported
CRC32/MD5/SHA1/SHA256/SHA384/SHA512 hashes retain declared/computed values; unknown
algorithms and signature declarations remain unverified. Neither stored hashes
nor signatures establish trusted boot selection. Recognition scans the declared
FDT structure in bounded windows, skips opaque property data, and finds `/images`
after the former 4-KiB window. Plain DTBs are outside this FIT workflow.

ESP32-family images retain header/chip-table facts, segment ranges, descriptor
fields, XOR checksum, appended SHA-256 and Secure Boot v2 signature candidates.
Exact signature-slot CRC and image-digest facts are separate from cryptographic
signature authentication, which is **not performed**. Complete candidates with
bad CRCs remain inspectable under explicit untrusted continuation. Truncated
segments and undescribed trailing ranges preserve unknown coverage. ESP8266
8-byte-header images are explicitly unsupported. Flash origin, partition/OTA
selection, eFuse policy, peripheral state and boot readiness remain unknown.

The existing `integrity_policy` applies to supported CRC/hash disagreements:
default `fail` refuses; explicit `record-and-continue` retains exact facts and
observed-untrusted limitations. Format-specific checks stay in occurrence
metadata and compact inspection integrity observations, separately from entry
SHA-256 disagreement records. Malformed structure is refused under either policy.

All three formats admit a retained carrier before allocation using
`max_firmware_file_bytes` (default 134217728). FIT/uImage also use
`max_firmware_elements` (65536). FIT adds independently controlled tree nodes
(65536), properties/reservations (262144), nesting depth (256), metadata bytes
(33554432) and aggregate supported-hash byte work (1073741824). The inputs are
`max_firmware_tree_nodes`, `max_firmware_tree_properties`,
`max_firmware_tree_depth`, `max_firmware_metadata_bytes` and
`max_firmware_hash_bytes`; CLI spells underscores as hyphens. Admission happens
before the controlled expansion/work. Repeated algorithm/range digests are
reused. Hash-work refusals report a CPU resource constraint; metadata/tree
refusals report memory. These are caller policies, not format ceilings. Raising
a budget accepts its memory/work cost; unchanged limits reproduce the refusal.
Irrelevant knobs are rejected. Payload views share one retained carrier;
metadata, graph, serialization and output file storage are additional.

References: [U-Boot image declarations](https://github.com/u-boot/u-boot/blob/ece349ade2973e220f524ce59e59711cc919263f/include/image.h),
[FIT format](https://docs.u-boot.org/en/v2024.07/usage/fit/source_file_format.html),
[ESP image format](https://docs.espressif.com/projects/esptool/en/latest/esp32s2/advanced-topics/firmware-image-format.html)
and [Secure Boot v2](https://docs.espressif.com/projects/esp-idf/en/latest/esp32/security/secure-boot-v2.html).

## ESP flash dumps, partitions and OTA selection

Select this interpretation explicitly. Omission keeps existing byte-based
recognition and does not scan arbitrary files as flash dumps:

```sh
rea inspect-artifact ./dump.bin --target-format esp-flash-image --json
rea inspect-artifact ./slice.bin --target-format esp-flash-image --flash-offset 0x1000 --partition-table-offset 0x8000 --json
rea extract-artifact ./dump.bin --target-format esp-flash-image --json
```

In MCP, use `open_binary` with `format: "esp-flash-image"`, optionally
`flash_offset` and `partition_table_offset`. Both addresses are hexadecimal
strings in flash coordinates. The table address must align to 0x1000; it is
not an offset relative to the file. Omitted origin assumes zero and is marked
`default`; explicit zero remains a caller declaration. A supplied table address
disables scanning. Otherwise the reader tries 0x8000, then MD5-verified sector
candidates after the located bootloader. Missing/wrong-origin layouts report
an explicit refusal or assumption. A scan does not establish the bootloader's
configured table address.

Original selector text survives in lifecycle results, `binary_session`, Evidence
subject identity and snapshot binding. Reopening the same bytes with different
choices creates a new interpretation; cached metadata from the old origin is
not reused. Structured firmware changed since opening is refused before decoder
allocation. Reopen it to admit new bytes; integrity continuation does not bypass
that identity check.

The inventory retains the bootloader/table ranges and every declared partition,
including overlapping, fully missing, truncated and partial-leading ranges.
`declared_file_offset` may be negative; `source_location` is always an actual
nonnegative carrier interval, or null with no bytes. `stored_offset` says where
the retained slice starts inside the full declaration. Missing prefixes are
never zero-filled. Exact label bytes, flags, written extents and unclassified
gaps remain visible. An encrypted flag is a declaration; stored bytes can be
extracted without claiming decryption.

Partition MD5 declarations retain every stored/computed pair and its covered
prefix. OTA records retain sequence/state/label bytes, stored/computed CRC and
usability. Erased/unset records can have CRC disagreement by design and do not
force untrusted continuation. Programmed-record disagreement, bad table MD5
metadata and decoded-image integrity failures follow the existing fail/continue
policy. Readable app/bootloader images reuse the standalone ESP facts and retain
signature-authentication limits. The derived OTA choice always has
`running_partition: "unknown"`; flash capacity, rollback/eFuse policy, load
fallback and GPIO/deep-sleep overrides are not established by stored bytes.

The file-byte budget admits one retained carrier. Flash accepts
`max_firmware_metadata_bytes` and `max_firmware_hash_bytes`, with the same defaults
as FIT. The model conservatively reserves locator/table and per-image metadata,
charges locator reads and worst-case table MD5 prefixes, scans merged written
extents once, and charges three times each newly decoded image range. Identical
ranges reuse decoding. Admission precedes the work; graph/serialization/output
storage is additional. The hash/scan refusal is a CPU constraint, metadata a
memory constraint. Other format-specific knobs are rejected. This is offline
interpretation only: acquisition, flashing and device execution are separate.

References: [ESP-IDF partition tables](https://docs.espressif.com/projects/esp-idf/en/latest/esp32/api-guides/partition-tables.html),
[OTA selection source](https://github.com/espressif/esp-idf/blob/v6.1/components/bootloader_support/src/bootloader_utility.c)
and [partition verification source](https://github.com/espressif/esp-idf/blob/v6.1/components/bootloader_support/src/flash_partitions.c).

## Caller-supplied tools

Provide existing tools using absolute executable paths, scoped to your shell:

```sh
export REA_BINWALK_COMMAND=/absolute/path/to/binwalk
export REA_UNBLOB_COMMAND=/absolute/path/to/unblob
```

REA+ does not install these tools, their dependencies or system packages. It
checks the tool's `--version` banner when executing a request. Binwalk must
print `binwalk <version>` and Unblob must print the version alone. Inspection and
extraction have independent prerequisites; one does not require the other.
Both require util-linux `prlimit`, normally `/usr/bin/prlimit`; override its
absolute path with `REA_FIRMWARE_PRLIMIT_COMMAND` if needed.

REA+ retains at most 8 MiB of combined stdout and stderr per command. Exceeding
that diagnostic budget stops analysis with an explicit truncated-output error;
child process limits do not bound parent-side pipe retention. Completed commands
drain their output streams before recording diagnostics. Failed worker cleanup
retains the worker and workspace for retry before another request or at shutdown.

Unblob needs the external extractor for the selected format on its inherited
`PATH`: for example, `debugfs` for ext2/ext3/ext4. Its default Landlock sandbox
and skip rules stay enabled. Sandbox startup failures remain actionable errors;
REA+ does not retry with `--no-sandbox`. Missing extractors reported in a valid
analysis report retain partial results and dependency names inline.

Upstream sources are preserved unmodified as optional pinned submodules:

```sh
git submodule update --init third_party/binwalk third_party/unblob
```

Normal REA+ builds and npm packages do not include or build these sources or
engine binaries. See [upstream provenance](https://github.com/morluto/rea/blob/main/third_party/README.md).

## CLI and MCP

```sh
rea inspect-firmware-regions /path/to/firmware.bin
rea extract-firmware /path/to/firmware.bin /path/to/new-output
rea extract-firmware /path/to/firmware.bin /path/to/selected-output \
  --offset 64 --length 4096 --max-depth 3
```

The corresponding MCP tools accept the same intent:

```json
{
  "name": "inspect_firmware_regions",
  "arguments": { "path": "/path/to/firmware.bin" }
}
```

```json
{
  "name": "extract_firmware",
  "arguments": {
    "path": "/path/to/firmware.bin",
    "output_directory": "/path/to/new-output",
    "range": { "offset": 64, "length": 4096 },
    "max_depth": 3
  }
}
```

Both return Evidence with the original path and SHA-256, raw producer reports,
actual executable path/digest, version and limitations. Binwalk signature UUIDs
and Unblob blob IDs are producer-local identities; compare content hashes and
source ranges across runs. A matching version does not attest an installed
build's source revision, so that field remains unknown.

### Interpret the results

- Region offsets refer to bytes in the original firmware. `reported_size`
  preserves Binwalk's output; `size_basis=provider_reported_validation_unknown`
  reflects that Binwalk can replace unknown lengths with the next signature or
  EOF before serialization. Neither a signature nor its confidence byte proves
  a valid partition, encryption or runtime behavior.
- Extraction returns regular file paths, independently verified SHA-256 values,
  producer hashes when available, chunks, diagnostics and task derivations.
  Unblob's task report is unordered; REA+ resolves relationships by paths and
  blob IDs. Logical references use `$input`, `$output`, or `$output/<relative-path>`
  so a real file named `$input` stays distinct from the original input.
  Chunk offsets belong to the task's input file. Only chunks in the
  selected input have a known `root_file_range`, adjusted by the selected offset.
- Decompressed children have unknown original byte ranges and runtime addresses.
  Task lineage does not establish a byte-for-byte mapping through decompression.
- `partial` marks unknown/encrypted chunks, reported extraction problems,
  unpublished links/special files or reached depth limits. `complete` means the
  engine finished its configured extraction without those reported conditions;
  default skip rules and format coverage still apply. It does not establish
  complete firmware reconstruction.
- The destination must be absent, absolute, with an existing parent. Publication
  uses exclusive, symlink-resistant writes and durable digest readback. Existing
  destinations are never overwritten. This is not an atomic directory rename:
  a new tree can be visible while files are written. Failed uncommitted output
  is rolled back. Symlinks and special files are recorded without publication;
  empty directories, ownership and executable permission bits are not reproduced.

Select a verified native child for the existing tools:

```json
{
  "name": "open_binary",
  "arguments": {
    "path": "/path/from/extraction/usr/bin/program",
    "provider_id": "ghidra"
  }
}
```

Then use `analyze_function`, `inspect_native_api` or the other native primitives.
Native architecture and executable validation still apply. This milestone does
not add MIPS/PPC/RISC-V decompilation, raw flash load profiles, bootloader/device
tree semantics, vulnerability scanning, emulation or hardware runtime capture.

## Resource and lifecycle policy

- Nonempty regular firmware inputs: at most **128 MiB**, copied and hashed into
  a private workspace before analysis. No in-place source modification.
- One queued heavy operation per provider instance; Binwalk one thread and
  Unblob one worker. No automatic parallel extraction engines.
- **120-second** deadline; inherited **1 GiB per-process address-space** limit,
  120 CPU seconds and zero core-dump allowance through `prlimit`.
- JSON reports: at most **8 MiB** and valid UTF-8; malformed encoding and
  oversized reports fail without repairing or truncating producer data.
  Diagnostic output is bounded with exact captured byte counts.
- Default staging budget: **256 MiB** and **10,000 entries**, configurable using
  `max_output_bytes` / `max_output_files` (CLI `--max-output-bytes` /
  `--max-output-files`). Depth defaults to 3, allowed range 1–10.

Staging budgets are polled and rechecked after exit; short-lived overshoot is
possible. The inherited file-size limit bounds each file, not total storage;
address-space limits are per process, not an aggregate memory quota. Worker
count is not CPU affinity for every external extractor. These limits do not
claim cgroup/container containment. Cancellation cleans the owned process group
before removing its workspace; uncertain cleanup retains resources and blocks
further operations in that provider instance.

## Verification

Generate small public, source-derived fixtures into ignored `_reference/`:

```sh
npm run fixtures:firmware
npm run verify:firmware
```

Fixture generation requires existing Python 3 and a host C compiler (`cc`);
override with `REA_FIRMWARE_PYTHON` / `REA_FIRMWARE_CC`. The independent oracle
records gzip offset/length and extracted file hashes. Real verification checks
CLI/MCP, full-file and selected-range extraction, unknown chunks, depth limits,
content parity and unchanged source bytes. No binary fixture is committed.

Additional lanes are explicit, so the base lane stays small:

```sh
# Existing mke2fs and debugfs required; put debugfs on the scoped PATH.
REA_FIRMWARE_VERIFY_EXT4=1 npm run fixtures:firmware
REA_FIRMWARE_VERIFY_EXT4=1 npm run verify:firmware

# Existing Ghidra 12.1.x and its declared JDK required.
REA_FIRMWARE_VERIFY_GHIDRA=1 npm run verify:firmware
```

`REA_FIRMWARE_MKE2FS_COMMAND` selects the optional ext4 fixture producer.
`REA_FIRMWARE_FIXTURE_ROOT` selects generated data storage.
`REA_FIRMWARE_TEST_ENTRYPOINT` can select an isolated installed npm package's
`scripts/rea.mjs` to verify the packaged CLI/MCP workflow. Real coverage here is
generated gzip/USTAR/ext4 with a Linux x64 ELF child; SquashFS, UBIFS, proprietary
firmware, other hosts and architectures remain unverified.

## Android boot and OTA stored carriers

The built-in artifact tools recognize `ANDROID!` boot headers (v0–v4), `VNDRBOOT`
vendor headers (v3/v4), and `CrAU` Android OTA v2 payloads by exact bytes:

```sh
rea inspect-artifact ./boot.img --json
rea extract-artifact ./vendor_boot.img --json
rea inspect-artifact ./payload.bin --max-firmware-elements 65536 --json
```

MCP uses `open_binary`, then `inspect_artifact` or `extract_artifact`. Android
boot metadata retains complete raw headers, command-line/name bytes, OS/version
and address declarations, vendor table entries/board IDs/extensions, signature
sizes and AVB footer/vbmeta ranges. The header id, boot signature and AVB metadata
are not cryptographically verified. Compression labels inspect leading magic;
components stay compressed. Vendor ramdisk paths use indices, keeping arbitrary
or duplicate names as metadata rather than filesystem paths. All table entries,
including empty ones, remain declarations; overlapping fragments and the complete
stored vendor section/table remain separate views. Coverage is unknown where
extensions, overlap or undescribed bytes leave interpretation incomplete.

OTA metadata retains the protobuf manifest, signatures and ordered partition/
operation/extents declarations. Unsigned 64-bit values use exact decimal strings;
source extents never become carrier offsets. Optional fields preserve omission,
raw string bytes and unknown wire fields. Operation type labels come from the
pinned AOSP schema; other numeric codes remain unknown. Stored operation data
keeps actual available source windows and supported data SHA-256 comparisons.
A mismatching supported data SHA-256 fails by default; `--integrity-policy
record-and-continue` retains exact declared/observed hashes and untrusted bytes.
Missing data yields unknown coverage and unavailable checks, not invented zeros.

OTA extraction writes stored header/manifest/signature/operation blobs. These
are **not reconstructed partition images**. REPLACE/ZERO application, delta
source reads, decompression, DISCARD effects and unknown operation semantics are
not applied. In stored-only mode, partition/source hashes and signatures remain unverified; declared
postinstall paths are never executed. Omitting a partition selector preserves this stored-only view; explicit logical
partition reconstruction is described below. This profile does not support legacy OTA v1 or historical
pre-version boot-header conventions that reused the version word as a DT size.

`max_firmware_file_bytes` admits one retained carrier (default 134217728).
`max_firmware_elements` bounds boot declarations/views and OTA decoded records/
derived entries (default 65536), including empty declarations. The metadata knob
(default 33554432) reserves raw hexadecimal/text fields, records and copied
metadata before expansion. Boot reserves eight bytes per raw header/table-entry
byte plus per-declaration/fixed output costs. OTA reserves raw fields at eight
bytes per source byte plus wire-field/record/entry costs. `max_firmware_hash_bytes`
(default 1073741824) admits OTA operation-data SHA-256 work, reusing identical
ranges. Other run/tree budgets are refused; boot does not accept a hash-work knob
because this profile makes no cryptographic checks. Budgets are caller resource
policies, not hidden format ceilings. Extraction and changed-input checks reuse
the existing stable descriptor and cleanup owner.

Format references: [AOSP boot headers](https://android.googlesource.com/platform/system/tools/mkbootimg/+/refs/heads/android16-release/include/bootimg/bootimg.h),
[AOSP AVB footer](https://android.googlesource.com/platform/external/avb/+/refs/heads/main/libavb/avb_footer.h),
and [AOSP OTA schema](https://android.googlesource.com/platform/system/update_engine/+/refs/heads/main/update_metadata.proto).
No boot/device execution, flashing, mounting a partition, or publisher
acceptance is established by these stored-byte observations.

## Selected OTA partition reconstruction

Select an original partition index to add its logical image alongside the stored
header/manifest/signature/operation entries:

```sh
rea inspect-artifact ./payload.bin --android-ota-partition-index 0 --json
rea extract-artifact ./payload.bin --android-ota-partition-index 0 --max-firmware-output-bytes 134217728 --json
```

MCP uses the matching `android_ota_partition_index` and
`max_firmware_output_bytes` inputs. Indices refer to manifest order; duplicate,
invalid UTF-8 or path-like names remain metadata and never choose filenames.
The derived child has an indexed `reconstructed/partition-0000.img` path and a
null carrier `source_location`. Its metadata records ordered operation/extent
writes, actual carrier offsets, overlaps, logical clipping, SHA-256 and the
exact declared/observed partition-hash status. The root identifies the selected
reconstruction; unselected partitions remain raw declarations.

Only complete source-independent REPLACE and ZERO selections are supported.
Operations and extents apply in their original order, including overwrites.
Every logical output byte must be covered before allocation. REPLACE bytes must
actually supply every logical byte they write: missing bytes are refused, never
implicitly zero-padded. ZERO writes require absent data-offset/length fields;
even explicit zero values are rejected. Compressed/source-dependent/DISCARD/
unknown operations, missing sizes, sparse destinations, out-of-range extents,
missing data and uncovered gaps refuse explicitly. A delta-like header or old
image info alone does not prevent a source-independent selection. Source fields
on REPLACE remain declarations; no source image is opened.

Clipping a final block to a declared nonaligned logical size is an offline
analytical profile. The supplied data must cover all logical bytes, and the
source cursor still advances through full earlier extents. Skipped supplied
suffix bytes are counted. This does not establish producer acceptance or physical
partition behavior: the checked AOSP producer requires block-aligned targets.
The checked consumer writes exactly the supplied REPLACE data and provides no
implicit padding, despite an older introductory protobuf comment.

`max_firmware_output_bytes` admits the selected image buffer (default 134217728)
and is refused without a selector or on another format. Carrier retention uses
its separate file-byte budget; stream copies and metadata also consume memory.
Parsing and reconstruction share element, metadata and work admission. Before
allocation, the decoder admits proof/map expansion, coverage planning, image
initialization, every write (including repeated overwrites) and final SHA-256.
Work admission is per decoding pass; inventory and materialization may decode
separately. A matching partition SHA proves consistency, not authenticity.
Mismatches fail under strict integrity; explicit `record-and-continue` preserves
bytes and exact checks as observed-untrusted. Signatures and source hashes remain
unverified, and no postinstall program or target machine code is executed.

The behavior was checked against AOSP's
[operation executor](https://android.googlesource.com/platform/system/update_engine/+/refs/heads/main/payload_consumer/install_operation_executor.cc),
[extent writer](https://android.googlesource.com/platform/system/update_engine/+/refs/heads/main/payload_consumer/extent_writer.cc),
and [producer configuration](https://android.googlesource.com/platform/system/update_engine/+/refs/heads/main/payload_generator/payload_generation_config.cc).
The field-test receipt pins their observed blob IDs.

## Local devicetree inspection

`inspect_devicetree` (CLI `rea inspect-devicetree /absolute/board.dtb --json`)
reads a stable local FDT v16/v17 without a device, selected target or external
engine. It reuses the FIT structure validator. Complete Evidence retains every
property byte as full hex with its original file offset, exact 64-bit reservation
declarations, carrier bytes beyond `totalsize`, and structural coverage.

String/cell/register interpretations are derived candidates. Register sizing uses
only the immediate parent's `#address-cells` / `#size-cells`, defaulting to 2/1
when absent; it does not inherit these declarations from grandparents. Addresses
remain in the parent bus domain. Standard `phandle` wins over legacy
`linux,phandle`; duplicate or conflicting identities stay ambiguous. Zero and
`0xffffffff` are treated as invalid under the disclosed libfdt compatibility
profile. UTF-8 string candidates preserve BOM and raw bytes; they do not prove a
binding's declared string type. Bindings, overlays, address translation, device
presence and actual runtime configuration remain unknown.

Caller policies `max_file_bytes`, `max_nodes`, `max_properties`, `max_depth`,
`max_reservations` and `max_decoded_bytes` admit work before expansion. The last
budget includes names, paths, full hex and derived representations. CLI flags
use dashes, for example `--max-decoded-bytes 67108864`. An unchanged budget
reproduces a resource refusal. Defaults are policies rather than format maxima.

MCP `detail: "summary"` requires a retained session and refuses missing retention
before reading. `inspect_analysis_view` accepts the parent's exact retained
Evidence ID or complete portable inline Evidence. Its `kind: "devicetree"` views
page `nodes`, `properties` (exact node `path`), `reservations`, `references`,
`aliases` and `limitations`. `property-bytes` selects exact `path` and `property`
with byte `offset` / `limit`. `property-values` additionally selects `facet`:
`strings`, `cells` or `reg`, with value-index paging. Metadata pages omit full
property bodies; null derivations return unavailable coverage. Summary/page
contexts carry qualification counts; original warning occurrences remain paged.

CLI summary requires `--detail summary --evidence-output /new/parent.json`,
which saves the complete portable parent bundle before returning the summary.
Use `inspect-evidence-bundle` to recover the parent record, then provide that
record as inline Evidence to `inspect-analysis-view`. No analysis is repeated.

The structural and cell rules follow
[DTSpec v0.4](https://github.com/devicetree-org/devicetree-specification/tree/v0.4);
reserved phandle values follow
[libfdt](https://github.com/dgibson/dtc/blob/main/libfdt/libfdt.h).
