import { createHash } from "node:crypto";
import {
  chmod,
  open as fsOpen,
  rename,
  symlink,
  writeFile,
  type FileHandle,
} from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";

import { ByteEntropyService } from "../../../src/application/binaryDiagnostics/ByteEntropyService.js";
import { projectAnalysisError } from "../../../src/domain/analysisErrorProjection.js";
import { byteEntropySchema } from "../../../src/domain/native/byteEntropy.js";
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

const digest = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");
const source = async (bytes: Buffer) => {
  const directory = await createTestTempDirectory("rea-byte-entropy-");
  const path = join(directory, "source.bin");
  await writeFile(path, bytes);
  return { directory, path };
};
const service = () => {
  const reader = new ByteEntropyService();
  onTestFinished(() => reader.close());
  return reader;
};

// The service uses the positional FileHandle.read form. The actual descriptor
// still supplies every byte; the wrapper only changes the native read width.
type PositionalRead = [Buffer, number, number, number];

it("keeps file-wide identity and entropy while using coarse physical reads outside a tiny window", async () => {
  const bytes = Buffer.from(
    Array.from({ length: 3 * 65536 }, (_, index) => index % 256),
  );
  const { path } = await source(bytes);
  const requests: { position: number; wanted: number; returned: number }[] = [];
  openMock.mockImplementation(async (...args) => {
    const handle = await actual.open(...args);
    const read = handle.read.bind(handle);
    vi.spyOn(handle, "read").mockImplementation(async (...readArgs) => {
      const [, , wanted, position] = readArgs as unknown as PositionalRead;
      const result = await read(...readArgs);
      requests.push({ position, wanted, returned: result.bytesRead });
      return result;
    });
    return handle;
  });
  const result = await service().inspect({
    path,
    offset: 17,
    length: 257,
    block_size: 256,
  });
  if (!result.ok) throw result.error;
  const report = byteEntropySchema.parse(result.value.normalized_result);
  expect(report).toMatchObject({
    artifact: { path, bytes: bytes.length, sha256: digest(bytes) },
    file_entropy: 8,
    window: { offset: 17, length: 257 },
    blocks: [
      { offset: 17, length: 256, entropy: 8 },
      { offset: 273, length: 1, entropy: 0 },
    ],
    runs: [
      { offset: 17, length: 256, classification: "high" },
      { offset: 273, length: 1, classification: "low" },
    ],
  });
  expect(requests.length).toBeLessThan(16);
  expect(requests.every((read) => read.wanted <= 65536)).toBe(true);
  expect(requests.reduce((sum, read) => sum + read.returned, 0)).toBe(
    bytes.length,
  );
  expect(requests.at(-1)).toMatchObject({
    position: bytes.length,
    returned: 0,
  });
});

it("fills genuine short positional reads without changing block boundaries or hashing bytes twice", async () => {
  const bytes = Buffer.from(Array.from({ length: 1024 }, (_, i) => i % 256));
  const { path } = await source(bytes);
  let physicalReads = 0;
  openMock.mockImplementation(async (...args) => {
    const handle = await actual.open(...args);
    const read = handle.read.bind(handle);
    vi.spyOn(handle, "read").mockImplementation(async (...readArgs) => {
      physicalReads += 1;
      const [buffer, offset, length, position] =
        readArgs as unknown as PositionalRead;
      return read(buffer, offset, Math.min(7, length), position);
    });
    return handle;
  });
  const result = await service().inspect({
    path,
    offset: 13,
    length: 700,
    block_size: 256,
  });
  if (!result.ok) throw result.error;
  expect(byteEntropySchema.parse(result.value.normalized_result)).toMatchObject(
    {
      artifact: { sha256: digest(bytes) },
      file_entropy: 8,
      blocks: [
        { offset: 13, length: 256, entropy: 8 },
        { offset: 269, length: 256, entropy: 8 },
        { offset: 525, length: 188, entropy: 7.5546 },
      ],
      runs: [{ offset: 13, length: 700, classification: "high" }],
    },
  );
  expect(physicalReads).toBeGreaterThan(100);
});

it("admits caller output capacity before reading and makes a changed-budget retry concrete", async () => {
  const bytes = Buffer.alloc(1024, 42);
  const { path } = await source(bytes);
  let readCalls = 0;
  openMock.mockImplementation(async (...args) => {
    const handle = await actual.open(...args);
    const read = handle.read.bind(handle);
    vi.spyOn(handle, "read").mockImplementation(async (...readArgs) => {
      readCalls += 1;
      return read(...readArgs);
    });
    return handle;
  });
  const reader = service();
  const refused = await reader.inspect({
    path,
    block_size: 256,
    max_blocks: 3,
  });
  if (refused.ok) throw Error("Insufficient row capacity was admitted");
  expect(projectAnalysisError(refused.error)).toMatchObject({
    code: "resource_constraint",
    retryable: false,
    remediation: {
      action: expect.stringMatching(/max_blocks/u),
    },
  });
  expect(readCalls).toBe(0);
  const result = await reader.inspect({ path, block_size: 256, max_blocks: 4 });
  if (!result.ok) throw result.error;
  const report = byteEntropySchema.parse(result.value.normalized_result);
  expect(report.blocks).toHaveLength(4);
  expect(report.artifact.sha256).toBe(digest(bytes));
});

