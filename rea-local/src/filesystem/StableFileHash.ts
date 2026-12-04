import { createHash } from "node:crypto";
import { stat, type FileHandle } from "node:fs/promises";

import {
  openRegularFile,
  RegularFileChangedError,
  sameRegularFileState,
} from "./RegularFile.js";

/** Hash one regular file from its admitted descriptor and verify its path state. */
export const hashStableFile = async (
  path: string,
  signal?: AbortSignal,
): Promise<{ readonly sha256: string; readonly bytes: number }> => {
  const handle = await openRegularFile(path, {
    symlinks: "follow",
    signal,
  });
  try {
    return await hashOpenedRegularFile(handle, path, signal);
  } finally {
    await handle.close();
  }
};

/** Hash an already owned descriptor; the caller retains descriptor cleanup authority. */
export const hashOpenedRegularFile = async (
  handle: FileHandle,
  path: string,
  signal?: AbortSignal,
): Promise<{ readonly sha256: string; readonly bytes: number }> => {
  const result = await hashOpenedRegularFileRanges(handle, path, [], signal);
  return { sha256: result.sha256, bytes: result.bytes };
};

export interface StableHashRange {
  readonly offset: number;
  readonly length: number;
}
export interface StableFileRangeDigests {
  readonly sha256: string;
  readonly bytes: number;
  /** Digests preserve caller range order, independently of physical file order. */
  readonly rangeSha256: readonly string[];
}

/** Hash whole identity and declared slices in one bounded streaming pass. */
export const hashOpenedRegularFileRanges = async (
  handle: FileHandle,
  path: string,
  ranges: readonly StableHashRange[],
  signal?: AbortSignal,
): Promise<StableFileRangeDigests> => {
  const initial = await handle.stat();
  if (!Number.isSafeInteger(initial.size) || initial.size < 0)
    throw new RangeError(
      `Regular file size cannot be represented safely: ${path}`,
    );
  const hash = createHash("sha256");
  const slices = ranges.map((range) => {
    signal?.throwIfAborted();
    if (
      !Number.isSafeInteger(range.offset) ||
      !Number.isSafeInteger(range.length) ||
      range.offset < 0 ||
      range.length < 0 ||
      !Number.isSafeInteger(range.offset + range.length) ||
      range.offset + range.length > initial.size
    )
      throw new RangeError(`Hash slice is outside the regular file: ${path}`);
    return {
      start: range.offset,
      end: range.offset + range.length,
      hash: createHash("sha256"),
    };
  });
  const chunk = Buffer.allocUnsafe(64 * 1024);
  let position = 0;
  while (position <= initial.size) {
    signal?.throwIfAborted();
    const length = Math.min(chunk.length, initial.size - position + 1);
    if (length <= 0) break;
    const read = await handle.read(chunk, 0, length, position);
    signal?.throwIfAborted();
    if (read.bytesRead === 0) break;
    hash.update(chunk.subarray(0, read.bytesRead));
    for (const slice of slices) {
      const start = Math.max(position, slice.start);
      const end = Math.min(position + read.bytesRead, slice.end);
      if (start < end)
        slice.hash.update(chunk.subarray(start - position, end - position));
    }
    position += read.bytesRead;
    if (position > initial.size) throw new RegularFileChangedError(path);
  }
  signal?.throwIfAborted();
  const [opened, currentPath] = await Promise.all([handle.stat(), stat(path)]);
  signal?.throwIfAborted();
  if (
    position !== initial.size ||
    !sameRegularFileState(initial, opened) ||
    !sameRegularFileState(initial, currentPath)
  )
    throw new RegularFileChangedError(path);
  return {
    sha256: hash.digest("hex"),
    bytes: position,
    rangeSha256: slices.map((slice) => slice.hash.digest("hex")),
  };
};
