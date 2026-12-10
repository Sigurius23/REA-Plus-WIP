import type { AnalysisOperation } from "./AnalysisProvider.js";
import {
  createAnalysisProfile,
  type AnalysisProfileCommitment,
} from "../domain/analysisProfile.js";

/** Offline serialized x64 exception metadata. */
export const PE_UNWIND_RANGES_PROVIDER = {
  id: "pe-unwind-ranges-reader",
  name: "REA+ PE unwind ranges reader",
  version: "1",
} as const;

/** Declared PE raw extents and appended source bytes. */
export const PE_OVERLAY_PROVIDER = {
  id: "pe-overlay-reader",
  name: "REA+ PE overlay reader",
  version: "1",
} as const;

/** Offline serialized Mach-O linker declarations. */
export const MACHO_FUNCTION_STARTS_PROVIDER = {
  id: "macho-function-starts-reader",
  name: "REA+ Mach-O function-starts reader",
  version: "1",
} as const;

/** Provider identity shared by execution Evidence and the public catalog. */
export const PROJECT_SCOPE_PROVIDER = {
  id: "project-scope-calculator",
  name: "REA+ project scope calculator",
  version: "1",
} as const;

/** Provider identity shared by execution Evidence and the public catalog. */
export const ELF_NOTES_PROVIDER = {
  id: "elf-note-reader",
  name: "REA+ ELF note reader",
  version: "1",
} as const;

/** Provider identity for serialized EH function-range declarations. */
export const ELF_UNWIND_RANGES_PROVIDER = {
  id: "elf-unwind-reader",
  name: "REA+ ELF unwind reader",
  version: "1",
} as const;

/** Provider identity for explicit-file load-time dependency declarations. */
export const ELF_DEPENDENCIES_PROVIDER = {
  id: "elf-dependency-reader",
  name: "REA+ ELF dependency reader",
  version: "1",
} as const;

/** Provider identity for declarations and explicitly selected debug-file checks. */
export const ELF_DEBUG_LINK_PROVIDER = {
  id: "elf-debug-link-reader",
  name: "REA+ ELF debug-link reader",
  version: "1",
} as const;

/** Provider identity shared by execution Evidence and the public catalog. */
export const BYTE_ENTROPY_PROVIDER = {
  id: "byte-entropy-reader",
  name: "REA+ byte entropy reader",
  version: "1",
} as const;

/** Provider identity shared by execution Evidence and the public catalog. */
export const DEVICETREE_PROVIDER = {
  id: "devicetree-reader",
  name: "REA+ devicetree reader",
  version: "1",
} as const;

/** Provider identity shared by execution Evidence and the public catalog. */
export const CHROMIUM_DATAPACK_PROVIDER = {
  id: "chromium-datapack-reader",
  name: "REA+ Chromium resource reader",
  version: "1",
} as const;

/** Provider identity for deterministic composed analysis workflows. */
export const REA_WORKFLOW_PROVIDER = {
  id: "rea-workflow",
  name: "REA+ composed investigation workflow",
  version: "1",
} as const;

/** Commit a workflow result to its upstream profile and applicable semantic revision. */
export const workflowAnalysisProfile = (
  upstream: AnalysisProfileCommitment,
  operation?: AnalysisOperation,
): AnalysisProfileCommitment =>
  createAnalysisProfile(REA_WORKFLOW_PROVIDER, {
    upstream_analysis_profile: upstream,
    // Older composed snapshots did not retain contributing provider limitations.
    workflow_evidence_revision: 1,
    ...(operation === "batch_decompile"
      ? { workflow_revision: 3 }
      : operation === "binary_overview" || operation === "get_call_graph"
        ? { workflow_revision: 2 }
        : {}),
  });

/** Provider identity for deterministic artifact inventories. */
export const ARTIFACT_GRAPH_PROVIDER = Object.freeze({
  id: "rea-artifact-graph",
  name: "REA+ safe artifact graph provider",
  version: "1",
} as const);

/** Provider identity for execution-free managed PE/CLI analysis. */
export const MANAGED_STATIC_PROVIDER = Object.freeze({
  id: "rea-dotnet-static",
  name: "REA+ managed static analysis provider",
  version: "1",
} as const);

/** Provider identity for conditional native dispatch observations. */
export const NATIVE_TABLE_DISPATCH_PROVIDER = Object.freeze({
  id: "rea-native-table-dispatch",
  name: "REA+ native table dispatch parser",
  version: "1",
} as const);

