import {
  inspectPeUnwindRangesInputSchema,
  peUnwindRangesSchema,
} from "../../domain/native/peUnwindRanges.js";
import {
  inspectPeOverlayInputSchema,
  peOverlaySchema,
} from "../../domain/native/peOverlay.js";
import {
  inspectMachoFunctionStartsInputSchema,
  machoFunctionStartsSchema,
} from "../../domain/native/machoFunctionStarts.js";
import {
  inspectKernelBuildConfigInputSchema,
  kernelBuildConfigSchema,
} from "../../domain/native/kernelBuildConfig.js";
import {
  inspectKernelModuleInputSchema,
  kernelModuleSchema,
} from "../../domain/native/kernelModule.js";
import {
  inspectElfUnwindRangesInputSchema,
  elfUnwindRangesSchema,
} from "../../domain/native/elfUnwindRanges.js";
import {
  inspectElfDependenciesInputSchema,
  elfDependenciesSchema,
} from "../../domain/native/elfDependencies.js";
import {
  inspectElfDebugLinkInputSchema,
  elfDebugLinkSchema,
} from "../../domain/native/elfDebugLink.js";
import {
  inspectElfNotesInputSchema,
  elfNotesSchema,
} from "../../domain/native/elfNotes.js";
import {
  inspectByteEntropyInputSchema,
  byteEntropySchema,
} from "../../domain/native/byteEntropy.js";
import {
  inspectDevicetreeInputSchema,
  devicetreeSchema,
} from "../../domain/firmware/devicetree.js";
import {
  searchChromiumResourcesInputSchema,
  chromiumResourceSearchSchema,
} from "../../domain/native/chromiumResourceSearch.js";
import {
  inspectRecordedCrashInputSchema,
  recordedCrashSchema,
} from "../../domain/native/recordedCrash.js";
import {
  inspectBinaryLayoutInputSchema,
  binaryLayoutSchema,
} from "../../domain/native/binaryLayout.js";
import {
  analysisDetailOutputSchemaOf,
  analysisDetailSchema,
} from "../analysisDetail.js";
import type { ToolContract } from "../toolContractTypes.js";
import {
  inspectChromiumResourcesInputSchema,
  chromiumResourcesSchema,
} from "../../domain/native/chromiumResources.js";
import { toolContractMetadata } from "../toolEffects.js";
import { evidenceResultOf } from "../toolOutputSchemaPrimitives.js";
import {
  inspectPeResourcesInputSchema,
  peResourcesSchema,
} from "../../domain/native/peResources.js";
import {
  emulateFunctionInputSchema,
  functionEmulationSchema,
} from "../../domain/native/functionEmulation.js";

import {
  inspectNativeTableDispatchInputSchema,
  nativeTableDispatchSchema,
} from "../../domain/native/nativeTableDispatch.js";

/** Caller-selected delivery of completed binary layout Evidence. */
export const inspectBinaryLayoutRequestSchema =
  inspectBinaryLayoutInputSchema.extend({ detail: analysisDetailSchema });

export const inspectDevicetreeRequestSchema =
  inspectDevicetreeInputSchema.extend({ detail: analysisDetailSchema });

