import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { parseBinaryTarget } from "../../../src/application/BinaryTargetResolver.js";
import {
  snapshotMatchesTarget,
  snapshotTarget,
} from "../../../src/domain/analysisSnapshot.js";
import { buildDolFixture } from "../../../src/domain/gamecubeDol.fixture.js";
import { createTestTempDirectory } from "../../fixtures/temporaryDirectory.js";

it("keeps explicit DOL interpretation, raw header and caller presence in target identity", async () => {
  const root = await createTestTempDirectory("rea-dol-target-");
  const path = join(root, "control.dol");
  const bytes = buildDolFixture();
  bytes[255] = 0xa5;
  await writeFile(path, bytes);
  const plain = await parseBinaryTarget(path, { formatHint: "gamecube-dol" });
  const alias = await parseBinaryTarget(path, {
    formatHint: "gamecube-dol",
    loadSelection: { entry_point: "0x0000000080003100" },
  });
  if (!plain.ok) throw plain.error;
  if (!alias.ok) throw alias.error;
  expect(alias.value).toMatchObject({
    format: "gamecube-dol",
    architecture: "powerpc",
    sha256: createHash("sha256").update(bytes).digest("hex"),
    gamecubeDol: {
      requestedEntryPoint: "0x0000000080003100",
      header: {
        rawHeaderHex: Buffer.from(bytes.subarray(0, 256)).toString("hex"),
      },
    },
  });
  expect(snapshotMatchesTarget(snapshotTarget(plain.value), alias.value)).toBe(
    false,
  );
  expect(snapshotMatchesTarget(snapshotTarget(alias.value), alias.value)).toBe(
    true,
  );
  const detected = await parseBinaryTarget(path);
  expect(detected.ok && detected.value.format).not.toBe("gamecube-dol");
  for (const loadSelection of [
    { entry_point: "0x80003104" },
    { architecture: "x86" },
    { load_address: "0x80003100" },
  ] as const)
    expect(
      await parseBinaryTarget(path, {
        formatHint: "gamecube-dol",
        loadSelection,
      }),
    ).toMatchObject({
      ok: false,
      error: { _tag: "BinaryTargetError" },
    });
  expect(
    await parseBinaryTarget(root, { formatHint: "gamecube-dol" }),
  ).toMatchObject({ ok: false });
  expect(await readFile(path)).toEqual(Buffer.from(bytes));
});