/** Provider identity for portable, execution-free PE resource decoding. */
export const PE_RESOURCES_PROVIDER = Object.freeze({
  id: "rea-pe-resources",
  name: "REA+ PE resource parser",
  version: "1",
} as const);

/** Provider identity for deterministic managed-code comparison workflows. */
export const MANAGED_WORKFLOW_PROVIDER = {
  id: "rea-dotnet-workflows",
  name: "REA+ managed-code workflows",
  version: "1",
} as const;

/** Provider identity for deterministic Apple application projections. */
export const APPLE_APPLICATION_PROVIDER = {
  id: "rea-apple-application",
  name: "REA+ Apple application workflows",
  version: "1",
} as const;

/** Provider identity for deterministic Android application projections. */
export const ANDROID_APPLICATION_PROVIDER = {
  id: "rea-android-application",
  name: "REA+ Android application workflows",
  version: "1",
} as const;

/** Provider identity for deterministic HarmonyOS application projections. */
export const HARMONY_APPLICATION_PROVIDER = {
  id: "rea-harmony-application",
  name: "REA+ HarmonyOS application workflows",
  version: "1",
} as const;

/** Provider identity for verified publication of retained website scripts. */
export const WEB_SCRIPT_EXPORT_PROVIDER = {
  id: "rea-web-script-export",
  name: "REA+ captured script export",
  version: "1",
} as const;

/** Provider identity for deterministic static JavaScript application analysis. */
export const JAVASCRIPT_APPLICATION_PROVIDER = {
  id: "rea-javascript-application",
  name: "REA+ JavaScript application analyzer",
  version: "1",
} as const;

/** Provider identity for static/passive-runtime JavaScript reconciliation. */
export const JAVASCRIPT_RUNTIME_RECONCILIATION_PROVIDER = {
  id: "rea-javascript-runtime-reconciliation",
  name: "REA+ JavaScript runtime reconciliation",
  version: "1",
} as const;

/** Provider identity for selected views of retained analysis Evidence. */
export const ANALYSIS_VIEW_PROVIDER = {
  id: "rea-analysis-view",
  name: "REA+ analysis view projection",
  version: "1",
} as const;

/** Provider identity for graph-native feature tracing and version comparison. */
export const JAVASCRIPT_APPLICATION_WORKFLOW_PROVIDER = {
  id: "rea-javascript-application-workflows",
  name: "REA+ JavaScript application workflows",
  version: "1",
} as const;

/** Provider identity for deterministic cross-artifact comparisons. */
export const ARTIFACT_COMPARISON_PROVIDER = {
  id: "rea-artifact-comparison",
  name: "REA+ artifact comparison",
  version: "1",
} as const;

/** Provider identity for deterministic cross-function comparisons. */
export const FUNCTION_COMPARISON_PROVIDER = {
  id: "rea-function-comparison",
  name: "REA+ function comparison",
  version: "1",
} as const;

/** Provider identity for deterministic Evidence bundle comparisons. */
export const BUNDLE_COMPARISON_PROVIDER = {
  id: "rea-bundle-comparison",
  name: "REA+ Evidence bundle comparison",
  version: "1",
} as const;

/** Provider identity for comparison-Evidence behavior aggregation. */
export const CHANGED_BEHAVIOR_PROVIDER = {
  id: "rea-changed-behavior",
  name: "REA+ changed behavior investigation",
  version: "1",
} as const;

/** Provider identity for Evidence-backed call-path reconstruction. */
export const CALL_PATH_PROVIDER = {
  id: "rea-call-path",
  name: "REA+ call path reconstruction",
  version: "1",
} as const;

/** Provider identity for explicit static/runtime hypothesis correlation. */
export const STATIC_RUNTIME_PROVIDER = {
  id: "rea-static-runtime-correlation",
  name: "REA+ static/runtime correlation",
  version: "1",
} as const;

/** Provider identity for finite reconstruction specification verification. */
export const RECONSTRUCTION_PROVIDER = {
  id: "rea-reconstruction-verifier",
  name: "REA+ reconstruction verifier",
  version: "1",
} as const;

/** Portable declaration reader; never loads a kernel module. */
export const KERNEL_MODULE_PROVIDER = {
  id: "kernel-module-reader",
  name: "REA+ kernel module reader",
  version: "1",
} as const;

/** Streamed kernel banner and validated IKCFG metadata. */
export const KERNEL_BUILD_CONFIG_PROVIDER = {
  id: "kernel-build-config-reader",
  name: "REA+ kernel build-config reader",
  version: "1",
} as const;
