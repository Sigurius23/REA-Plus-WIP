import { createHash } from "node:crypto";
import { open as fsOpen, writeFile, type FileHandle } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { ElfDebugLinkProvider } from "../../../src/native/elf/ElfDebugLinkProvider.js";
import { inspectElfDebugLinkInputSchema } from "../../../src/domain/native/elfDebugLink.js";
import { parseEvidence } from "../../../src/domain/evidence.js";
import { createTestTempDirectory } from "../../fixtures/temporaryDirectory.js";

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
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
afterEach(() => openMock.mockReset());
const setup = async () => {
  const root = await createTestTempDirectory("rea-elf-debug-link-read-");
  const path = join(root, "image.elf"),
    candidate_path = join(root, "candidate.debug");
  const bytes = Buffer.alloc(64);
  bytes.set([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1]);
  bytes.writeUInt16LE(1, 16);
  bytes.writeUInt16LE(62, 18);
  bytes.writeUInt32LE(1, 20);
  bytes.writeUInt16LE(64, 52);
  await writeFile(path, bytes);
  await writeFile(candidate_path, "explicit-candidate");
  const provider = new ElfDebugLinkProvider();
  onTestFinished(() => provider.close());
  return {
    provider,
    path,
    candidate_path,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
};
const selected = (path: string, candidate_path: string) =>
  inspectElfDebugLinkInputSchema.parse({ path, candidate_path });

it("retains qualified image-only Evidence and candidate-field attribution when the selected candidate is missing", async () => {
  const f = await setup();
  const result = await f.provider.inspect(
    selected(f.path, f.candidate_path + ".missing"),
  );
  if (result.ok) throw Error("Missing selected candidate became success");
  expect(result.error).toMatchObject({
    _tag: "AnalysisInputError",
    issues: [{ path: ["candidate_path"] }],
  });
  const partial = parseEvidence(result.error.partialObservation);
  expect(partial.subject?.digest.sha256).toBe(f.sha256);
  expect(partial.parameters.candidate_path).toBe(f.candidate_path + ".missing");
  expect(partial.normalized_result).toMatchObject({
    candidate: null,
    verification: {
      status: "incomplete",
      candidate_path: f.candidate_path + ".missing",
    },
  });
});

it("preserves real candidate-read EIO as output failure with the source Evidence and closed descriptor", async () => {
  const f = await setup();
  const injected = Object.assign(new Error("candidate actual-read EIO"), {
    code: "EIO",
  });
  let opened: FileHandle | undefined,
    observed = 0;
  openMock.mockImplementation(async (...args) => {
    const handle = await actual.open(...args);
    if (args[0] !== f.candidate_path) return handle;
    opened = handle;
    const read = handle.read.bind(handle);
    vi.spyOn(handle, "read").mockImplementation(async (...a) => {
      if (observed > 0) throw injected;
      const r = await read(...a);
      observed += r.bytesRead;
      return r;
    });
    return handle;
  });
  const result = await f.provider.inspect(selected(f.path, f.candidate_path));
  if (result.ok) throw Error("EIO became a comparison");
  expect(observed).toBeGreaterThan(0);
  expect(opened?.fd).toBe(-1);
  expect(result.error).toMatchObject({
    _tag: "AnalysisOutputError",
    cause: injected,
  });
  expect(
    parseEvidence(result.error.partialObservation).subject?.digest.sha256,
  ).toBe(f.sha256);
});

it("preserves a null cancellation reason and completed image facts during real candidate acquisition", async () => {
  const f = await setup(),
    abort = new AbortController();
  let opened: FileHandle | undefined;
  openMock.mockImplementation(async (...args) => {
    const handle = await actual.open(...args);
    if (args[0] !== f.candidate_path) return handle;
    opened = handle;
    const read = handle.read.bind(handle);
    vi.spyOn(handle, "read").mockImplementation(async (...a) => {
      const r = await read(...a);
      abort.abort(null);
      return r;
    });
    return handle;
  });
  const result = await f.provider.inspect(selected(f.path, f.candidate_path), {
    signal: abort.signal,
  });
  if (result.ok) throw Error("Aborted candidate became success");
  expect(result.error).toMatchObject({
    _tag: "AnalysisCancelledError",
    cause: null,
  });
  expect(opened?.fd).toBe(-1);
  expect(
    parseEvidence(result.error.partialObservation).normalized_result,
  ).toMatchObject({ candidate: null, verification: { status: "incomplete" } });
});

it("retains sticky candidate-close ownership and blocks another read until cleanup succeeds", async () => {
  const f = await setup();
  let blocked = true,
    opens = 0,
    closes = 0;
  const cleanupFailure = Object.assign(new Error("candidate close EIO"), {
    code: "EIO",
  });
  openMock.mockImplementation(async (...args) => {
    opens++;
    const handle = await actual.open(...args);
    if (args[0] !== f.candidate_path) return handle;
    const close = handle.close.bind(handle);
    vi.spyOn(handle, "close").mockImplementation(async () => {
      closes++;
      if (blocked) throw cleanupFailure;
      await close();
    });
    return handle;
  });
  try {
    const first = await f.provider.inspect(selected(f.path, f.candidate_path));
    if (first.ok) throw Error("Failed close became comparison");
    expect(first.error.cleanupIncomplete).toBe(true);
    expect(closes).toBe(1);
    expect(
      parseEvidence(first.error.partialObservation).subject?.digest.sha256,
    ).toBe(f.sha256);
    const prior = opens;
    const second = await f.provider.inspect(selected(f.path, f.candidate_path));
    if (second.ok) throw Error("Read passed retained owner");
    expect(opens).toBe(prior);
    expect(second.error.cleanupIncomplete).toBe(true);
  } finally {
    blocked = false;
    await f.provider.close();
  }
});

it.each(["schema", "identity"] as const)(
  "does not turn a bad producer %s into caller blame or false partial image Evidence",
  async (mode) => {
    const f = await setup();
    const parser =
      await import("../../../src/native/elf/ElfDebugLinkParser.js");
    const real = parser.parseElfDebugLink;
    const spy = vi
      .spyOn(parser, "parseElfDebugLink")
      .mockImplementation((...args) => {
        const result = real(...args);
        if (!result.ok) return result;
        const report = structuredClone(result.value);
        if (mode === "identity") report.artifact.sha256 = "b".repeat(64);
        else report.format = "not-an-elf-format" as typeof report.format;
        return { ok: true, value: report };
      });
    try {
      const result = await f.provider.inspect(
        selected(f.path, f.candidate_path + ".missing"),
      );
      if (result.ok) throw Error("Bad producer report became success");
      expect(result.error._tag).toBe("AnalysisOutputError");
      expect(result.error.partialObservation).toBeUndefined();
    } finally {
      spy.mockRestore();
    }
  },
);
