# Upstream REA refresh — 2026-12-09

Yes, upstream has additional work beyond the snapshot used for the selective
integration. The saved November24 checkout actually pins a November18 commit;
its folder date is not its source revision date.

| Source                     | Revision                                                | Package version                           |
| -------------------------- | ------------------------------------------------------- | ----------------------------------------- |
| Existing upstream baseline | `f7849cad3fe3bffb207b4dc30f34394978c20297` (November18) | 6.9.0                                     |
| Refreshed upstream main    | `9d27f774837753b84c83e0dbbdf9e5bd595552b7` (December9)  | 7.0.0                                     |
| Current REA+               | `4b3df329063d40cc49840b03f0a3ecc37aac0293`              | 6.4.0 with separately qualified additions |

The live Git ref, commit metadata and source comparison were used. A web-cached
commit-list page still showed August and was not used as the current authority.
The isolated review clone is under
`rea-local/.cache/upstream-review-2026-12-09`, without a working-tree checkout.
The frozen earlier checkout and completed studies were not changed.

The fetched comparison contains5102 commits and7512 changed paths. The review
clone uses a November17 shallow-history boundary; commit counts describe that
fetched comparison, not a fully fetched historical proof. They include tests,
documentation, refactoring and fixes, and are not counts of new capabilities.
The exact two endpoint source trees are available for the source comparison.

## Named operations

The static TypeScript audit finds260 baseline names,285 current upstream names
and216 local names. Its baseline names exactly match the earlier sealed audit;
its local names exactly match the previous real216-tool MCP catalog. No names
remain unresolved. Prompt contracts and the separate `discover_tools` wrapper
are excluded consistently. Upstream code was not imported, built or run.

There are25 additional endpoint tool names, all absent as same-named local
contracts. No baseline name disappears between these two endpoints. This is a
name inventory, not proof of25 independent missing local capabilities: generic
local tools may overlap and existing upstream tools also gain new behavior.
The complete definition locations, source SHA256 values and differences are in
[contract-inventory.json](upstream-rea-refresh-2026-12-09/contract-inventory.json).

| Area                         | Added names                                                                                                                                                                                                                                |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Native analysis              | `search_instructions`, `define_native_data_types`, `inspect_macho_function_starts`, `inspect_pe_overlay`, `inspect_pe_unwind_ranges`, `identify_native_toolchain`, `inspect_uniffi_library`                                                |
| Firmware                     | `inspect_firmware_architecture_candidates`, `inspect_firmware_vector_table`, `inspect_firmware_mmio`, `inspect_procedure_hardware_instructions`, `inspect_esp_nvs`, `inspect_uefi_firmware`, `extract_uefi_firmware`, `inspect_uefi_nvram` |
| Packages                     | `inspect_deb_package`, `inspect_vsix_package`, `inspect_oci_image_layout`                                                                                                                                                                  |
| Managed code                 | `inspect_baml`, `recover_protobuf_descriptors`, `inventory_managed_features`                                                                                                                                                               |
| Other acquisition/inspection | `inspect_evtx_archive`, `inspect_labview_artifact`, `inspect_yara_matches`, `sample_windows_process`                                                                                                                                       |

The canonical
[contract groups](https://github.com/morluto/rea/blob/9d27f774837753b84c83e0dbbdf9e5bd595552b7/src/contracts/toolContracts.ts),
[native contracts](https://github.com/morluto/rea/blob/9d27f774837753b84c83e0dbbdf9e5bd595552b7/src/contracts/native/binaryDiagnosticsToolContracts.ts)
and [firmware contracts](https://github.com/morluto/rea/blob/9d27f774837753b84c83e0dbbdf9e5bd595552b7/src/contracts/firmware/firmwareToolContracts.ts)
are pinned source references. This audit does not establish that each operation
is usable on this Mac or qualify its outputs against real targets.

## Existing surfaces also expanded

There are46 added format IDs, including Apple Image4, Qualcomm MBN, MCUboot,
ESP8266, Android DTBO/vbmeta/sparse/super, UBI, ISO9660, tar/ar, multiple console
ROMs, media/texture containers, saved audit/event records and other formats.
The exact lists are in the inventory. They are declarations, not46 verified
readers or46 new work items. Some subjects already have dedicated REA+ tools
through a different entry point; devicetree is one example.

Upstream's
[7.0 release notes](https://github.com/morluto/rea/blob/9d27f774837753b84c83e0dbbdf9e5bd595552b7/CHANGELOG.md)
also describe raw8051, explicit-address ARM M-profile and RISC-V ilp32f lanes,
headless official Hex-Rays IDA integration, directory-content comparison and
Kuna PE support. Current source includes later work after that release: native
instruction search, Windows process sampling/UI Automation, managed feature
and protobuf/BAML recovery, UniFFI/toolchain identification, and broader firmware
vector/MMIO observations. Package version7.0.0 alone does not identify this
December9 source state.

Hardware candidate/vector/MMIO reports are static observations and qualified
derivations. They do not establish a correct board model, live peripheral
behavior or autonomous physical device control. Follow the pinned
[raw-image guide](https://github.com/morluto/rea/blob/9d27f774837753b84c83e0dbbdf9e5bd595552b7/docs/providers/raw-binary.md),
[RISC-V guide](https://github.com/morluto/rea/blob/9d27f774837753b84c83e0dbbdf9e5bd595552b7/docs/providers/ghidra-riscv.md),
[vector guide](https://github.com/morluto/rea/blob/9d27f774837753b84c83e0dbbdf9e5bd595552b7/docs/guides/firmware/firmware-vector-tables.md)
and [MMIO guide](https://github.com/morluto/rea/blob/9d27f774837753b84c83e0dbbdf9e5bd595552b7/docs/guides/firmware/firmware-mmio.md)
before treating a profile as supported for a particular input.

## Compatibility and next work

Version7 changes delivery semantics: omitted `detail` can return a retained
summary above the32KiB default delivery budget, and complete inline delivery
requires explicit `detail: complete`. CLI retention and typed error details
also changed. REA+ already has retained Evidence, paging and qualified partial
observations; that overlap does not make upstream defaults or schemas drop-in
compatible. Preserve caller selections, complete parent Evidence, error
identity, and current local workflows while reconciling these changes.

The new bounded native byte-source readers are especially relevant to larger
files. Kernel build-config source changed repeatedly after our baseline,
including streamed FileHandle inspection, provenance/finalization repairs and
shared artifact ownership. The next kernel block should review current source
before adapting the old whole-buffer implementation. Do not silently relabel
older completed qualifications as current-main parity.

For Arc, instruction search, Mach-O function-start declarations, bounded reads,
delivery/partial-Evidence handling and analysis-project type definitions deserve
early overlap review. Optional Windows runtime and unrelated format additions
are separate work; they do not justify launching Arc or broadening its authority.

This checkpoint is a source review only. No REA+ production code or dependency
was changed, no upstream provider was run, and no app/device was launched.
Kernel build-config remains the next implementation block, followed by the
remaining selective integration and saved offline Arc investigation.