/** Offline binary diagnostics are independent of macOS process/UI providers. */
export const BINARY_DIAGNOSTICS_TOOL_CONTRACTS = [
  {
    name: "inspect_pe_unwind_ranges",
    ...toolContractMetadata("inspect_pe_unwind_ranges"),
    kind: "native-provider",
    description:
      "Inspect static x64 PE32+ exception-directory RUNTIME_FUNCTION ranges and version1/2 UNWIND_INFO framing from one explicit stable file. Returns original table indices, RVAs, full-width image base, exact file source coordinates, flags, code counts and parent/primary links. Chains use exact descriptors and real node-cycle detection; long acyclic paths are not labelled cycles. Duplicate descriptors retain match counts and a declared canonical/physical-row selection rule. All entries contribute to counts before kind/page filtering. Unsupported machine directories retain declarations with unavailable/null counts, not an empty decoded table. Overlap, malformed versions/flags, missing/mismatched parents, unmapped data and trailing bytes remain explicit. A range is a metadata candidate, not full function discovery or runtime unwind proof; codes and handlers are not evaluated. Whole source hashing streams. Separate caller budgets admit source size, positional reads, entries, typed table state and expanded returned-entry JSON. No native engine, target execution, network or host-library lookup.",
    inputSchema: inspectPeUnwindRangesInputSchema,
    outputSchema: evidenceResultOf(peUnwindRangesSchema),
    examples: [
      {
        title: "Inspect x64 unwind declarations",
        input: { path: "/artifacts/program.exe" },
      },
    ],
  },
  {
    name: "inspect_pe_overlay",
    ...toolContractMetadata("inspect_pe_overlay"),
    kind: "native-provider",
    description:
      "Inspect declared PE32/PE32+ image end and appended source bytes in one explicit stable local file, without loading or executing it. Every section contributes to the boundary independently of the returned section page. Returns original file ranges, hashes for ordinary appended spans, first-4096-byte entropy samples and bounded leading signature hints. A directory-admitted certificate table is separated only when wholly within the appended span; malformed or straddling declarations remain explicit. Certificate records, Authenticode integrity/trust, packers and embedded object validity are not verified. Section slack is not an overlay. Source identity and range hashes stream; max_file_bytes admits total source size, section_offset/section_limit select rows (zero counts only). All declared sections are scanned. File coordinates are exact safe integers; dword fields do not impose a 4 GiB container ceiling. No active binary, network or external engine is required.",
    inputSchema: inspectPeOverlayInputSchema,
    outputSchema: evidenceResultOf(peOverlaySchema),
    examples: [
      {
        title: "Inspect appended PE source bytes",
        input: { path: "/artifacts/program.exe" },
      },
    ],
  },
  {
    name: "inspect_macho_function_starts",
    ...toolContractMetadata("inspect_macho_function_starts"),
    kind: "native-provider",
    description:
      "Read LC_FUNCTION_STARTS and LC_DATA_IN_CODE declarations from an explicit stable local thin Mach-O or selected universal slice, without an engine or execution. Returns paged linker-recorded starts, encoded delta/source ranges, ARM32 Thumb tags, inline-data kinds/locations and greatest-valid-decoded-preceding-start candidates. Candidates do not establish function extent or runtime ownership. Counts and issue coverage scan all admitted entries independently of the page; malformed tails, duplicate commands, disputed bases and partial decoding remain explicit. Unknown encodings after a stopped decode are not absence. Select architecture or original slice_index for a universal file; repeated CPU families require an index. Source identity streams in full; separate caller budgets admit source size, positional parse reads, structures, metadata, entries and output. FAT64 container coordinates may exceed 4 GiB; uint32 link-edit fields do not cap the container. Post-hash failures preserve only source facts unless a complete report was validated before failed cleanup. No active binary, lookup or external tools required.",
    inputSchema: inspectMachoFunctionStartsInputSchema,
    outputSchema: evidenceResultOf(machoFunctionStartsSchema),
    examples: [
      {
        title: "Inspect serialized linker starts without executing code",
        input: { path: "/artifacts/program" },
      },
    ],
  },
  {
    name: "inspect_kernel_build_config",
    ...toolContractMetadata("inspect_kernel_build_config"),
    kind: "native-provider",
    description:
      "Inspect an explicit stable local kernel image or configs module for a heuristic Linux version banner and marker-framed IKCFG gzip configuration. Hashes the whole admitted source with streaming reads; kernel bytes are never executed or booted. Validates gzip header/CRC/ISIZE and immediate closing marker before accepting strict UTF8 config syntax. Preserves duplicate options, exact numeric lexemes and paged exact-name selection. Raw file coordinates and inflated bzImage-payload coordinates remain distinct, with stored-member and inflated-payload identity. Only gzip inside a qualified x86 setup-header payload is inflated; other whole-file/payload codecs remain explicit unsupported observations. First accepted candidate selection does not prove a running configuration, genuine kernel or bootability. Caller controls bound source, stored gzip, per-config/payload inflation, candidate count, cumulative config work, decoded text/rows, banner retention and result page. Skipped earlier or oversized banner candidates retain partial/unknown coverage. search_space_bytes describes the admitted region, not physical I/O or exhaustive scanning. Parse/admission failures after a stable hash retain source-only partial Evidence; completed reports survive unconfirmed descriptor cleanup with qualified errors. No active binary, network, shell utility or installation is required. Omitted delivery remains complete inline; paging is explicit.",
    inputSchema: inspectKernelBuildConfigInputSchema,
    outputSchema: evidenceResultOf(kernelBuildConfigSchema),
    examples: [
      {
        title: "Inspect embedded build declarations",
        input: { path: "/artifacts/vmlinux" },
      },
      {
        title: "Select one option",
        input: { path: "/artifacts/vmlinux", name: "CONFIG_IKCONFIG" },
      },
    ],
  },
  {
    name: "inspect_kernel_module",
    ...toolContractMetadata("inspect_kernel_module"),
    kind: "native-provider",
    description:
      "Inspect classic Linux module metadata in an explicit stable local ELF32/ELF64 ET_REL without an engine, target execution or kernel loading. Preserves file-order duplicate .modinfo keys, classic 64-byte __versions CRC/name records, relevant section declarations with exact source ranges/hashes/flags, opaque this_module/export/init/exit facts, and appended signature framing/hash. File-order section selection is an inventory rule, not a Linux loader emulation. Duplicates, missing names, malformed/compressed/unbacked sections, omitted key/value text and extended version declarations retain partial coverage. Latin1 is a byte-preserving projection; original text encoding is unknown. A named section or ET_REL type does not establish a genuine/loadable module. Signature framing does not validate DER, cryptography or trust. gzip/xz/zstd magic yields unsupported container observations without decompression. Non-ET_REL ELF is not applicable. Caller budgets separately bound source bytes, section records, entries, expanded representation and retained key/value/raw bytes. Post-read failures retain source-only partial Evidence, not an empty inventory. No active binary, network or external tools required.",
    inputSchema: inspectKernelModuleInputSchema,
    outputSchema: evidenceResultOf(kernelModuleSchema),
    examples: [
      {
        title: "Inspect module declarations without loading it",
        input: { path: "/artifacts/driver.ko" },
      },
    ],
  },
  {
    name: "inspect_elf_unwind_ranges",
    ...toolContractMetadata("inspect_elf_unwind_ranges"),
    kind: "native-provider",
    description:
      "Inspect serialized .eh_frame/.eh_frame_hdr declarations in an explicit stable local ELF32/ELF64 without executing code, following indirect pointers or opening an engine. Returns paged conditional FDE ranges with exact pointer operands/bases, width wrapping, CIE1/3 metadata, CFA byte ranges/hashes, exact-start symbol candidates and source record provenance. All admitted records are scanned before paging; the page returns only its referenced CIEs. Preserves named/PT aliases and unknown/compressed/truncated/duplicate declarations. Header agreement requires sorted search rows, matching counts/starts, distinct FDE identities and the same frame pointer. Header-only frames use an explicit load window, terminator or qualified index bound. Missing/conflicting bases remain unresolved; relocations in ET_REL are not applied. .debug_frame/ARM EHABI/SFrame and CFA/LSDA semantics remain undecoded; ranges do not prove complete function discovery or runtime unwind behavior. Caller budgets separately admit file bytes, CIE and FDE attempts, all records, symbol slots, header rows, dynamic rows and expanded representation. Failures after a stable read retain source-only partial Evidence, not an empty inventory. No active binary, network or external tool is required.",
    inputSchema: inspectElfUnwindRangesInputSchema,
    outputSchema: evidenceResultOf(elfUnwindRangesSchema),
    examples: [
      {
        title: "Inspect unwind range declarations",
        input: { path: "/artifacts/program" },
      },
      {
        title: "Read a second range page",
        input: { path: "/artifacts/program", offset: 256, limit: 256 },
      },
    ],
  },
  {
    name: "inspect_elf_dependencies",
    ...toolContractMetadata("inspect_elf_dependencies"),
    kind: "native-provider",
    description:
      "Inspect load-time dependency declarations in an explicit stable local ELF32/ELF64 ET_EXEC/ET_DYN without a loader, ldd, engine, library lookup or execution. Preserves ordered duplicate DT_NEEDED, SONAME, RPATH/RUNPATH raw spelling/empty components/tokens, interpreter declarations, full-width flags, unknown dynamic rows, GNU version requirements/definitions and versioned undefined symbol imports. DT pointers select tables; sections alone never establish load-time metadata. Exact integer mapping retains conflicting, compressed or unavailable tables as partial with source ranges. Version maxima and GNU hash bounds are qualified derivations, not compatibility or library availability claims. Caller budgets separately bound complete source bytes, dynamic rows, NEEDED rows, version records including auxiliaries, all scanned symbols, retained imports, hash work and expanded representation. Raising limits increases memory/output, not transport capacity. Parse/admission failures after a stable read retain source-read-only partial Evidence, not an empty dependency inventory. No active binary or external tool is required.",
    inputSchema: inspectElfDependenciesInputSchema,
    outputSchema: evidenceResultOf(elfDependenciesSchema),
    examples: [
      {
        title: "Inspect declared dynamic dependencies",
        input: { path: "/artifacts/program" },
      },
    ],
  },
  {
    name: "inspect_elf_debug_link",
    ...toolContractMetadata("inspect_elf_debug_link"),
    kind: "native-provider",
    description:
      "Inspect an explicit stable local ELF32/ELF64 image's separate-debug declarations and optionally compare one caller-selected candidate without executing either or opening an engine. Preserves .gnu_debuglink/.gnu_debugaltlink/.gnu_debugdata sections, raw ranges/hash/name bytes, qualified GNU build-ID notes, aliases, conflicts and unknowns. Derives conventional same-directory/.debug/global/build-ID strings but never opens them, searches files or fetches URLs. A candidate is read only from explicit candidate_path, fully hashed and CRC32 checked; its named debug_info/symtab presence does not validate DWARF or symbol usability. Both comparable identity matches yield matches; one match with the other unavailable yields partial_match, any mismatch does_not_match, neither cannot_verify. Empty or unqualified IDs never establish absence. XZ magic is not decompression. Caller max_file_bytes and max_candidate_file_bytes independently bound fully retained reads; max_entries bounds note occurrences per file; shared max_decoded_bytes admits expanded fields/names/paths. Candidate read/budget failures retain completed image-only partial Evidence with the typed failure. Raising budgets does not change transport capacity. No active binary, network or external tool is required.",
    inputSchema: inspectElfDebugLinkInputSchema,
    outputSchema: evidenceResultOf(elfDebugLinkSchema),
    examples: [
      {
        title: "Inspect separate-debug declarations",
        input: { path: "/artifacts/program" },
      },
      {
        title: "Compare an explicitly chosen debug file",
        input: {
          path: "/artifacts/program",
          candidate_path: "/artifacts/program.debug",
        },
      },
    ],
  },
  {
    name: "inspect_elf_notes",
    ...toolContractMetadata("inspect_elf_notes"),
    kind: "native-provider",
    description:
      "Inspect an explicit stable local ELF32/ELF64 file's PT_NOTE and SHT_NOTE declarations without executing it or opening an engine. Preserves source ranges, raw owner bytes, descriptor SHA-256/full hex up to64bytes, distinct table aliases and complete occurrence coverage. Decodes qualified GNU build-id/ABI/gold, Android identification and Linux x86 CORE process/mapping/signal/auxv layouts; other CORE ABI profiles remain opaque with raw provenance. Extended table numbering is inspected. Compressed note/name sections, unknown alignment or non-identical overlapping record interpretations refuse unqualified decoding. Caller max_file_bytes, max_entries and max_decoded_bytes admit retained source, occurrences and expanded representation before allocation; increasing budgets does not raise transport capacity. No external debug file lookup or runtime-state inference; no active binary or external tool is required.",
    inputSchema: inspectElfNotesInputSchema,
    outputSchema: evidenceResultOf(elfNotesSchema),
    examples: [
      {
        title: "Inspect ELF build and ABI declarations",
        input: { path: "/artifacts/program" },
      },
    ],
  },
  {
    name: "inspect_byte_entropy",
    ...toolContractMetadata("inspect_byte_entropy"),
    kind: "native-provider",
    description:
      "Inspect Shannon byte entropy for an explicit local file without executing it or using external tools. Reads the entire stable file for SHA-256 and file_entropy even with an offset/length window. Blocks start at the selected offset; rounded four-decimal values classify adjacent high (>=7.2) and low (<=1.0) runs. Block resolution is an exact power of two from 256 to 65536, default4096. max_blocks is a caller-adjustable retained-row budget, checked before reading bytes; increasing it increases memory/output, not transport capacity. Shorten length, enlarge block_size or request summary when full delivery is too large. Summary retains complete Evidence and returns counts and ten longest runs; get_evidence_bundle/export_evidence_bundle preserve the full series. Entropy cannot identify encryption, compression or runtime behavior. Empty input has entropy0 by convention. No active binary or engine is required.",
    inputSchema: inspectByteEntropyInputSchema.extend({
      detail: analysisDetailSchema,
    }),
    outputSchema: analysisDetailOutputSchemaOf(byteEntropySchema),
    examples: [
      {
        title: "Profile local firmware bytes",
        input: { path: "/artifacts/firmware.bin" },
      },
      {
        title: "Summarize a selected byte window",
        input: {
          path: "/artifacts/program",
          offset: 4096,
          length: 65536,
          detail: "summary",
        },
      },
    ],
  },
  {
    name: "inspect_devicetree",
    ...toolContractMetadata("inspect_devicetree"),
    kind: "native-provider",
    description:
      "Inspect a stable local flattened devicetree (FDT v16/v17) without executing firmware or controlling hardware. Preserves complete property bytes, source offsets, reservations, carrier trailing bytes and explicitly derived string/cell/reg candidates. Uses immediate-parent cell sizing and conservative phandle resolution with unresolved/ambiguous states. Caller budgets admit file, structure and decoded representation before expansion. Complete detail returns full Evidence; summary requires retained Evidence and supports inspect_analysis_view devicetree pages, including selected property bytes and values. Binding semantics, overlays, address translation and actual hardware state remain unknown. No active target or external engine is required.",
    inputSchema: inspectDevicetreeRequestSchema,
    outputSchema: analysisDetailOutputSchemaOf(devicetreeSchema),
    examples: [
      {
        title: "Inspect a local device description",
        input: { path: "/artifacts/board.dtb" },
      },
    ],
  },
  {
    name: "inspect_native_table_dispatch",
    ...toolContractMetadata("inspect_native_table_dispatch"),
    kind: "native-provider",
    description:
      "Derive table targets for explicit caller-selected indices from a stable local arm64 Mach-O, without executing it or changing a program database. Recognizes a restricted straight-line 16-bit mask / unsigned-halfword / scaled-target branch prefix; unsupported instructions stop with source evidence. Returns exact instruction/entry bytes, file offsets, artifact hash and conditional targets. Optional call_address checks an adjacent literal preparation and exact direct BL to the selected entry; known direct bypasses withhold the invocation mapping, indirect calls remain unresolved. No Swift type domain, exhaustive table extent, function ownership, case meaning or runtime reachability is inferred. Selected indices are observations, not an enum bound. No active target or disassembler required; arm64e/PAC is unsupported.",
    inputSchema: inspectNativeTableDispatchInputSchema,
    outputSchema: evidenceResultOf(nativeTableDispatchSchema),
    examples: [
      {
        title: "Inspect explicit table indices",
        input: {
          path: "/artifacts/program",
          entry_address: "0x100001000",
          indices: [0, 1],
        },
      },
    ],
  },
  {
    name: "search_chromium_resources",
    ...toolContractMetadata("search_chromium_resources"),
    kind: "native-provider",
    description:
      "Search decoded Chromium DataPack v4/v5 resource bytes for a case-sensitive literal without executing resources or launching a browser. Query encoding encodes the needle only; binary payloads remain candidates. Returns the first occurrence per matching canonical payload, exact decoded byte ranges/hashes, original stored ranges, all alias identities, and optional lossless text ranges. Validates the index once and decodes each admitted canonical resource once. Bounded canonical windows, per-resource/aggregate decode budgets, explicit skips and a stable next cursor preserve partial coverage. Use expected_sha256 when resuming. No original filename, MIME type or runtime use is inferred. Cancellation returns a typed error; no active target or external engine is required.",
    inputSchema: searchChromiumResourcesInputSchema,
    outputSchema: evidenceResultOf(chromiumResourceSearchSchema),
    examples: [
      {
        title: "Find candidate resources containing a literal",
        input: { path: "/artifacts/resources.pak", query: "content.js" },
      },
    ],
  },
  {
    name: "inspect_chromium_resources",
    ...toolContractMetadata("inspect_chromium_resources"),
    kind: "native-provider",
    description:
      "Inspect a stable local Chromium DataPack v4/v5 (.pak) without launching a browser. Validates the complete bounded numeric index and direct aliases, then returns an ID-ordered page with original table/payload offsets, stored-byte SHA-256 and compression candidates. Select resource_id for complete bounded stored or decoded bytes, decoded SHA-256 and an optional text preview. Gzip and Chromium-envelope Brotli are decoded only for that selected ID; decode:false preserves stored bytes. No filenames/MIME types are invented, resources are never executed, and outer gzip packs are unsupported. Padding/sentinel/unclaimed ranges are preserved. Large complete Evidence uses retained export; no active target, engine or installation is required.",
    inputSchema: inspectChromiumResourcesInputSchema,
    outputSchema: evidenceResultOf(chromiumResourcesSchema),
    examples: [
      {
        title: "Inventory a Chromium resource pack",
        input: { path: "/artifacts/resources.pak" },
      },
      {
        title: "Read one original resource ID",
        input: { path: "/artifacts/resources.pak", resource_id: 100 },
      },
    ],
  },
  {
    name: "emulate_function",
    ...toolContractMetadata("emulate_function"),
    kind: "native-provider",
    description:
      "Evaluate one concrete function state in a bounded CPU emulator, without launching the selected artifact or invoking host OS services. Supply an absolute original artifact path, arm64/x86_64 entry address, explicit file-offset code mappings, initial canonical registers, fully initialized memory and selected memory observations. Returns effective initial/final registers including SIMD bit patterns, selected memory changes, instruction-entry coverage and an explicit stop reason. Stops before external calls or the outer return and at missing/protected memory, unsupported runtime instructions and instruction/time/coverage limits. No automatic loader, relocation, ABI stack, runtime, TLS, imported-call stubs or argument inference; unspecified registers are modeled as zero with effective values recorded. Evidence is derived conditional replay and preserves artifact/engine hashes and assumptions, not observed app behavior. Initial macOS/Linux profile requires caller-supplied REA_UNICORN_PYTHON with Unicorn 2.1.2 and Capstone 5.0.6; no installation is performed.",
    inputSchema: emulateFunctionInputSchema,
    outputSchema: evidenceResultOf(functionEmulationSchema),
    examples: [
      {
        title: "Evaluate an explicitly mapped arm64 function",
        input: {
          path: "/artifacts/program",
          architecture: "arm64",
          entry_address: "0x1000",
          code_regions: [{ address: "0x1000", file_offset: 4096, size: 16 }],
          initial_registers: { x0: "0x2", x1: "0x3" },
        },
      },
    ],
  },
  {
    name: "inspect_pe_resources",
    ...toolContractMetadata("inspect_pe_resources"),
    kind: "native-provider",
    description:
      "Inspect one explicit local PE32/PE32+ image's complete bounded type/name/language resource tree without executing it or opening a disassembler. Returns numeric IDs versus original UTF-16 names, directory/data-entry file locations, payload RVA/file ranges, complete SHA-256 hashes and static RT_GROUP_ICON image-resource candidates. Language fallback, image decoding and actual shell/window loading remain unobserved. Reads a stable regular file; malformed or ambiguous mappings, non-identical overlapping ranges and exhausted budgets return no partial success. Portable on supported Node hosts; no Windows SDK or engine installation required.",
    inputSchema: inspectPeResourcesInputSchema,
    outputSchema: evidenceResultOf(peResourcesSchema),
    examples: [
      {
        title: "Inspect PE resource identities and icon relationships",
        input: { path: "/artifacts/application.exe" },
      },
    ],
  },
  {
    name: "inspect_binary_layout",
    ...toolContractMetadata("inspect_binary_layout"),
    kind: "native-provider",
    description:
      "Inspect an explicit local binary without launching it as a host process. Returns file-backed section/segment ranges, linked addresses, original symbol/REL/RELA table identities, complete encoded RELR tables and upstream-derived offsets with unknown per-word locations/addends, raw name bytes, dependency/interpreter names and static mitigation inferences inline with artifact SHA-256 Evidence. Initial profile: ELF64 x86-64 little-endian EXEC/DYN/REL on Linux x64 via caller-supplied Python with unchanged pwntools 4.15.0, pyelftools 0.33 and Unicorn 2.1.2. Runtime addresses/library paths, overall relocation inventory completeness and complete derived GOT/PLT coverage remain unknown. Zero executable entry values mean absence; relocatable entries are not applicable. Upstream can emulate PLT instructions with Unicorn for derived static maps. Uses bounded complete output and owned temporary files/processes; malformed, unsupported or oversized objects return no partial success. Select detail summary to retain the complete layout Evidence in this session and receive only its summary view, then inspect sections, symbols, mitigations or linkage with inspect_analysis_view.",
    inputSchema: inspectBinaryLayoutRequestSchema,
    outputSchema: analysisDetailOutputSchemaOf(binaryLayoutSchema),
    examples: [
      {
        title: "Inspect ELF linked and file layout",
        input: { path: "/artifacts/application.elf" },
      },
      {
        title: "Retain the complete layout and return its summary view",
        input: { path: "/artifacts/application.elf", detail: "summary" },
      },
    ],
  },
  {
    name: "inspect_recorded_crash",
    ...toolContractMetadata("inspect_recorded_crash"),
    kind: "native-provider",
    description:
      "Inspect a supplied Linux ELF64 amd64 little-endian core without launching its target or attaching to any live PID. Returns all recorded segments, raw note owners/descriptors and source ranges, every Linux CORE PRSTATUS thread/register and SIGINFO fields inline with SHA-256 Evidence. Historical PID is recorded metadata; current process/file identity, note coverage and signal-thread associations stay unknown. Optionally add derived core-only GDB/pwndbg mapping candidates through explicit BYO configuration; zero map flags mean unknown permissions. Uses the same stable snapshot for both stages, bounded complete output and owned cleanup. Initial Linux x64 profile: unchanged pwntools 4.15.0/pyelftools 0.33/Unicorn 2.1.2; optional unchanged pwndbg 2026.09.15. No implicit executable/library pairing, GDB command language, host configuration changes or dependency installation.",
    inputSchema: inspectRecordedCrashInputSchema,
    outputSchema: evidenceResultOf(recordedCrashSchema),
    examples: [
      {
        title: "Inspect recorded registers and signal evidence",
        input: { path: "/artifacts/crash.core" },
      },
      {
        title: "Add core-only debugger mapping candidates",
        input: {
          path: "/artifacts/crash.core",
          include_debugger_context: true,
        },
      },
    ],
  },
] as const satisfies readonly ToolContract[];
