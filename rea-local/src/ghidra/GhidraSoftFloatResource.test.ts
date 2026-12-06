import type { Stats } from "node:fs";
import type { FileHandle } from "node:fs/promises";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  ghidraCompilerResourceDigest,
  readQualifiedGhidraCompilerResource,
  snapshotGhidraCompilerDataModule,
} from "./GhidraSoftFloatResource.js";

const io = vi.hoisted(() => ({
  open: vi.fn(),
  realpath: vi.fn(),
  lstat: vi.fn(),
  mkdir: vi.fn(),
  writeFile: vi.fn(),
}));
vi.mock("../filesystem/RegularFile.js", async (original) => ({
  ...(await original<typeof import("../filesystem/RegularFile.js")>()),
  openRegularFile: io.open,
}));
vi.mock("node:fs/promises", async (original) => ({
  ...(await original<typeof import("node:fs/promises")>()),
  realpath: io.realpath,
  lstat: io.lstat,
  mkdir: io.mkdir,
  writeFile: io.writeFile,
}));

const contents = Buffer.from("pinned data");
const source = {
  relative_path: "Ghidra/Processors/Selected/data/languages/selected.sla",
  bytes: contents.length,
  sha256: ghidraCompilerResourceDigest(contents),
};
const metadata = (change: Partial<Stats> = {}): Stats =>
  ({
    dev: 1,
    ino: 2,
    mode: 0o100644,
    size: contents.length,
    mtimeMs: 3,
    ctimeMs: 4,
    isFile: () => true,
    ...change,
  }) as Stats;
const descriptor = (bytes = contents) => ({
  fd: 41,
  stat: vi.fn().mockResolvedValue(metadata()),
  read: vi
    .fn()
    .mockImplementation(
      async (
        buffer: Buffer,
        offset: number,
        length: number,
        position: number,
      ) => {
        const bytesRead = bytes.copy(
          buffer,
          offset,
          position,
          position + Math.min(length, 2),
        );
        return { bytesRead, buffer };
      },
    ),
  close: vi.fn().mockResolvedValue(undefined),
});

beforeEach(() => {
  vi.resetAllMocks();
  io.realpath.mockResolvedValue("/selected/ghidra");
  io.lstat.mockResolvedValue(metadata());
  io.mkdir.mockResolvedValue(undefined);
  io.writeFile.mockResolvedValue(undefined);
});

describe("qualified private compiler resource ownership", () => {
  it("reads only the pinned extent plus EOF and awaits descriptor cleanup", async () => {
    const file = descriptor();
    io.open.mockResolvedValue(file as unknown as FileHandle);
    await expect(
      readQualifiedGhidraCompilerResource(
        "/selected/ghidra",
        source,
        "Selected",
      ),
    ).resolves.toEqual(contents);
    expect(io.open).toHaveBeenCalledWith(
      `/selected/ghidra/${source.relative_path}`,
      { symlinks: "reject", signal: undefined },
    );
    const lastRead = file.read.mock.calls.at(-1);
    expect(lastRead?.[0]).toHaveLength(source.bytes + 1);
    expect(lastRead?.slice(1)).toEqual([source.bytes, 1, source.bytes]);
    expect(file.close).toHaveBeenCalledOnce();
    expect(file.stat).toHaveBeenCalledTimes(2);
  });

  it.each([
    {
      name: "short read",
      bytes: contents.subarray(0, -1),
      error: "changed while being read",
    },
    {
      name: "growth past the admitted extent",
      bytes: Buffer.concat([contents, Buffer.from("!")]),
      error: "changed while being read",
    },
    {
      name: "same-extent content modification",
      bytes: Buffer.from("pinned evil"),
      error: "differs from the qualified stock",
    },
  ])("rejects $name and closes the source", async ({ bytes, error }) => {
    const file = descriptor(bytes);
    io.open.mockResolvedValue(file as unknown as FileHandle);
    await expect(
      readQualifiedGhidraCompilerResource(
        "/selected/ghidra",
        source,
        "Selected",
      ),
    ).rejects.toThrow(error);
    expect(file.close).toHaveBeenCalledOnce();
  });

  it.each(["descriptor", "path"] as const)(
    "rejects changed %s identity after reading",
    async (boundary) => {
      const file = descriptor();
      io.open.mockResolvedValue(file as unknown as FileHandle);
      if (boundary === "descriptor")
        file.stat
          .mockResolvedValueOnce(metadata())
          .mockResolvedValueOnce(metadata({ mtimeMs: 5 }));
      else io.lstat.mockResolvedValue(metadata({ ino: 9 }));
      await expect(
        readQualifiedGhidraCompilerResource(
          "/selected/ghidra",
          source,
          "Selected",
        ),
      ).rejects.toMatchObject({ name: "RegularFileChangedError" });
      expect(file.close).toHaveBeenCalledOnce();
    },
  );

  it("refuses an unqualified large source before allocating or reading its contents", async () => {
    const file = descriptor();
    file.stat.mockResolvedValue(metadata({ size: Number.MAX_SAFE_INTEGER }));
    io.open.mockResolvedValue(file as unknown as FileHandle);
    await expect(
      readQualifiedGhidraCompilerResource(
        "/selected/ghidra",
        source,
        "Selected",
      ),
    ).rejects.toThrow(`qualified ${source.bytes}-byte extent`);
    expect(file.read).not.toHaveBeenCalled();
    expect(file.close).toHaveBeenCalledOnce();
  });

  it("retains the source owner and completed bytes when close cannot be confirmed", async () => {
    const file = descriptor();
    const closeError = Error("close unconfirmed");
    file.close.mockRejectedValue(closeError);
    io.open.mockResolvedValue(file as unknown as FileHandle);
    await expect(
      readQualifiedGhidraCompilerResource(
        "/selected/ghidra",
        source,
        "Selected",
      ),
    ).rejects.toMatchObject({
      name: "SoftFloatResourceCloseFailure",
      cause: closeError,
      cleanupCause: closeError,
      owner: { handle: file },
      outcome: { kind: "complete", bytes: contents },
    });
  });

  it("retains mid-read cancellation as the primary failure if cleanup also fails", async () => {
    const controller = new AbortController();
    const cancelled = Error("cancel source read");
    const closeError = Error("close unconfirmed");
    const file = descriptor();
    file.read.mockImplementationOnce(async () => {
      controller.abort(cancelled);
      return { bytesRead: 0 };
    });
    file.close.mockRejectedValue(closeError);
    io.open.mockResolvedValue(file as unknown as FileHandle);
    await expect(
      readQualifiedGhidraCompilerResource(
        "/selected/ghidra",
        source,
        "Selected",
        controller.signal,
      ),
    ).rejects.toMatchObject({
      cause: cancelled,
      cleanupCause: closeError,
      owner: { handle: file },
      outcome: { kind: "failed", cause: cancelled },
    });
    expect(file.close).toHaveBeenCalledOnce();
  });
});

