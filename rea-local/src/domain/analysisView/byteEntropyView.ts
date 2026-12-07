import { z } from "zod";
import { byteEntropySchema, type ByteEntropy } from "../native/byteEntropy.js";
import { err, ok, type Result } from "../result.js";
import type { AnalysisError } from "../analysisErrorBase.js";
import { analysisViewInputError } from "./analysisViewErrors.js";
import type {
  AnalysisViewParent,
  AnalysisViewRequest,
  UnsignedAnalysisView,
} from "./analysisView.js";
import { completeWithinViewCoverage } from "./analysisViewCoverage.js";

export const byteEntropySummarySchema = byteEntropySchema
  .omit({ blocks: true, runs: true, limitations: true })
  .extend({
    block_count: z.number().int().nonnegative(),
    run_count: z.number().int().nonnegative(),
    top_runs: byteEntropySchema.shape.runs,
  });

/** Summarize retained measurements without copying or sorting the full run list. */
export const projectByteEntropyView = (
  parent: AnalysisViewParent,
  report: ByteEntropy,
  view: AnalysisViewRequest,
): Result<UnsignedAnalysisView, AnalysisError> => {
  if (view.kind !== "summary")
    return err(
      analysisViewInputError([
        {
          path: ["view"],
          reason: "invalid_value",
          message:
            "Byte entropy supports summary; retrieve parent Evidence for the complete block and run series.",
        },
      ]),
    );
  const top: ByteEntropy["runs"] = [];
  for (const run of report.runs) {
    top.push(run);
    top.sort((a, b) => b.length - a.length || a.offset - b.offset);
    if (top.length > 10) top.pop();
  }
  return ok({
    kind: "summary",
    view,
    parent_evidence_id: parent.evidenceId,
    parent_operation: "inspect_byte_entropy",
    parent_digest: parent.evidenceId.slice(3),
    artifact: { path: report.artifact.path, sha256: report.artifact.sha256 },
    summary: {
      artifact: report.artifact,
      block_size: report.block_size,
      window: report.window,
      file_entropy: report.file_entropy,
      thresholds: report.thresholds,
      block_count: report.blocks.length,
      run_count: report.runs.length,
      top_runs: top,
    },
    coverage: completeWithinViewCoverage(
      report.blocks.length,
      report.blocks.length,
    ),
    limitations: [
      ...new Set([...parent.limitations, ...report.limitations]),
    ].sort(),
    unknowns: [
      "Byte-distribution entropy does not identify encryption, compression or runtime behavior.",
    ],
  });
};
