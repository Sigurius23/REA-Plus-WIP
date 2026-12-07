import {
  lstat,
  mkdtemp,
  open,
  rm,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { BigIntStats } from "node:fs";
import type { FileHandle } from "node:fs/promises";
import { expect, it } from "vitest";
import { readStableArtifact } from "./readStableArtifact.js";
import { ArtifactResourceScope } from "./ArtifactResourceScope.js";

const checkChange = async (
  stage: "before-open" | "after-read" | "symlink-replacement",
): Promise<void> => {
  const root = await mkdtemp(join(tmpdir(), "rea-stable-read-"));
  const path = join(root, "selected");
  await writeFile(path, "original evidence");
  let inspected = 0;
  try {
    const reading = readStableArtifact(path, 1024, undefined, {
      async lstat(selected) {
        inspected++;
        if (stage === "after-read" && inspected === 2) await unlink(selected);
        const stat = await lstat(selected, { bigint: true });
        if (inspected === 1 && stage !== "after-read") {
          await unlink(selected);
          if (stage === "symlink-replacement")
            await symlink("missing", selected);
        }
        return stat;
      },
      open,
    });
    await expect(reading).rejects.toMatchObject({ reason: "integrity" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
};

it.each(["before-open", "after-read"] as const)(
  "retains an actual post-validation %s change as integrity failure",
  checkChange,
);

it.skipIf(process.platform === "win32")(
  "retains a post-validation symlink replacement as an integrity failure",
  () => checkChange("symlink-replacement"),
);

it("keeps initially missing inputs distinguishable from later changes", async () => {
  const root = await mkdtemp(join(tmpdir(), "rea-stable-missing-"));
  try {
    await expect(
      readStableArtifact(join(root, "missing"), 1024),
    ).rejects.toMatchObject({ code: "ENOENT" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

const scopedFileSystem = (
  stage: "success" | "admission" | "integrity" | "cancelled" | "permission",
) => {
  const contents = Buffer.from("selected evidence");
  const controller = new AbortController();
  const initial = {
    dev: 1n,
    ino: 2n,
    size: BigInt(contents.length),
    mtimeNs: 3n,
    ctimeNs: 4n,
    isFile: () => true,
    isSymbolicLink: () => false,
  } as BigIntStats;
  let inspections = 0;
  let closeAttempts = 0;
  const file = {
    fd: 17,
    async stat() {
      if (stage === "permission")
        throw Object.assign(new Error("descriptor access denied"), {
          code: "EACCES",
        });
      return stage === "admission" ? { ...initial, ino: 9n } : initial;
    },
    async read(
      buffer: Buffer,
      offset: number,
      length: number,
      position: number,
    ) {
      if (stage === "cancelled") controller.abort();
      const bytesRead = Math.min(
        length,
        Math.max(0, contents.length - position),
      );
      contents.copy(buffer, offset, position, position + bytesRead);
      return { bytesRead, buffer };
    },
    async close() {
      closeAttempts++;
      if (closeAttempts === 1) throw new Error("transient close failure");
      file.fd = -1;
    },
  };
  return {
    signal: controller.signal,
    fileSystem: {
      async lstat() {
        inspections++;
        return stage === "integrity" && inspections === 2
          ? { ...initial, ino: 9n }
          : initial;
      },
      async open() {
        return file as unknown as FileHandle;
      },
    },
    closeAttempts: () => closeAttempts,
  };
};

it.each([
  ["success", "io"],
  ["admission", "integrity"],
  ["integrity", "integrity"],
  ["cancelled", "cancelled"],
  ["permission", "io"],
] as const)(
  "retains the descriptor and primary %s outcome when scoped cleanup fails",
  async (stage, reason) => {
    const fixture = scopedFileSystem(stage);
    const scope = new ArtifactResourceScope();
    const path = "/selected-evidence";
    const reading = scope.run(() =>
      readStableArtifact(path, 1024, fixture.signal, fixture.fileSystem, scope),
    );
    await expect(reading).rejects.toMatchObject({
      reason,
      message:
        stage === "success"
          ? "transient close failure"
          : stage === "admission"
            ? `Artifact changed before open: ${path}`
            : stage === "integrity"
              ? `Artifact changed during read: ${path}`
              : stage === "cancelled"
                ? "Artifact read cancelled"
                : "descriptor access denied",
      cleanup: {
        reason: "transient close failure",
        resources: [`stable artifact descriptor for ${path}`],
      },
    });
    expect(fixture.closeAttempts()).toBe(1);
    await scope.close();
    expect(fixture.closeAttempts()).toBe(2);
    await scope.close();
    expect(fixture.closeAttempts()).toBe(2);
  },
);
