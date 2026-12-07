import { createHash } from "node:crypto";
import { constants, type BigIntStats } from "node:fs";
import { lstat, open, type FileHandle } from "node:fs/promises";
import { OwnedFileHandle } from "../filesystem/OwnedFileHandle.js";
import { readFileHandleChunks } from "../filesystem/readFileHandleChunks.js";
import { ArtifactReaderFailure } from "./ArtifactReader.js";
import type {
  ArtifactCleanupAttempt,
  ArtifactResourceScope,
} from "./ArtifactResourceScope.js";

/** Filesystem boundary for stable reads, including deterministic replacement probes. */
export interface StableArtifactFileSystem {
  lstat(path: string): Promise<BigIntStats>;
  open(path: string, flags: number): Promise<FileHandle>;
}

const FILE_SYSTEM: StableArtifactFileSystem = {
  lstat: (path) => lstat(path, { bigint: true }),
  open,
};

const afterValidation = async <T>(
  path: string,
  stage: string,
  read: () => Promise<T>,
): Promise<T> => {
  try {
    return await read();
  } catch (cause) {
    if (
      cause instanceof Error &&
      "code" in cause &&
      ["ENOENT", "ENOTDIR", "ELOOP"].includes(String(cause.code))
    )
      throw new ArtifactReaderFailure(
        "integrity",
        `Artifact changed ${stage}: ${path}`,
        { cause },
      );
    throw cause;
  }
};

/** Read one bounded regular file and reject replacement or in-place changes. */
// oxlint-disable-next-line max-params -- preserve the existing filesystem seam while adding caller-owned cleanup.
export const readStableArtifact = async (
  path: string,
  maximumBytes: number,
  signal?: AbortSignal,
  fileSystem: StableArtifactFileSystem = FILE_SYSTEM,
  resourceScope?: ArtifactResourceScope,
): Promise<{ readonly bytes: Buffer; readonly sha256: string }> => {
  signal?.throwIfAborted();
  const before = await fileSystem.lstat(path);
  if (!before.isFile() || before.isSymbolicLink())
    throw new ArtifactReaderFailure(
      "path",
      `Expected a regular file without a symlink: ${path}`,
    );
  if (before.size > BigInt(maximumBytes))
    throw new ArtifactReaderFailure(
      "limit",
      `Selected artifact exceeds ${String(maximumBytes)} bytes: ${path}`,
    );
  const file = await afterValidation(path, "before open", () =>
    fileSystem.open(
      path,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    ),
  );
  const owner = new OwnedFileHandle(file);
  let outcome:
    | {
        readonly kind: "completed";
        readonly value: { readonly bytes: Buffer; readonly sha256: string };
      }
    | { readonly kind: "failed"; readonly cause: unknown };
  let cleanup: ArtifactCleanupAttempt | undefined;
  const resource = `stable artifact descriptor for ${path}`;
  try {
    outcome = {
      kind: "completed",
      value: await readOpenedArtifact(file, {
        path,
        maximumBytes,
        before,
        fileSystem,
        signal,
      }),
    };
  } catch (cause: unknown) {
    const primary =
      signal?.aborted === true &&
      (cause === signal.reason ||
        (cause instanceof Error && cause.name === "AbortError"))
        ? new ArtifactReaderFailure("cancelled", "Artifact read cancelled", {
            cause: signal.reason,
          })
        : cause;
    outcome = { kind: "failed", cause: primary };
  } finally {
    if (resourceScope === undefined) {
      await owner.close();
    } else {
      cleanup = await resourceScope.release({
        kind: "file-handle",
        resource,
        handle: owner,
      });
    }
  }
  if (cleanup?.kind === "failed")
    throw ArtifactReaderFailure.withCleanup(
      outcome.kind === "failed" ? outcome.cause : cleanup.cause,
      ArtifactReaderFailure.cleanupObservation(cleanup.cause, resource),
    );
  if (outcome.kind === "failed") throw outcome.cause;
  return outcome.value;
};

const readOpenedArtifact = async (
  file: FileHandle,
  {
    path,
    maximumBytes,
    before,
    fileSystem,
    signal,
  }: {
    readonly path: string;
    readonly maximumBytes: number;
    readonly before: BigIntStats;
    readonly fileSystem: StableArtifactFileSystem;
    readonly signal: AbortSignal | undefined;
  },
): Promise<{ readonly bytes: Buffer; readonly sha256: string }> => {
  const initial = await file.stat({ bigint: true });
  if (
    !initial.isFile() ||
    initial.dev !== before.dev ||
    initial.ino !== before.ino
  )
    throw new ArtifactReaderFailure(
      "integrity",
      `Artifact changed before open: ${path}`,
    );
  const chunks: Buffer[] = [];
  let count = 0;
  // A FileHandle-bound ReadStream may close the descriptor from destroy/error
  // handling even with autoClose:false. Positional reads leave one close owner.
  for await (const chunk of readFileHandleChunks(file, { signal })) {
    signal?.throwIfAborted();
    const value: unknown = chunk;
    if (!Buffer.isBuffer(value))
      throw new ArtifactReaderFailure(
        "format",
        `Artifact stream did not return bytes: ${path}`,
      );
    const bytes = value;
    count += bytes.length;
    if (count > maximumBytes)
      throw new ArtifactReaderFailure(
        "limit",
        `Selected artifact grew beyond its byte limit: ${path}`,
      );
    chunks.push(bytes);
  }
  const after = await file.stat({ bigint: true });
  const current = await afterValidation(path, "during read", () =>
    fileSystem.lstat(path),
  );
  if (
    [after, current].some(
      (stat) =>
        !stat.isFile() ||
        stat.dev !== initial.dev ||
        stat.ino !== initial.ino ||
        stat.size !== initial.size ||
        stat.mtimeNs !== initial.mtimeNs ||
        stat.ctimeNs !== initial.ctimeNs,
    ) ||
    BigInt(count) !== initial.size
  )
    throw new ArtifactReaderFailure(
      "integrity",
      `Artifact changed during read: ${path}`,
    );
  const bytes = Buffer.concat(chunks, count);
  return { bytes, sha256: createHash("sha256").update(bytes).digest("hex") };
};