it("cancels a read in flight and confirms the descriptor closes before returning", async () => {
  const { path } = await source(Buffer.alloc(2 * 65536, 7));
  const controller = new AbortController();
  let opened: FileHandle | undefined;
  let closeCalls = 0;
  openMock.mockImplementation(async (...args) => {
    const handle = await actual.open(...args);
    opened = handle;
    const read = handle.read.bind(handle);
    const close = handle.close.bind(handle);
    vi.spyOn(handle, "read").mockImplementation(async (...readArgs) => {
      const result = await read(...readArgs);
      controller.abort({ reason: "cancelled by boundary probe" });
      return result;
    });
    vi.spyOn(handle, "close").mockImplementation(async () => {
      closeCalls += 1;
      await close();
    });
    return handle;
  });
  const result = await service().inspect(
    { path },
    { signal: controller.signal },
  );
  if (result.ok) throw Error("Cancellation returned completed Evidence");
  expect(projectAnalysisError(result.error).code).toBe("cancelled");
  expect(result.error.cause).toBe(controller.signal.reason);
  expect(closeCalls).toBe(1);
  expect(opened?.fd).toBe(-1);
});

it.each(["final-stat", "close", "retry-close"] as const)(
  "retains completed Evidence but reports cancellation during %s",
  async (stage) => {
    const bytes = Buffer.alloc(512, 29);
    const { path } = await source(bytes);
    const controller = new AbortController();
    let closeCalls = 0;
    openMock.mockImplementation(async (...args) => {
      const handle = await actual.open(...args);
      const stat = handle.stat.bind(handle);
      const close = handle.close.bind(handle);
      let statCalls = 0;
      vi.spyOn(handle, "stat").mockImplementation(async (...statArgs) => {
        const result = await stat(...statArgs);
        statCalls += 1;
        // Admission, callback baseline, then the final descriptor observation.
        if (stage === "final-stat" && statCalls === 3)
          controller.abort({ stage, reason: "final identity verification" });
        return result;
      });
      vi.spyOn(handle, "close").mockImplementation(async () => {
        closeCalls += 1;
        if (stage === "retry-close" && closeCalls === 1)
          throw Error("transient close before native close");
        await close();
        if (stage !== "final-stat")
          controller.abort({ stage, reason: "confirmed close" });
      });
      return handle;
    });
    const result = await service().inspect(
      { path },
      { signal: controller.signal },
    );
    if (result.ok) throw Error("Late cancellation returned success");
    expect(projectAnalysisError(result.error).code).toBe("cancelled");
    expect(result.error.cause).toBe(controller.signal.reason);
    const completed = parseEvidence(result.error.partialObservation);
    expect(completed.operation).toBe("inspect_byte_entropy");
    expect(
      byteEntropySchema.parse(completed.normalized_result).artifact.sha256,
    ).toBe(digest(bytes));
    expect(closeCalls).toBe(stage === "retry-close" ? 2 : 1);
    expect(result.error.cleanupIncomplete).toBe(false);
  },
);

it("keeps descriptor read EIO as an output failure and confirms native cleanup", async () => {
  const { path } = await source(Buffer.alloc(512, 81));
  const injected = Object.assign(new Error("injected descriptor read EIO"), {
    code: "EIO",
  });
  let opened: FileHandle | undefined;
  let closeCalls = 0;
  openMock.mockImplementation(async (...args) => {
    const handle = await actual.open(...args);
    opened = handle;
    const close = handle.close.bind(handle);
    vi.spyOn(handle, "read").mockRejectedValueOnce(injected);
    vi.spyOn(handle, "close").mockImplementation(async () => {
      closeCalls += 1;
      await close();
    });
    return handle;
  });
  const result = await service().inspect({ path });
  if (result.ok) throw Error("Descriptor EIO returned completed Evidence");
  expect(result.error._tag).toBe("AnalysisOutputError");
  expect(result.error.cause).toBe(injected);
  expect(projectAnalysisError(result.error).code).toBe("unreadable_output");
  expect(result.error.partialObservation).toBeUndefined();
  expect(closeCalls).toBe(1);
  expect(opened?.fd).toBe(-1);
});

