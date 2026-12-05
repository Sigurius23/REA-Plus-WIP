import type { FileHandle } from "node:fs/promises";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AvailableGhidraInstallation } from "./GhidraInstallation.js";
import { resolveGhidraRiscvSoftFloatModule } from "./GhidraRiscvSoftFloat.js";

const io = vi.hoisted(() => ({
  open: vi.fn(),
  realpath: vi.fn(),
  lstat: vi.fn(),
}));
vi.mock("../filesystem/RegularFile.js", async (original) => ({
  ...(await original<typeof import("../filesystem/RegularFile.js")>()),
  openRegularFile: io.open,
}));
vi.mock("node:fs/promises", async (original) => ({
  ...(await original<typeof import("node:fs/promises")>()),
  realpath: io.realpath,
  lstat: io.lstat,
}));

const installation = (
  change: Partial<AvailableGhidraInstallation> = {},
): AvailableGhidraInstallation => ({
  status: "available",
  platform: "darwin",
  architecture: "arm64",
  installDir: "/selected/ghidra",
  analyzeHeadlessPath: "/selected/ghidra/support/analyzeHeadless",
  applicationPropertiesPath: "/selected/ghidra/Ghidra/application.properties",
  nativeDecompilerPath: "/selected/ghidra/decompile",
  providerVersion: "12.1.4",
  javaHome: "/selected/jdk",
  javaVersion: "27",
  javaCommand: "/selected/jdk/bin/java",
  checks: [],
  ...change,
});

beforeEach(() => {
  vi.resetAllMocks();
  io.realpath.mockResolvedValue("/selected/ghidra");
});

describe("private RV32 compiler resource admission", () => {
  it.each([{ platform: "win32" }, { providerVersion: "12.1.3" }] as const)(
    "refuses an unqualified host or resource release before reading files: %j",
    async (change) => {
      const result = await resolveGhidraRiscvSoftFloatModule(
        installation(change),
      );
      expect(result.ok).toBe(false);
      expect(io.open).not.toHaveBeenCalled();
      expect(io.realpath).not.toHaveBeenCalled();
    },
  );

  it("preserves cancellation before filesystem work", async () => {
    const controller = new AbortController();
    controller.abort(new Error("cancel compiler module"));
    const result = await resolveGhidraRiscvSoftFloatModule(
      installation(),
      controller.signal,
    );
    expect(result).toMatchObject({
      ok: false,
      error: { _tag: "AnalysisCancelledError" },
    });
    expect(io.open).not.toHaveBeenCalled();
    expect(io.realpath).not.toHaveBeenCalled();
  });

  it("rejects a caller-sized resource before any content read and closes its descriptor", async () => {
    const file = {
      fd: 41,
      stat: vi.fn().mockResolvedValue({ size: Number.MAX_SAFE_INTEGER }),
      read: vi.fn(),
      close: vi.fn().mockResolvedValue(undefined),
    };
    io.open.mockResolvedValue(file as unknown as FileHandle);
    const result = await resolveGhidraRiscvSoftFloatModule(installation());
    expect(result).toMatchObject({
      ok: false,
      error: { message: expect.stringContaining("qualified 1349-byte extent") },
    });
    expect(file.read).not.toHaveBeenCalled();
    expect(file.close).toHaveBeenCalledOnce();
    expect(io.open).toHaveBeenCalledWith(
      "/selected/ghidra/Ghidra/Processors/RISCV/data/languages/riscv.ldefs",
      expect.objectContaining({ symlinks: "reject" }),
    );
  });

  it("retains a failed close owner and its primary admission failure", async () => {
    const closeError = new Error("descriptor close not confirmed");
    const file = {
      fd: 42,
      stat: vi.fn().mockResolvedValue({ size: 0 }),
      read: vi.fn(),
      close: vi.fn().mockRejectedValue(closeError),
    };
    io.open.mockResolvedValue(file as unknown as FileHandle);
    const result = await resolveGhidraRiscvSoftFloatModule(installation());
    if (result.ok) throw Error("Unexpected module admission");
    const failure: unknown = result.error.cause;
    expect(failure).toMatchObject({
      name: "SoftFloatResourceCloseFailure",
      cleanupCause: closeError,
      owner: { handle: file },
      outcome: { kind: "failed", cause: expect.any(Error) },
      cause: expect.objectContaining({
        message: expect.stringContaining("qualified 1349-byte extent"),
      }),
    });
    expect(file.close).toHaveBeenCalledOnce();
    expect(file.read).not.toHaveBeenCalled();
  });
});
