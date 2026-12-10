import type {
  CapabilityDescriptor,
  ProviderIdentity,
} from "../application/AnalysisProvider.js";
import {
  hasWindowsNativeAuthority,
  windowsNativeAuthorityUnavailableReason,
} from "../process/WindowsAuthority.js";
import { GHIDRA_FUNCTION_OPERATIONS } from "./GhidraFunctionValues.js";
import { GHIDRA_INVENTORY_OPERATIONS } from "./GhidraInventoryValues.js";
import { GHIDRA_MUTATING_OPERATIONS } from "./GhidraSessionValues.js";

/** Public identity committed by every Ghidra-backed observation. */
export const GHIDRA_PROVIDER_IDENTITY: ProviderIdentity = Object.freeze({
  id: "ghidra",
  name: "Ghidra",
  version: null,
});

/** Analyst operations implemented by the Ghidra inventory and function adapters. */
export const GHIDRA_OPERATIONS = Object.freeze([
  ...GHIDRA_INVENTORY_OPERATIONS,
  ...GHIDRA_FUNCTION_OPERATIONS,
]);

/** Health limitations shared by every Ghidra-backed capability. */
export const healthLimitations = Object.freeze([
  "The default profile requires Ghidra to report default auto-analysis complete; an explicitly bounded profile can admit a stable partial Program after its configured deadline. Every observation reports the measured analysis outcome.",
  "The imported Program and temporary project are ephemeral and deleted on close. Annotation and type-definition operations edit session database metadata; original executable bytes are never written.",
  "Cancelling an active Ghidra request terminates its ephemeral database and discards session metadata edits. The selected target remains open; the next provider query imports the original artifact again.",
]);
export const checkpointLimitations = Object.freeze([
  ...healthLimitations.slice(0, 1),
  "Owned Ghidra checkpoints save the initial Program and every acknowledged metadata edit. Restores use a verified private copy without rerunning auto-analysis, and preserve the original timeout and seed identity. Original executable bytes are never written.",
  "After retirement, reopen the target to resolve its saved generation; an old profile cannot silently restart from changed state. Publisher locks are not reclaimed automatically after owner crashes.",
]);
export const projectLimitations = Object.freeze([
  "Only a content-verified private copy of the selected Ghidra project is opened; its original files are never passed to Ghidra or saved by REA+.",
  "Original project auto-analysis completeness and import settings are unknown. Auto-analysis and import-time overrides are not applied; local bridge preparation runs on the private copy.",
  "Saved seed reports are historical project metadata, not seeds applied by this session. Mutating analyst operations are unavailable and the private copy is deleted on close.",
]);

/** Additional limitations applied to the experimental Windows x64 P0 boundary. */
export const windowsP0Limitations = Object.freeze([
  "Windows Ghidra P0 accepts approved native x86 and x86-64 PE applications and DLLs; managed, hostile, sensitive, and mutable-path targets are unsupported.",
  "The Windows bridge uses authenticated IPv4 loopback because Node path-based IPC does not expose Java AF_UNIX sockets; the endpoint file contains no bearer token.",
  "Windows sessions require the matching packaged Windows x64 native addon, local NTFS targets and runtimes, and Windows 10 or later. Native handles enforce path admission, private DACLs, and Job Object ownership automatically.",
]);

const stringInventoryLimitation =
  "Only Ghidra-defined string Data is observed; packed or undefined string bytes may be absent. Completeness applies to that inventory, and an empty search does not establish that text is absent from the artifact. If an address is known, use read_bytes and xrefs to inspect bytes and references.";

const searchLimitation =
  "Regex mode uses Java Pattern semantics. Matcher or compiler stack exhaustion returns a resource constraint without closing the session; literal mode avoids regex recursion and returns complete matching values.";