it.each(["replace", "overwrite"] as const)(
  "rejects a selected source that changes during reads (%s)",
  async (change) => {
    const bytes = Buffer.alloc(2 * 65536, 17);
    const { path } = await source(bytes);
    let changed = false;
    openMock.mockImplementation(async (...args) => {
      const handle = await actual.open(...args);
      const read = handle.read.bind(handle);
      vi.spyOn(handle, "read").mockImplementation(async (...readArgs) => {
        const result = await read(...readArgs);
        if (!changed) {
          changed = true;
          if (change === "replace") await rename(path, path + ".original");
          await writeFile(path, Buffer.alloc(bytes.length, 23));
        }
        return result;
      });
      return handle;
    });
    const result = await service().inspect({ path });
    if (result.ok) throw Error("Changed input returned a stable digest");
    expect(projectAnalysisError(result.error).code).toBe("artifact_changed");
  },
);

it("rejects directories and preserves a caller's followed symlink spelling", async () => {
  const bytes = Buffer.alloc(256, 91);
  const { directory, path } = await source(bytes);
  const reader = service();
  const directoryResult = await reader.inspect({ path: directory });
  if (directoryResult.ok) throw Error("A directory was admitted as file bytes");
  expect(projectAnalysisError(directoryResult.error).code).toBe(
    "invalid_request",
  );
  const alias = join(directory, "selected-alias.bin");
  await symlink(path, alias);
  const result = await reader.inspect({ path: alias });
  if (!result.ok) throw result.error;
  expect(result.value.subject?.local_path).toBe(alias);
  expect(
    byteEntropySchema.parse(result.value.normalized_result).artifact,
  ).toEqual({
    path: alias,
    bytes: bytes.length,
    sha256: digest(bytes),
  });
});

it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
  "preserves native permission denial on an unreadable owned regular file",
  async () => {
    const { path } = await source(Buffer.alloc(256));
    await chmod(path, 0);
    try {
      const result = await service().inspect({ path });
      if (result.ok) throw Error("Native read denial was ignored");
      expect(projectAnalysisError(result.error).code).toBe("access_denied");
    } finally {
      await chmod(path, 0o600);
    }
  },
);

it("retains completed Evidence and the same sticky failed-close owner across later work", async () => {
  const bytes = Buffer.alloc(512, 73);
  const { path } = await source(bytes);
  const reader = new ByteEntropyService();
  onTestFinished(() => reader.close().catch(() => undefined));
  const failure = new Error("native close rejected after invalidation");
  let closeCalls = 0;
  openMock.mockImplementation(async (...args) => {
    const handle = await actual.open(...args);
    const close = handle.close.bind(handle);
    vi.spyOn(handle, "close").mockImplementation(async () => {
      closeCalls += 1;
      await close();
      throw failure;
    });
    return handle;
  });
  const first = await reader.inspect({ path });
  if (first.ok) throw Error("Unconfirmed close returned success");
  expect(first.error.cleanupIncomplete).toBe(true);
  expect(first.error.cleanupResources).toContain(path);
  const completed = parseEvidence(first.error.partialObservation);
  expect(completed.operation).toBe("inspect_byte_entropy");
  expect(
    byteEntropySchema.parse(completed.normalized_result).artifact.sha256,
  ).toBe(digest(bytes));
  const later = await reader.inspect({ path });
  if (later.ok) throw Error("New input was admitted past retained cleanup");
  expect(later.error.cleanupIncomplete).toBe(true);
  expect(openMock).toHaveBeenCalledOnce();
  await expect(reader.close()).rejects.toMatchObject({
    cleanup: { resources: [path] },
  });
  expect(closeCalls).toBe(1);
});

it("keeps the original capacity failure when its descriptor close also fails", async () => {
  const { path } = await source(Buffer.alloc(1024));
  const reader = new ByteEntropyService();
  onTestFinished(() => reader.close().catch(() => undefined));
  const closeFailure = new Error("capacity refusal close failed");
  openMock.mockImplementation(async (...args) => {
    const handle = await actual.open(...args);
    const close = handle.close.bind(handle);
    vi.spyOn(handle, "close").mockImplementation(async () => {
      await close();
      throw closeFailure;
    });
    return handle;
  });
  const result = await reader.inspect({ path, block_size: 256, max_blocks: 1 });
  if (result.ok) throw Error("Capacity and cleanup failures were ignored");
  const projected = projectAnalysisError(result.error);
  expect(projected).toMatchObject({
    code: "cleanup_incomplete",
    details: {
      resources: [path],
      diagnostics: {
        primary_error: {
          code: "resource_constraint",
          details: {
            reported_limits: { max_blocks: 1, requested_blocks: 4 },
          },
        },
      },
    },
  });
  expect(projected.message).toMatch(/(?:block|capacity)/u);
  expect(result.error.partialObservation).toBeUndefined();
});
