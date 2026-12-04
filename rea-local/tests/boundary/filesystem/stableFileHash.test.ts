import { createHash } from "node:crypto";
import { open, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { hashOpenedRegularFileRanges } from "../../../src/filesystem/StableFileHash.js";
import { createTestTempDirectory } from "../../fixtures/temporaryDirectory.js";

it("streams overlapping, nonmonotonic, cross-chunk and empty slices in caller order", async () => {
  const root = await createTestTempDirectory("rea-hash-slices-");
  const path = join(root, "source.bin");
  const bytes = Buffer.from(
    Array.from({ length: 131091 }, (_, index) => index % 251),
  );
  await writeFile(path, bytes);
  const ranges = [
    { offset: 131080, length: 11 },
    { offset: 65530, length: 21 },
    { offset: 0, length: bytes.length },
    { offset: 65536, length: 0 },
    { offset: 65535, length: 2 },
  ];
  const digest = (value: Uint8Array) =>
    createHash("sha256").update(value).digest("hex");
  const handle = await open(path, "r");
  try {
    expect(await hashOpenedRegularFileRanges(handle, path, ranges)).toEqual({
      sha256: digest(bytes),
      bytes: bytes.length,
      rangeSha256: ranges.map(({ offset, length }) =>
        digest(bytes.subarray(offset, offset + length)),
      ),
    });
    // Hashing borrows the descriptor; it cannot close its caller's resource.
    expect((await handle.stat()).size).toBe(bytes.length);
    for (const range of [
      { offset: -1, length: 1 },
      { offset: 0, length: 1.5 },
      { offset: bytes.length, length: 1 },
      { offset: Number.MAX_SAFE_INTEGER, length: 1 },
    ])
      await expect(
        hashOpenedRegularFileRanges(handle, path, [range]),
      ).rejects.toBeInstanceOf(RangeError);
    const controller = new AbortController();
    controller.abort(new Error("source hash cancelled"));
    await expect(
      hashOpenedRegularFileRanges(handle, path, ranges, controller.signal),
    ).rejects.toThrow("source hash cancelled");
  } finally {
    await handle.close();
  }
});
