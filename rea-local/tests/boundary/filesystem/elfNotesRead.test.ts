import { createHash } from "node:crypto";
import {
  open as fsOpen,
  rename,
  writeFile,
  type FileHandle,
} from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";

import { ElfNotesProvider } from "../../../src/native/elf/ElfNotesProvider.js";
import { inspectElfNotesInputSchema } from "../../../src/domain/native/elfNotes.js";
import { projectAnalysisError } from "../../../src/domain/analysisErrorProjection.js";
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

/** Fixed inert ELF64 carrier with one canonical GNU build-ID note. */
const bytes = (): Buffer => {
  const file = Buffer.alloc(276);
  file.set([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1]);
  file.writeUInt16LE(2, 16);
  file.writeUInt16LE(62, 18);
  file.writeUInt32LE(1, 20);
  file.writeBigUInt64LE(64n, 32);
  file.writeUInt16LE(64, 52);
  file.writeUInt16LE(56, 54);
  file.writeUInt16LE(1, 56);
  file.writeUInt16LE(64, 58);
  file.writeUInt32LE(4, 64);
  file.writeUInt32LE(4, 68);
  file.writeBigUInt64LE(256n, 72);
  file.writeBigUInt64LE(20n, 96);
  file.writeBigUInt64LE(20n, 104);
  file.writeBigUInt64LE(4n, 112);
  file.writeUInt32LE(4, 256);
  file.writeUInt32LE(4, 260);
  file.writeUInt32LE(3, 264);
  file.set(Buffer.from("GNU\0"), 268);
  file.set([0x01, 0x23, 0x45, 0x67], 272);
  return file;
};
const source = async () => {
  const directory = await createTestTempDirectory("rea-elf-notes-read-");
  const path = join(directory, "source.elf");
  const original = bytes();
  await writeFile(path, original);
  return { path, original };
};
const selected = (path: string) => inspectElfNotesInputSchema.parse({ path });
const provider = () => {
  const result = new ElfNotesProvider();
  onTestFinished(() => result.close());
  return result;
};

it("keeps identity from a real descriptor and closes it before returning the note report", async () => {
  const { path, original } = await source();
  let opened: FileHandle | undefined;
  let reads = 0;
  openMock.mockImplementation(async (...args) => {
    const handle = await actual.open(...args);
    opened = handle;
    const read = handle.read.bind(handle);
    vi.spyOn(handle, "read").mockImplementation(async (...args) => {
      const result = await read(...args);
      reads += result.bytesRead;
      return result;
    });
    return handle;
  });
  const result = await provider().inspect(selected(path));
  if (!result.ok) throw result.error;
  expect(result.value.subject).toMatchObject({
    path,
    sha256: createHash("sha256").update(original).digest("hex"),
    format: "elf",
  });
  expect(reads).toBe(original.length);
  expect(opened?.fd).toBe(-1);
});

it("keeps EIO from an admitted real file stream as an output error with confirmed close", async () => {
  const { path } = await source();
  const injected = Object.assign(new Error("injected actual-read EIO"), {
    code: "EIO",
  });
  let opened: FileHandle | undefined;
  let observedBytes = 0;
  let closeCalls = 0;
  openMock.mockImplementation(async (...args) => {
    const handle = await actual.open(...args);
    opened = handle;
    const read = handle.read.bind(handle);
    const close = handle.close.bind(handle);
    vi.spyOn(handle, "read").mockImplementation(async (...readArgs) => {
      if (observedBytes > 0) throw injected;
      const result = await read(...readArgs);
      observedBytes += result.bytesRead;
      return result;
    });
    vi.spyOn(handle, "close").mockImplementation(async () => {
      closeCalls += 1;
      await close();
    });
    return handle;
  });
  const result = await provider().inspect(selected(path));
  if (result.ok) throw Error("Native stream failure became completed notes");
  expect(observedBytes).toBeGreaterThan(0);
  expect(result.error).toMatchObject({
    _tag: "AnalysisOutputError",
    cause: injected,
  });
  expect(projectAnalysisError(result.error).code).toBe("unreadable_output");
  expect(closeCalls).toBe(1);
  expect(opened?.fd).toBe(-1);
  expect(result.error.partialObservation).toBeUndefined();
});

