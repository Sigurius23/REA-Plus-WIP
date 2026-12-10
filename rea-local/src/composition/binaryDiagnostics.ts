import { PeUnwindRangesService } from "../application/binaryDiagnostics/PeUnwindRangesService.js";
import { PeUnwindRangesProvider } from "../native/pe/PeUnwindRangesProvider.js";
import { PeOverlayService } from "../application/binaryDiagnostics/PeOverlayService.js";
import { PeOverlayProvider } from "../native/pe/PeOverlayProvider.js";
import { MachoFunctionStartsService } from "../application/binaryDiagnostics/MachoFunctionStartsService.js";
import { MachoFunctionStartsProvider } from "../native/apple/MachoFunctionStartsProvider.js";
import { KernelBuildConfigService } from "../application/binaryDiagnostics/KernelBuildConfigService.js";
import { KernelBuildConfigProvider } from "../native/elf/KernelBuildConfigProvider.js";
import { KernelModuleService } from "../application/binaryDiagnostics/KernelModuleService.js";
import { KernelModuleProvider } from "../native/elf/KernelModuleProvider.js";
import { ElfUnwindRangesService } from "../application/binaryDiagnostics/ElfUnwindRangesService.js";
import { ElfUnwindRangesProvider } from "../native/elf/ElfUnwindRangesProvider.js";
import { ElfDependenciesService } from "../application/binaryDiagnostics/ElfDependenciesService.js";
import { ElfDependenciesProvider } from "../native/elf/ElfDependenciesProvider.js";
import { ElfDebugLinkService } from "../application/binaryDiagnostics/ElfDebugLinkService.js";
import { ElfDebugLinkProvider } from "../native/elf/ElfDebugLinkProvider.js";
import { ElfNotesService } from "../application/binaryDiagnostics/ElfNotesService.js";
import { ElfNotesProvider } from "../native/elf/ElfNotesProvider.js";
import { ByteEntropyService } from "../application/binaryDiagnostics/ByteEntropyService.js";
import { DevicetreeService } from "../application/binaryDiagnostics/DevicetreeService.js";
import { DevicetreeProvider } from "../firmware/devicetree/DevicetreeProvider.js";
import { ArtifactResourceScope } from "../artifacts/ArtifactResourceScope.js";
import { ChromiumResourceSearchService } from "../application/binaryDiagnostics/ChromiumResourceSearchService.js";
import { ChromiumResourceSearchProvider } from "../native/chromium/ChromiumResourceSearchProvider.js";
import { RecordedCrashService } from "../application/binaryDiagnostics/RecordedCrashService.js";
import { PwntoolsRecordedCrashProvider } from "../native/pwntools/PwntoolsRecordedCrashProvider.js";
import { BinaryLayoutService } from "../application/binaryDiagnostics/BinaryLayoutService.js";
import { PwntoolsLayoutProvider } from "../native/pwntools/PwntoolsLayoutProvider.js";
import { PeResourcesService } from "../application/binaryDiagnostics/PeResourcesService.js";
import { PeResourcesProvider } from "../native/pe/PeResourcesProvider.js";
import { FunctionEmulationService } from "../application/binaryDiagnostics/FunctionEmulationService.js";
import { UnicornFunctionProvider } from "../native/emulation/UnicornFunctionProvider.js";
import { ChromiumResourcesService } from "../application/binaryDiagnostics/ChromiumResourcesService.js";
import { ChromiumResourcesProvider } from "../native/chromium/ChromiumResourcesProvider.js";

import { NativeTableDispatchService } from "../application/binaryDiagnostics/NativeTableDispatchService.js";
import { NativeTableDispatchProvider } from "../native/dispatch/NativeTableDispatchProvider.js";

/** Read-only, source-bound dispatch observations without an engine session. */
export const createNativeTableDispatchService =
  (): NativeTableDispatchService =>
    new NativeTableDispatchService(new NativeTableDispatchProvider());

/** Chromium resource bytes are decoded without loading browser code. */
export const createChromiumResourcesService = (): ChromiumResourcesService =>
  new ChromiumResourcesService(new ChromiumResourcesProvider());

