import { ArtifactResourceScope } from "../../artifacts/ArtifactResourceScope.js";
import type { ExecutionOptions } from "../../application/AnalysisProvider.js";
import { PE_UNWIND_RANGES_PROVIDER } from "../../application/InvestigationProviders.js";
import type { PeUnwindRangesPort } from "../../application/binaryDiagnostics/PeUnwindRangesPort.js";
import {
  peUnwindRangesSchema,
  peUnwindRangesMatchesSelection,
  type InspectPeUnwindRangesInput,
} from "../../domain/native/peUnwindRanges.js";
import { inspectStreamedFileReport } from "../StreamedFileReport.js";
import { parsePeUnwindRanges } from "./PeUnwindRangesParser.js";
/** Source ownership stays with the shared streamed reader, including failed close. */
export class PeUnwindRangesProvider implements PeUnwindRangesPort {
  constructor(readonly resources = new ArtifactResourceScope()) {}
  close(): Promise<void> {
    return this.resources.close();
  }
  inspect(input: InspectPeUnwindRangesInput, options?: ExecutionOptions) {
    return inspectStreamedFileReport(
      this.resources,
      {
        operation: "inspect_pe_unwind_ranges",
        provider: PE_UNWIND_RANGES_PROVIDER,
        label: "PE unwind metadata",
        predicate: "rea.pe-unwind-source-read",
        schema: peUnwindRangesSchema,
        parse: parsePeUnwindRanges,
        matches: (r, i, a) =>
          r.artifact.path === a.path &&
          r.artifact.sha256 === a.sha256 &&
          r.artifact.bytes === a.bytes &&
          peUnwindRangesMatchesSelection(r, i),
        format: () => "pe",
        limitations: (r) => r.limitations,
        expectedFailure: () => undefined,
      },
      input,
      options,
    );
  }
}
