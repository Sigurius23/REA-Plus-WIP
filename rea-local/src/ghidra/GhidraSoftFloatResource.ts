import { createHash } from "node:crypto";
import { lstat, mkdir, realpath, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";

import { OwnedFileHandle } from "../filesystem/OwnedFileHandle.js";
import {
  openRegularFile,
  RegularFileChangedError,
  sameRegularFileState,
} from "../filesystem/RegularFile.js";

export interface QualifiedGhidraCompilerResource {
  readonly relative_path: string;
  readonly bytes: number;
  readonly sha256: string;
}

export const ghidraCompilerResourceDigest = (value: string | Buffer): string =>
  createHash("sha256").update(value).digest("hex");

/** A failed close remains owned, and cannot replace a primary read failure. */
class SoftFloatResourceCloseFailure extends Error {
  readonly path: string;

  constructor(
    resource: { readonly name: string; readonly path: string },
    readonly owner: OwnedFileHandle,
    readonly outcome:
      | { readonly kind: "complete" }
      | { readonly kind: "failed"; readonly cause: unknown },
    readonly cleanupCause: unknown,
  ) {
    super(
      `${resource.name} compiler resource close was not confirmed: ${resource.path}`,
      {
        cause: outcome.kind === "failed" ? outcome.cause : cleanupCause,
      },
    );
    this.path = resource.path;
    this.name = "SoftFloatResourceCloseFailure";
  }
}

/** Read one fixed qualified extent, including descriptor/path stability and EOF. */
export const readQualifiedGhidraCompilerResource = async (
  root: string,
  source: QualifiedGhidraCompilerResource,
  resourceName: string,
  signal?: AbortSignal,
): Promise<Buffer> => {
  signal?.throwIfAborted();
  const path = join(root, source.relative_path);
  const file = await openRegularFile(path, { symlinks: "reject", signal });
  const owner = new OwnedFileHandle(file);
  let outcome:
    | { readonly kind: "complete"; readonly bytes: Buffer }
    | { readonly kind: "failed"; readonly cause: unknown };
  try {
    const initial = await file.stat();
    signal?.throwIfAborted();
    if (initial.size !== source.bytes)
      throw new Error(
        `${resourceName} compiler resource does not match the qualified ${source.bytes}-byte extent: ${path}`,
      );
    const buffer = Buffer.alloc(source.bytes + 1);
    let position = 0;
    while (position <= source.bytes) {
      signal?.throwIfAborted();
      const read = await file.read(
        buffer,
        position,
        buffer.length - position,
        position,
      );
      signal?.throwIfAborted();
      if (read.bytesRead === 0) break;
      position += read.bytesRead;
      if (position > source.bytes) throw new RegularFileChangedError(path);
    }
    if (
      position !== source.bytes ||
      !sameRegularFileState(initial, await file.stat()) ||
      !sameRegularFileState(initial, await lstat(path))
    )
      throw new RegularFileChangedError(path);
    const bytes = buffer.subarray(0, position);
    if (ghidraCompilerResourceDigest(bytes) !== source.sha256)
      throw new Error(
        `${resourceName} compiler resource content differs from the qualified stock Ghidra 12.1.4 resource: ${path}`,
      );
    outcome = { kind: "complete", bytes };
  } catch (cause: unknown) {
    outcome = { kind: "failed", cause };
  }
  try {
    await owner.close();
  } catch (cleanupCause: unknown) {
    throw new SoftFloatResourceCloseFailure(
      { name: resourceName, path },
      owner,
      outcome,
      cleanupCause,
    );
  }
  if (outcome.kind === "failed") throw outcome.cause;
  signal?.throwIfAborted();
  return outcome.bytes;
};

/** Verify all source bytes before making the caller-owned data module discoverable. */
export const snapshotGhidraCompilerDataModule = async <Key extends string>(
  input: {
    readonly installationRoot: string;
    readonly runtimeRoot: string;
    readonly moduleDirectory: string;
    readonly resourceName: string;
    readonly sources: Readonly<Record<Key, QualifiedGhidraCompilerResource>>;
    readonly files: (
      sources: Readonly<Record<Key, Buffer>>,
    ) => readonly (readonly [relativePath: string, content: string | Buffer])[];
  },
  signal?: AbortSignal,
): Promise<string> => {
  signal?.throwIfAborted();
  if (
    !isAbsolute(input.runtimeRoot) ||
    (await realpath(input.installationRoot)) !== input.installationRoot
  )
    throw new Error(
      `${input.resourceName} compiler module requires absolute private and canonical installation roots.`,
    );
  const sources = {} as Record<Key, Buffer>;
  for (const key of Object.keys(input.sources) as Key[])
    sources[key] = await readQualifiedGhidraCompilerResource(
      input.installationRoot,
      input.sources[key],
      input.resourceName,
      signal,
    );
  // Generation can fail independently of source admission; finish it before mkdir.
  const files = input.files(sources);
  signal?.throwIfAborted();
  const moduleRoot = join(input.runtimeRoot, input.moduleDirectory);
  await mkdir(moduleRoot, { mode: 0o700 });
  await mkdir(join(moduleRoot, "data/languages"), {
    recursive: true,
    mode: 0o700,
  });
  for (const [relative, content] of files) {
    signal?.throwIfAborted();
    await writeFile(join(moduleRoot, relative), content, {
      flag: "wx",
      // An immutable compiled SLA prevents recompilation with absent private sources.
      mode: relative.endsWith(".sla") ? 0o400 : 0o600,
    });
  }
  signal?.throwIfAborted();
  return moduleRoot;
};
