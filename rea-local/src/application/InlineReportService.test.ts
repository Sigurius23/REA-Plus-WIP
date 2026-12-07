import { z } from "zod";
import { expect, it, vi } from "vitest";
import { createAnalysisExecution } from "./AnalysisProvider.js";
import { inspectInlineReport, parsePathInput } from "./InlineReportService.js";
import { ok } from "../domain/result.js";
import { parseEvidence } from "../domain/evidence.js";

const reportSchema = z.strictObject({
  path: z.string(),
  sha256: z.string(),
  values: z.array(z.number()),
});
const inputSchema = z.strictObject({ path: z.string() });
const contract = {
  operation: "inspect_inline_fixture",
  parseInput: (raw: unknown) =>
    parsePathInput("inspect_inline_fixture", inputSchema, raw),
  reportSchema,
  matchesSelection: () => true,
  inputPath: (i: z.output<typeof inputSchema>) => i.path,
  reportPath: (r: z.output<typeof reportSchema>) => r.path,
  reportSha256: (r: z.output<typeof reportSchema>) => r.sha256,
  malformedMessage: "Foreign or malformed inline report.",
  confidence: "observed" as const,
};
const report = { path: "/owned.bin", sha256: "a".repeat(64), values: [7, 11] };
const execution = (value: unknown) =>
  createAnalysisExecution(
    value,
    { id: "fixture", name: "Fixture", version: "1" },
    { subject: { path: report.path, format: "file", sha256: report.sha256 } },
  );

it("retains only validated completed Evidence when cancellation arrives at the provider boundary", async () => {
  const abort = new AbortController();
  const reason = { selected: "stop" };
  const result = await inspectInlineReport(
    contract,
    async () => {
      abort.abort(reason);
      return ok(execution(report));
    },
    { path: report.path },
    { signal: abort.signal },
  );
  if (result.ok) throw Error("Late cancellation must not become success");
  expect(result.error._tag).toBe("AnalysisCancelledError");
  expect(result.error.cause).toBe(reason);
  const evidence = parseEvidence(result.error.partialObservation);
  expect(evidence.normalized_result).toEqual(report);
  expect(evidence.subject?.digest.sha256).toBe(report.sha256);
});

it.each([
  { ...report, path: "/foreign.bin" },
  { ...report, sha256: "b".repeat(64) },
  { ...report, values: ["not numeric"] },
])(
  "does not promote a foreign or malformed late-cancelled report into partial Evidence: %j",
  async (value) => {
    const abort = new AbortController();
    const result = await inspectInlineReport(
      contract,
      async () => {
        abort.abort("stop");
        return ok(execution(value));
      },
      { path: report.path },
      { signal: abort.signal },
    );
    if (result.ok) throw Error("Expected cancelled report");
    expect(result.error._tag).toBe("AnalysisCancelledError");
    expect(result.error.partialObservation).toBeUndefined();
  },
);

it("does not enter the provider after an already observed cancellation", async () => {
  const abort = new AbortController();
  abort.abort("before provider");
  const load = vi.fn(async () => ok(execution(report)));
  const result = await inspectInlineReport(
    contract,
    load,
    { path: report.path },
    { signal: abort.signal },
  );
  if (result.ok) throw Error("Expected cancellation");
  expect(result.error.cause).toBe("before provider");
  expect(load).not.toHaveBeenCalled();
});
