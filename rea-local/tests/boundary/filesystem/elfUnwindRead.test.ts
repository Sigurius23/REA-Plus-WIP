import { createHash } from "node:crypto";
import { open as fsOpen, writeFile, type FileHandle } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { ElfUnwindRangesProvider } from "../../../src/native/elf/ElfUnwindRangesProvider.js";
import { inspectElfUnwindRangesInputSchema } from "../../../src/domain/native/elfUnwindRanges.js";
import { parseEvidence } from "../../../src/domain/evidence.js";
import { createTestTempDirectory } from "../../fixtures/temporaryDirectory.js";

vi.mock("node:fs/promises", async (original) => {
  const actual = await original<typeof import("node:fs/promises")>();
  return { ...actual, open: vi.fn(actual.open) };
});
const openMock = vi.mocked(fsOpen);
let actual: typeof import("node:fs/promises");
beforeEach(async () => {
  actual =
    await vi.importActual<typeof import("node:fs/promises")>(
      "node:fs/promises",
    );
  openMock.mockImplementation((...args) => actual.open(...args));
});
afterEach(() => {
  openMock.mockReset();
  vi.restoreAllMocks();
});
const setup = async () => {
  const root = await createTestTempDirectory("rea-elf-unwind-read-");
  const path = join(root, "image.elf");
  const bytes = Buffer.alloc(64 + 320 * 56);
  bytes.set([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1]);
  bytes.writeUInt16LE(3, 16);
  bytes.writeUInt16LE(62, 18);
  bytes.writeUInt32LE(1, 20);
  bytes.writeBigUInt64LE(64n, 32);
  bytes.writeUInt16LE(64, 52);
  bytes.writeUInt16LE(56, 54);
  bytes.writeUInt16LE(320, 56);
  await writeFile(path, bytes);
  const provider = new ElfUnwindRangesProvider();
  onTestFinished(() => provider.close());
  return {
    provider,
    path,
    bytes,
    input: inspectElfUnwindRangesInputSchema.parse({ path }),
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
};
it("retains only completed source-read facts on decoded-budget refusal", async () => {
  const f = await setup();
  const result = await f.provider.inspect({ ...f.input, max_decoded_bytes: 1 });
  if (result.ok) throw Error("Refusal became inventory");
  expect(result.error).toMatchObject({
    _tag: "AnalysisResourceConstraintError",
  });
  const partial = parseEvidence(result.error.partialObservation);
  expect(partial.predicate_type).toBe("rea.elf-unwind-source-read");
  expect(partial.subject?.digest.sha256).toBe(f.sha256);
  expect(partial.normalized_result).toEqual({
    phase: "source-read-complete",
    artifact: { path: f.path, sha256: f.sha256, bytes: f.bytes.length },
    inventory_status: "unavailable",
  });
});
it("preserves real read EIO, closes its descriptor and invents no completed source", async () => {
  const f = await setup();
  const failure = Object.assign(new Error("source actual-read EIO"), {
    code: "EIO",
  });
  let handle: FileHandle | undefined,
    observed = 0;
  openMock.mockImplementation(async (...args) => {
    handle = await actual.open(...args);
    const read = handle.read.bind(handle);
    vi.spyOn(handle, "read").mockImplementation(async (...a) => {
      if (observed > 0) throw failure;
      const result = await read(...a);
      observed += result.bytesRead;
      return result;
    });
    return handle;
  });
  const result = await f.provider.inspect(f.input);
  if (result.ok) throw Error("EIO became inventory");
  expect(observed).toBeGreaterThan(0);
  expect(handle?.fd).toBe(-1);
  expect(result.error).toMatchObject({
    _tag: "AnalysisOutputError",
    cause: failure,
  });
  expect(result.error.partialObservation).toBeUndefined();
});
it("keeps native permission attribution before any read", async () => {
  const f = await setup();
  const failure = Object.assign(new Error("permission"), { code: "EACCES" });
  openMock.mockRejectedValue(failure);
  const result = await f.provider.inspect(f.input);
  if (result.ok) throw Error("Denied source became inventory");
  expect(result.error).toMatchObject({ _tag: "AnalysisAccessDeniedError" });
  expect(result.error.partialObservation).toBeUndefined();
});
it("cancels cooperative parsing with the exact null reason and valid source-only Evidence", async () => {
  const f = await setup(),
    abort = new AbortController();
  const parser = await import("../../../src/native/elf/ElfUnwindTables.js");
  const real = parser.readElfUnwindRangesSteps;
  vi.spyOn(parser, "readElfUnwindRangesSteps").mockImplementation(function* (
    ...args
  ) {
    const steps = real(...args);
    let next = steps.next();
    expect(next.done).toBe(false);
    setImmediate(() => abort.abort(null));
    while (!next.done) {
      yield;
      next = steps.next();
    }
    return next.value;
  });
  const result = await f.provider.inspect(f.input, { signal: abort.signal });
  if (result.ok) throw Error("Cancelled scan became inventory");
  expect(result.error).toMatchObject({
    _tag: "AnalysisCancelledError",
    cause: null,
  });
  expect(
    parseEvidence(result.error.partialObservation).subject?.digest.sha256,
  ).toBe(f.sha256);
});
it("retains failed-close ownership and blocks another read until explicit cleanup", async () => {
  const f = await setup();
  let blocked = true,
    opens = 0;
  const failure = Object.assign(new Error("close EIO"), { code: "EIO" });
  openMock.mockImplementation(async (...args) => {
    opens++;
    const handle = await actual.open(...args);
    const close = handle.close.bind(handle);
    vi.spyOn(handle, "close").mockImplementation(async () => {
      if (blocked) throw failure;
      await close();
    });
    return handle;
  });
  try {
    const first = await f.provider.inspect(f.input);
    if (first.ok) throw Error("Failed close became inventory");
    expect(first.error.cleanupIncomplete).toBe(true);
    expect(first.error.partialObservation).toBeUndefined();
    const prior = opens;
    const second = await f.provider.inspect(f.input);
    if (second.ok) throw Error("Retained owner admitted read");
    expect(opens).toBe(prior);
    expect(second.error.cleanupIncomplete).toBe(true);
  } finally {
    blocked = false;
    await f.provider.close();
  }
});
it.each(["schema", "identity"] as const)(
  "keeps source identity when producer %s is invalid",
  async (mode) => {
    const f = await setup();
    const parser = await import("../../../src/native/elf/ElfUnwindTables.js"),
      real = parser.readElfUnwindRangesSteps;
    vi.spyOn(parser, "readElfUnwindRangesSteps").mockImplementation(function* (
      ...args
    ) {
      const report = yield* real(...args);
      if (mode === "schema")
        return { ...report, ranges: null } as unknown as typeof report;
      return {
        ...report,
        artifact: { ...report.artifact, sha256: "f".repeat(64) },
      };
    });
    const result = await f.provider.inspect(f.input);
    if (result.ok) throw Error("Invalid producer became inventory");
    expect(result.error).toMatchObject({ _tag: "AnalysisOutputError" });
    const partial = parseEvidence(result.error.partialObservation);
    expect(partial.subject?.digest.sha256).toBe(f.sha256);
    expect(partial.normalized_result).toMatchObject({
      phase: "source-read-complete",
      inventory_status: "unavailable",
    });
  },
);

it("rejects out-of-source spans at the shared service boundary without publishing inventory Evidence", async () => {
  const f = await setup();
  const parser = await import("../../../src/native/elf/ElfUnwindTables.js");
  const { ElfUnwindRangesService } =
    await import("../../../src/application/binaryDiagnostics/ElfUnwindRangesService.js");
  const real = parser.readElfUnwindRangesSteps;
  vi.spyOn(parser, "readElfUnwindRangesSteps").mockImplementation(function* (
    ...args
  ) {
    const report = yield* real(...args);
    return {
      ...report,
      eh_frame: {
        ...report.eh_frame,
        location: { offset: f.bytes.length + 1, bytes: 0 },
      },
    };
  });
  const result = await new ElfUnwindRangesService(f.provider).inspect(f.input);
  if (result.ok) throw Error("A foreign range became inventory Evidence");
  expect(result.error).toMatchObject({ _tag: "AnalysisOutputError" });
  expect(result.error.partialObservation).toBeUndefined();
});