/** Limitation text for one admitted operation, including the common base. */
export const limitationsFor = (
  operation: string,
  existingProject = false,
  checkpoint = false,
): readonly string[] => {
  const common = [
    ...(existingProject
      ? projectLimitations
      : checkpoint
        ? checkpointLimitations
        : healthLimitations),
    "Default-space addresses use lowercase 0x-prefixed hexadecimal; other address spaces use <percent-encoded-space>:0x<hex>.",
  ];
  switch (operation) {
    case "define_native_data_types":
      return [
        ...common,
        "Definitions are caller assumptions stored under /rea_caller_defined, not recovered source authority. The whole call rolls back on conflict, unsupported or reinterpreted C, parse failure, readback mismatch or cancellation. Pure unrepresented qualifiers are reported with source coordinates. Definitions do not apply types to data or change function signatures.",
        "Ghidra's C parser cannot be interrupted in-process. declarations_max_utf16 is a per-call resource guard (default 4096, maximum 8192 UTF-16 units); resolved type chains above 256 levels are refused before storage. Request cancellation still retires the owned provider process.",
        checkpoint
          ? "Persistence is acknowledged only after atomic checkpoint publication. A publication failure can leave an in-memory edit whose persistence is unconfirmed."
          : "Definitions invalidate immutable analysis snapshots and are discarded on close.",
      ];
    case "annotate_native_function":
      return [
        ...common,
        "Names use Ghidra USER_DEFINED source. Name writes accept a leaf name or a fully qualified name within the existing namespace; readback uses the fully qualified name and can be reused without adding namespace prefixes. Edits retain the current namespace; other namespace-like text remains literal leaf-name text. Regular comments map to PRE and inline comments to EOL at the exact function entry. Changes commit together after readback and refreshed analysis. Readback or refreshed-analysis failure rolls back the metadata transaction.",
        "Annotation text rejects NUL and unpaired Unicode surrogates before mutation, with the field and UTF-16 index in the error. Supported Unicode and line endings are preserved.",
        checkpoint
          ? "Metadata edits invalidate immutable analysis snapshots. Persistence is acknowledged only after atomic checkpoint publication; export or publication failure can leave an in-memory edit whose persistence is unconfirmed."
          : "Metadata edits invalidate immutable analysis snapshots and are discarded on close. CLI returns the updated dossier before session cleanup; this is not a saved Ghidra project.",
      ];
    case "set_address_name":
    case "set_addresses_names":
      return [
        ...common,
        "Names use Ghidra USER_DEFINED source. A local function entry renames that function; any other mapped address receives a new or renamed primary label. Existing symbols retain their namespace and accept leaf names or qualified names within that namespace; qualified readback can be reused without adding namespace prefixes. Readback compares the primary symbol name.",
        "set_addresses_names applies each address in its own transaction and reports per-address success; invalid names, unmapped addresses, and readback mismatches roll back only that address.",
        checkpoint
          ? "Metadata edits invalidate immutable analysis snapshots. Successful per-address edits are checkpointed before the batch response is acknowledged."
          : "Metadata edits invalidate immutable analysis snapshots and are discarded on close; this is not a saved Ghidra project.",
      ];
    case "inspect_native_load_image":
      return [
        ...common,
        "Independent verification supports DOS MZ and explicitly selected COM, including measured COM entry context. Measured source mappings use inclusive end addresses and complete region digests; no target execution or project mutation occurs.",
      ];
    case "search_instructions":
      return [
        ...common,
        "Searches existing Listing instruction starts in the selected AddressSet, not unlisted bytes or runtime execution. All criteria match one instruction; text and scalar may match different operands. Scalar operands include displacements and exclude address objects. Coverage and instruction budget are page-local; ranges describe the complete selected scope. Cursors bind target, profile, query, scope, document and Program modification generation. An unchanged retry cannot repair a cursor mismatch.",
      ];
    case "search_bytes":
      return [
        ...common,
        "Byte search requires byte-addressed memory and observes initialized analyzed memory, including loader fixups; matches do not establish string identity or runtime use. Bounds are inclusive. Default searches omit unloaded blocks and loaded overlays, listed separately; explicit bounds select one address space. Uninitialized blocks are never searched. Matches may cross adjacent eligible initialized blocks; gaps end a range. A file offset describes only the start byte. Coverage is page-local and may overlap lookahead on continuation. Cursors bind the target, full analysis profile, canonical pattern/mask, bounds, document and Program modification generation; a mismatch does not identify which component differs.",
      ];
    case "read_bytes":
      return [
        ...common,
        "Bytes reflect Ghidra's initialized memory, including loader fixups. Reads stop at an unmapped or uninitialized byte and report completeness explicitly.",
      ];
    case "address_to_file_offset":
      return [
        ...common,
        "Offsets come from Ghidra source-byte mappings, not virtual-address arithmetic. Uninitialized memory, missing mappings and ambiguous mappings fail explicitly.",
      ];
    case "list_documents":
      return [
        ...common,
        "A headless Ghidra session contains exactly one imported Program, unlike Hopper's multi-document GUI session.",
      ];
    case "list_names":
      return [
        ...common,
        "The symbol inventory includes memory and external symbols, including dynamic symbols, but excludes variable and no-address namespace records.",
      ];
    case "list_procedures":
    case "procedure_address":
      return [
        ...common,
        "External functions and local thunks are distinct; procedure metadata identifies both and preserves a thunk target when Ghidra resolves one.",
      ];
    case "list_strings":
      return [
        ...common,
        stringInventoryLimitation,
        "Charset is reported, while a non-missing terminator cannot distinguish a present terminator from a fixed or Pascal layout.",
      ];
    case "resolve_containing_procedure":
      return [
        ...common,
        "An exact external entry resolves to its observed function identity even when its body is empty. This does not establish mapped executable bytes or containment of nearby external addresses.",
      ];
    case "list_segments":
      return [
        ...common,
        "Memory-block end addresses are exclusive; permissions come from Ghidra MemoryBlock flags rather than inference from section names.",
      ];
    case "search_procedures":
      return [...common, searchLimitation];
    case "search_strings":
      return [...common, stringInventoryLimitation, searchLimitation];
    case "procedure_pseudo_code":
      return [
        ...common,
        "Pseudocode is Ghidra decompiler output, not original source and not text-equivalent to Hopper output.",
        "External functions and functions without an analyzable body return null; other decompiler failures remain explicit.",
      ];
    case "read_function_instructions":
      return [
        ...common,
        "This fast path reads only the requested function and does not invoke the decompiler or whole-program string/name inventories.",
        "Instruction text is Ghidra-specific and does not claim textual equivalence with Hopper output.",
      ];
    case "procedure_assembly":
      return [
        ...common,
        "Assembly is Ghidra Listing text and does not claim textual equivalence with Hopper output.",
      ];
    case "procedure_callers":
    case "procedure_callees":
      return [
        ...common,
        "Only resolved Ghidra call references are returned; unresolved computed or indirect calls remain unknown, while function classifications distinguish thunks and externals.",
      ];
    case "xrefs":
      return [
        ...common,
        "The direct address list projects exact Ghidra references to one address but does not expose their kinds; procedure_references and analyze_function preserve available kind metadata.",
        "Synthetic Ghidra entry-point references without actionable memory sources are omitted.",
      ];
    case "procedure_references":
      return [
        ...common,
        "References cover the complete Ghidra function-body AddressSet and exact entry, including instruction-interior destinations and embedded-data sources; an enclosing address span does not establish function ownership.",
        "Reference kinds are direct Ghidra ReferenceManager observations; unresolved computed flows without a target are absent and remain unknown.",
        "Synthetic Ghidra entry-point references without actionable memory sources are omitted.",
      ];
    case "analyze_function":
      return [
        ...common,
        "References cover the complete Ghidra function-body AddressSet and exact entry. Dossier incoming edges omit sources owned by that function; procedure_references also retains those internal edges.",
        "The dossier combines Ghidra FunctionManager, Listing, ReferenceManager, BasicBlockModel, and decompiler observations; provider-specific pseudocode and assembly are not cross-provider text invariants.",
        "Resolved reference metadata identifies computed, indirect, external, call, jump, and data edges; unresolved targetless flows remain unknown, and function classifications distinguish thunks and externals.",
        "Synthetic Ghidra entry-point references without actionable memory sources are omitted.",
        "The Java bridge serializes one function request per Program and lets each decompilation run until it completes or the caller cancels.",
      ];
    default:
      return common;
  }
};

