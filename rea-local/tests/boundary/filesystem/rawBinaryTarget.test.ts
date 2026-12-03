import { createHash } from "node:crypto";
import { writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { parseBinaryTarget } from "../../../src/application/BinaryTargetResolver.js";
import {
  snapshotTarget,
  snapshotMatchesTarget,
} from "../../../src/domain/analysisSnapshot.js";
import { createTestTempDirectory } from "../../fixtures/temporaryDirectory.js";

it("keeps independent raw mapping and original declarations in stable target/snapshot identity", async () => {
  const root = await createTestTempDirectory("rea-raw-target-");
  const path = join(root, "misleading.js");
  const bytes = Buffer.concat([
    Buffer.alloc(16, 0x7f),
    Buffer.from("b82a000000c3", "hex"),
  ]);
  await writeFile(path, bytes);
  const selected = await parseBinaryTarget(path, {
    formatHint: "raw-binary",
    rawBinarySelection: {
      architecture: "x86",
      load_address: "0x00001000",
      entry_point: "0x00001010",
    },
  });
  if (!selected.ok) throw selected.error;
  expect(selected.value).toMatchObject({
    format: "raw-binary",
    architecture: "x86",
    sha256: createHash("sha256").update(bytes).digest("hex"),
    rawBinary: {
      loadAddress: "0x1000",
      loadAddressSource: "0x00001000",
      entryPoint: "0x1010",
      entryPointSource: "0x00001010",
      fileBytes: bytes.length,
    },
  });
  const snapshot = snapshotTarget(selected.value);
  expect(snapshotMatchesTarget(snapshot, selected.value)).toBe(true);
  const relocated = await parseBinaryTarget(path, {
    formatHint: "raw-binary",
    rawBinarySelection: {
      architecture: "x86",
      load_address: "0x2000",
      entry_point: "0x2010",
    },
  });
  if (!relocated.ok) throw relocated.error;
  expect(relocated.value.sha256).toBe(selected.value.sha256);
  expect(snapshotMatchesTarget(snapshot, relocated.value)).toBe(false);
  expect(await readFile(path)).toEqual(bytes);
  const detected = await parseBinaryTarget(path);
  expect(detected.ok && detected.value.format).not.toBe("raw-binary");
});

it("refuses missing/irrelevant declarations, non-files and empty raw images", async () => {
  const root = await createTestTempDirectory("rea-raw-refuse-");
  const path = join(root, "empty.bin");
  await writeFile(path, Buffer.alloc(0));
  const selection = {
    architecture: "x86",
    load_address: "0x1000",
    entry_point: "0x1000",
  } as const;
  for (const [file, options] of [
    [path, { rawBinarySelection: selection }],
    [path, { formatHint: "raw-binary" }],
    [root, { formatHint: "raw-binary", rawBinarySelection: selection }],
    [path, { formatHint: "raw-binary", rawBinarySelection: selection }],
  ] as const) {
    expect(await parseBinaryTarget(file, options)).toMatchObject({
      ok: false,
      error: { _tag: "BinaryTargetError" },
    });
  }
});