/** Compose explicit-state emulation without dependency acquisition or target execution. */
export const createFunctionEmulationService = (
  environment: Readonly<NodeJS.ProcessEnv> = process.env,
): FunctionEmulationService =>
  new FunctionEmulationService(new UnicornFunctionProvider(environment));

/** Portable PE inspection with no engine, installation or target acquisition. */
export const createPeResourcesService = (): PeResourcesService =>
  new PeResourcesService(new PeResourcesProvider());

/** Compose the offline adapter without import-time I/O or dependency acquisition. */
export const createBinaryLayoutService = (
  environment: Readonly<NodeJS.ProcessEnv> = process.env,
): BinaryLayoutService =>
  new BinaryLayoutService(new PwntoolsLayoutProvider(environment));

/** Compose recorded-core inspection without acquiring a debugger or toolchain. */
export const createRecordedCrashService = (
  environment: Readonly<NodeJS.ProcessEnv> = process.env,
): RecordedCrashService =>
  new RecordedCrashService(new PwntoolsRecordedCrashProvider(environment));

/** Candidate byte search never loads browser code. */
export const createChromiumResourceSearchService =
  (): ChromiumResourceSearchService =>
    new ChromiumResourceSearchService(new ChromiumResourceSearchProvider());

/** Stable local FDT inspection with caller-owned cleanup across invocations. */
export const createDevicetreeService = (
  resources?: ArtifactResourceScope,
): DevicetreeService =>
  new DevicetreeService(new DevicetreeProvider(resources));

/** Streaming file distribution measurements share the caller-owned resource scope. */
export const createByteEntropyService = (
  resources?: ArtifactResourceScope,
): ByteEntropyService => new ByteEntropyService(resources);

/** Note declarations use the existing shared stable-file resource owner. */
export const createElfNotesService = (
  resources?: ArtifactResourceScope,
): ElfNotesService => new ElfNotesService(new ElfNotesProvider(resources));

/** Explicit-file debug identities; never searches paths declared by the target. */
export const createElfDebugLinkService = (
  resources = new ArtifactResourceScope(),
): ElfDebugLinkService =>
  new ElfDebugLinkService(new ElfDebugLinkProvider(resources));

/** Explicit load-time metadata without host library resolution. */
export const createElfDependenciesService = (
  resources = new ArtifactResourceScope(),
): ElfDependenciesService =>
  new ElfDependenciesService(new ElfDependenciesProvider(resources));

/** Serialized EH ranges without target or indirect-pointer execution. */
export const createElfUnwindRangesService = (
  resources = new ArtifactResourceScope(),
): ElfUnwindRangesService =>
  new ElfUnwindRangesService(new ElfUnwindRangesProvider(resources));

/** Classic module declarations without kernel loading or trust validation. */
export const createKernelModuleService = (
  resources = new ArtifactResourceScope(),
): KernelModuleService =>
  new KernelModuleService(new KernelModuleProvider(resources));

/** Explicit-file kernel metadata without kernel/device execution. */
export const createKernelBuildConfigService = (
  resources = new ArtifactResourceScope(),
): KernelBuildConfigService =>
  new KernelBuildConfigService(new KernelBuildConfigProvider(resources));

/** Serialized linker declarations through stable streamed file ownership. */
export const createMachoFunctionStartsService = (
  resources = new ArtifactResourceScope(),
): MachoFunctionStartsService =>
  new MachoFunctionStartsService(new MachoFunctionStartsProvider(resources));

/** Streamed PE appended-byte inspection. */
export const createPeOverlayService = (
  resources = new ArtifactResourceScope(),
): PeOverlayService => new PeOverlayService(new PeOverlayProvider(resources));

/** Serialized exception metadata without a native engine. */
export const createPeUnwindRangesService = (
  resources = new ArtifactResourceScope(),
): PeUnwindRangesService =>
  new PeUnwindRangesService(new PeUnwindRangesProvider(resources));