describe("private data-only compiler module snapshots", () => {
  const request = () => ({
    installationRoot: "/selected/ghidra",
    runtimeRoot: "/private/runtime",
    moduleDirectory: "selected-module",
    resourceName: "Selected",
    sources: { decoder: source },
    files: (sources: { readonly decoder: Buffer }) =>
      [
        ["data/languages/selected.sla", sources.decoder],
        ["data/languages/selected.ldefs", "qualified definitions"],
        ["Module.manifest", ""],
      ] as const,
  });

  it("revalidates sources before exclusive writes with an immutable decoder", async () => {
    const file = descriptor();
    io.open.mockResolvedValue(file as unknown as FileHandle);
    await expect(snapshotGhidraCompilerDataModule(request())).resolves.toBe(
      "/private/runtime/selected-module",
    );
    expect(file.close).toHaveBeenCalledOnce();
    expect(io.mkdir.mock.invocationCallOrder[0]).toBeGreaterThan(
      file.close.mock.invocationCallOrder[0]!,
    );
    expect(io.mkdir.mock.calls).toEqual([
      ["/private/runtime/selected-module", { mode: 0o700 }],
      [
        "/private/runtime/selected-module/data/languages",
        { recursive: true, mode: 0o700 },
      ],
    ]);
    expect(io.writeFile.mock.calls).toEqual([
      [
        "/private/runtime/selected-module/data/languages/selected.sla",
        contents,
        { flag: "wx", mode: 0o400 },
      ],
      [
        "/private/runtime/selected-module/data/languages/selected.ldefs",
        "qualified definitions",
        { flag: "wx", mode: 0o600 },
      ],
      [
        "/private/runtime/selected-module/Module.manifest",
        "",
        { flag: "wx", mode: 0o600 },
      ],
    ]);
  });

  it.each(["source", "generation"] as const)(
    "does not expose a module after %s qualification fails",
    async (failure) => {
      const file = descriptor();
      io.open.mockResolvedValue(file as unknown as FileHandle);
      const input = request();
      if (failure === "source")
        file.stat.mockResolvedValue(metadata({ size: 0 }));
      else
        input.files = () => {
          throw Error("generated bytes differ");
        };
      await expect(snapshotGhidraCompilerDataModule(input)).rejects.toThrow();
      expect(file.close).toHaveBeenCalledOnce();
      expect(io.mkdir).not.toHaveBeenCalled();
      expect(io.writeFile).not.toHaveBeenCalled();
    },
  );

  it("rejects noncanonical installation roots before reading", async () => {
    io.realpath.mockResolvedValue("/different/ghidra");
    await expect(snapshotGhidraCompilerDataModule(request())).rejects.toThrow(
      "canonical installation roots",
    );
    expect(io.open).not.toHaveBeenCalled();
    expect(io.mkdir).not.toHaveBeenCalled();
  });

  it("stops writes after cancellation while leaving runtime cleanup with its caller", async () => {
    const file = descriptor();
    io.open.mockResolvedValue(file as unknown as FileHandle);
    const controller = new AbortController();
    const cancelled = Error("cancel module write");
    io.writeFile.mockImplementationOnce(async () => {
      controller.abort(cancelled);
    });
    await expect(
      snapshotGhidraCompilerDataModule(request(), controller.signal),
    ).rejects.toBe(cancelled);
    expect(io.writeFile).toHaveBeenCalledOnce();
  });
});