/** Provider-neutral capabilities advertised by every non-Windows Ghidra session. */
export const CAPABILITIES: readonly CapabilityDescriptor[] = Object.freeze(
  GHIDRA_OPERATIONS.map((operation) => {
    return Object.freeze({
      provider: GHIDRA_PROVIDER_IDENTITY,
      operation,
      available: true,
      reason: null,
      // Project writes are private import machinery. Analysis reads are bound
      // to the artifact/profile; session annotations disable snapshot replay.
      // Search cursors additionally bind live Program generations and must be revalidated.
      ...(GHIDRA_MUTATING_OPERATIONS.has(operation) ||
      operation === "list_documents"
        ? {}
        : {
            cachePolicy:
              operation === "search_bytes" ||
              operation === "search_instructions"
                ? ("live" as const)
                : ("snapshot" as const),
          }),
      effects: Object.freeze({
        mutatesArtifact: GHIDRA_MUTATING_OPERATIONS.has(operation),
        launchesProcess: true,
        mayShowUi: false,
        mayAccessNetwork: false,
        mayWriteFilesystem: true,
        changesPermissions: false,
        requiresRoot: false,
      }),
      limitations: Object.freeze(limitationsFor(operation)),
    });
  }),
);

/** Capabilities advertised for the experimental Windows x64 P0 boundary. */
export const windowsP0Capabilities = (): readonly CapabilityDescriptor[] => {
  const available = hasWindowsNativeAuthority("win32");
  return Object.freeze(
    CAPABILITIES.map((capability): CapabilityDescriptor => {
      const limitations = Object.freeze([
        ...capability.limitations,
        ...windowsP0Limitations,
      ]);
      if (capability.effects.mutatesArtifact)
        return Object.freeze({
          ...capability,
          available: false,
          reason: "Windows Ghidra P0 does not admit database mutation.",
          availabilityCode: "unsupported_host",
          limitations,
        });
      return available
        ? Object.freeze({ ...capability, limitations })
        : Object.freeze({
            ...capability,
            available: false,
            reason: windowsNativeAuthorityUnavailableReason("win32"),
            availabilityCode: "unsupported_host",
            limitations,
          });
    }),
  );
};
