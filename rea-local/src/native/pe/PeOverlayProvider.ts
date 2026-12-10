import { ArtifactResourceScope } from "../../artifacts/ArtifactResourceScope.js";
import type { ExecutionOptions } from "../../application/AnalysisProvider.js";
import { PE_OVERLAY_PROVIDER } from "../../application/InvestigationProviders.js";
import type { PeOverlayPort } from "../../application/binaryDiagnostics/PeOverlayPort.js";
import {
  peOverlaySchema,
  peOverlayMatchesSelection,
  type InspectPeOverlayInput,
} from "../../domain/native/peOverlay.js";
import { inspectStreamedFileReport } from "../StreamedFileReport.js";
import { parsePeOverlay } from "./PeOverlayParser.js";
/** One shared owner for stable source, complete validation and failed cleanup. */
export class PeOverlayProvider implements PeOverlayPort {
  constructor(readonly resources = new ArtifactResourceScope()) {}
  close(): Promise<void> {
    return this.resources.close();
  }
  inspect(input: InspectPeOverlayInput, options?: ExecutionOptions) {
    return inspectStreamedFileReport(
      this.resources,
      {
        operation: "inspect_pe_overlay",
        provider: PE_OVERLAY_PROVIDER,
        label: "PE overlay",
        predicate: "rea.pe-overlay-source-read",
        schema: peOverlaySchema,
        parse: parsePeOverlay,
        matches: (r, i, a) =>
          r.artifact.path === a.path &&
          r.artifact.sha256 === a.sha256 &&
          r.artifact.bytes === a.bytes &&
          peOverlayMatchesSelection(r, i),
        format: () => "pe",
        limitations: (r) => r.limitations,
        expectedFailure: () => undefined,
      },
      input,
      options,
    );
  }
}