it.each(["overwrite", "replace"] as const)(
  "rejects selected source %s between its byte read and final identity checks",
  async (change) => {
    const { path, original } = await source();
    let opened: FileHandle | undefined;
    openMock.mockImplementation(async (...args) => {
      const handle = await actual.open(...args);
      opened = handle;
      const stat = handle.stat.bind(handle);
      let calls = 0;
      vi.spyOn(handle, "stat").mockImplementation(async (...statArgs) => {
        calls += 1;
        if (calls === 2) {
          if (change === "replace") await rename(path, path + ".original");
          const replacement = Buffer.from(original);
          replacement[replacement.length - 1] = 0x89;
          await writeFile(path, replacement);
        }
        return stat(...statArgs);
      });
      return handle;
    });
    const result = await provider().inspect(selected(path));
    if (result.ok)
      throw Error("Changed source acquired a stable note identity");
    expect(projectAnalysisError(result.error).code).toBe("artifact_changed");
    expect(opened?.fd).toBe(-1);
  },
);

it("honors a pre-open cancellation without acquiring a descriptor", async () => {
  const { path } = await source();
  const controller = new AbortController();
  controller.abort({ reason: "cancel before file ownership" });
  const result = await provider().inspect(selected(path), {
    signal: controller.signal,
  });
  if (result.ok) throw Error("Pre-cancelled source returned a note report");
  expect(projectAnalysisError(result.error).code).toBe("cancelled");
  expect(result.error.cause).toBe(controller.signal.reason);
  expect(openMock).not.toHaveBeenCalled();
});

it("cancels while reading real bytes and closes before returning", async () => {
  const { path } = await source();
  const controller = new AbortController();
  const reason = { reason: "cancel after actual file-read bytes" };
  let opened: FileHandle | undefined;
  let observedBytes = 0;
  openMock.mockImplementation(async (...args) => {
    const handle = await actual.open(...args);
    opened = handle;
    const read = handle.read.bind(handle);
    vi.spyOn(handle, "read").mockImplementation(async (...readArgs) => {
      const result = await read(...readArgs);
      observedBytes += result.bytesRead;
      if (result.bytesRead > 0) controller.abort(reason);
      return result;
    });
    return handle;
  });
  const result = await provider().inspect(selected(path), {
    signal: controller.signal,
  });
  if (result.ok) throw Error("Read cancellation returned completed notes");
  expect(observedBytes).toBeGreaterThan(0);
  expect(projectAnalysisError(result.error).code).toBe("cancelled");
  expect(result.error.cause).toMatchObject({
    reason: "cancelled",
    cause: reason,
  });
  expect(opened?.fd).toBe(-1);
});

it("preserves a null cancellation reason after confirmed native close", async () => {
  const { path } = await source();
  const controller = new AbortController();
  let opened: FileHandle | undefined;
  openMock.mockImplementation(async (...args) => {
    const handle = await actual.open(...args);
    opened = handle;
    const close = handle.close.bind(handle);
    vi.spyOn(handle, "close").mockImplementation(async () => {
      await close();
      controller.abort(null);
    });
    return handle;
  });
  const result = await provider().inspect(selected(path), {
    signal: controller.signal,
  });
  if (result.ok) throw Error("Late cancellation returned successful notes");
  expect(projectAnalysisError(result.error).code).toBe("cancelled");
  expect(result.error.cause).toBeNull();
  expect(opened?.fd).toBe(-1);
});

it("retains the sticky close owner rather than admitting another source after invalidated close", async () => {
  const { path } = await source();
  const reader = new ElfNotesProvider();
  onTestFinished(() => reader.close().catch(() => undefined));
  let closeCalls = 0;
  const injected = new Error("native close rejected after invalidation");
  openMock.mockImplementation(async (...args) => {
    const handle = await actual.open(...args);
    const close = handle.close.bind(handle);
    vi.spyOn(handle, "close").mockImplementation(async () => {
      closeCalls += 1;
      await close();
      throw injected;
    });
    return handle;
  });
  const first = await reader.inspect(selected(path));
  if (first.ok) throw Error("Unconfirmed close returned successful notes");
  expect(first.error._tag).toBe("AnalysisOutputError");
  expect(first.error.cleanupIncomplete).toBe(true);
  expect(first.error.cleanupResources).toEqual([
    `stable artifact descriptor for ${path}`,
  ]);
  // The byte reader could not return a confirmed source to the note decoder.
  expect(first.error.partialObservation).toBeUndefined();
  const later = await reader.inspect(selected(path));
  if (later.ok)
    throw Error("A new source bypassed retained descriptor ownership");
  expect(later.error._tag).toBe("AnalysisOutputError");
  expect(later.error.cleanupIncomplete).toBe(true);
  expect(openMock).toHaveBeenCalledOnce();
  await expect(reader.close()).rejects.toMatchObject({
    cleanup: { resources: [`stable artifact descriptor for ${path}`] },
  });
  expect(closeCalls).toBe(1);
});
