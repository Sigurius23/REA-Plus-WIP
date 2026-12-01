import { createHash } from "node:crypto";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, onTestFinished } from "vitest";
import { cliTest } from "../support/cli/cliFixture.js";
import { connectArtifactMcp } from "../support/firmwareArtifactMcp.js";
import { createTestTempDirectory } from "../fixtures/temporaryDirectory.js";
import { parseMcpToolError } from "../fixtures/mcpToolError.js";
import { parseEvidence } from "../../src/domain/evidence.js";
import { artifactInspectionResultSchema } from "../../src/domain/artifactInspection.js";
import {
  artifactInventoryResultSchema,
  artifactExtractionResultSchema,
} from "../../src/domain/artifactGraph.js";
import {
  androidOtaPayload,
  otaField as f,
  otaMessage as m,
  otaExtent as extent,
} from "../../src/domain/firmware/androidOta.fixture.js";
import { buildBootImage } from "../../src/domain/firmware/androidBoot.fixture.js";
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest();
const expected = [
  Buffer.concat([Buffer.from("ABCD"), Buffer.alloc(4)]),
  Buffer.from("WXYZ"),
];
function fixture(badHash = false, unsupported = false) {
  const first = m(
    f(1, "\ufeffsame/../name"),
    f(6, m(f(1, 8), f(2, Buffer.alloc(32)))),
    f(7, m(f(1, 8), f(2, badHash ? Buffer.alloc(32) : sha(expected[0]!)))),
    f(
      8,
      m(
        f(1, 0),
        f(2, 0),
        f(3, 4),
        f(6, extent(0, 1)),
        f(8, sha(Buffer.from("ABCD"))),
      ),
    ),
    f(8, m(f(1, 6), f(6, extent(1, 1)))),
  );
  const second = m(
    f(1, "\ufeffsame/../name"),
    f(7, m(f(1, 4), f(2, sha(expected[1]!)))),
    f(
      8,
      m(
        f(1, unsupported ? 4 : 0),
        f(2, 4),
        f(3, 4),
        f(6, extent(0, 1)),
        f(8, sha(expected[1]!)),
      ),
    ),
  );
  return androidOtaPayload({
    blob: Buffer.from("ABCDWXYZ"),
    manifest: m(f(3, 4), f(12, 9), f(13, first), f(13, second)),
  });
}
const graph = (e: ReturnType<typeof parseEvidence>) =>
  artifactInventoryResultSchema.parse(
    artifactInspectionResultSchema.parse(e.normalized_result).substeps[0]!
      .evidence.normalized_result,
  );
cliTest(
  "reconstructs explicitly selected duplicate-name OTA partitions with full Evidence parity and exact image readback",
  async ({ cli }) => {
    const root = await createTestTempDirectory("rea-ota-reconstruct-"),
      path = join(root, "payload.bin"),
      client = await connectArtifactMcp();
    await writeFile(path, fixture());
    await client.call("open_binary", { path });
    const original = await client.evidence("inspect_artifact"),
      stored = graph(original);
    expect(
      stored.occurrences.some((o) =>
        o.logical_path.startsWith("reconstructed/"),
      ),
    ).toBe(false);
    const ids = [];
    for (const index of [0, 1]) {
      const args = { android_ota_partition_index: index },
        e = await client.evidence("inspect_artifact", args),
        inventory = graph(e),
        derived = inventory.occurrences.find(
          (o) =>
            o.logical_path ===
            `reconstructed/partition-${String(index).padStart(4, "0")}.img`,
        )!;
      ids.push(e.evidence_id);
      expect(e.parameters).toMatchObject(args);
      expect(e.evidence_id).not.toBe(original.evidence_id);
      expect(derived.source_location).toBeNull();
      expect(derived.format_metadata).toMatchObject({
        kind: "android-ota-partition-image",
        partition_index: index,
        sha256: sha(expected[index]!).toString("hex"),
        partition_hash: { status: "valid" },
        signatures_verified: false,
      });
      const meta = inventory.occurrences.find(
        (o) => o.logical_path === ".",
      )!.format_metadata;
      expect(meta).toMatchObject({
        partition_images_reconstructed: true,
        reconstructed_partition: {
          partition_index: index,
          partition_hash_status: "valid",
        },
      });
      const output = await cli.run({
        arguments: [
          "inspect-artifact",
          path,
          "--android-ota-partition-index",
          String(index),
          "--json",
        ],
      });
      expect(output.exitCode, output.stderr).toBe(0);
      expect(parseEvidence(output.json)).toEqual(e);
      const extracted = artifactExtractionResultSchema.parse(
        (await client.evidence("extract_artifact", args)).normalized_result,
      );
      onTestFinished(() =>
        rm(extracted.output_root, { recursive: true, force: true }),
      );
      const image = await readFile(
        join(extracted.output_root, derived.logical_path),
      );
      expect(image).toEqual(expected[index]);
      expect(
        extracted.artifacts.find(
          (a) => a.relative_path === derived.logical_path,
        )?.sha256,
      ).toBe(sha(image).toString("hex"));
    }
    expect(ids[0]).not.toBe(ids[1]);
    expect(await client.evidence("inspect_artifact")).toEqual(original);
    for (const args of [
      { android_ota_partition_index: 0, max_firmware_output_bytes: 1 },
      { android_ota_partition_index: 0, max_firmware_hash_bytes: 8 },
    ])
      expect(
        parseMcpToolError(await client.call("inspect_artifact", args)).error
          .code,
      ).toBe("resource_constraint");
    expect(
      parseMcpToolError(
        await client.call("inspect_artifact", { max_firmware_output_bytes: 8 }),
      ).error.code,
    ).toBe("invalid_request");
    expect(
      parseMcpToolError(
        await client.call("inspect_artifact", {
          android_ota_partition_index: 99,
        }),
      ).error,
    ).toMatchObject({ details: { reason: "unavailable" } });
    expect(await client.evidence("inspect_artifact")).toEqual(original);
    await writeFile(path, fixture(true));
    expect(
      parseMcpToolError(
        await client.call("extract_artifact", {
          android_ota_partition_index: 0,
          integrity_policy: "record-and-continue",
        }),
      ).error,
    ).toMatchObject({ details: { reason: "integrity" } });
  },
  60_000,
);
cliTest(
  "retains bad reconstructed partition hashes under explicit continuation and refuses unsupported selections",
  async () => {
    const root = await createTestTempDirectory("rea-ota-reconstruct-policy-"),
      path = join(root, "payload.bin"),
      client = await connectArtifactMcp();
    await writeFile(path, fixture(true));
    await client.call("open_binary", { path });
    expect(
      (await client.evidence("inspect_artifact")).normalized_result,
    ).toBeDefined();
    for (const op of ["inspect_artifact", "extract_artifact"])
      expect(
        parseMcpToolError(
          await client.call(op, { android_ota_partition_index: 0 }),
        ).error,
      ).toMatchObject({ details: { reason: "integrity" } });
    const args = {
        android_ota_partition_index: 0,
        integrity_policy: "record-and-continue",
      },
      e = await client.evidence("inspect_artifact", args),
      g = graph(e);
    expect(g.limitations.join(" ")).toContain("observed-untrusted");
    expect(
      g.occurrences.find((o) => o.logical_path.startsWith("reconstructed/"))!
        .format_metadata,
    ).toMatchObject({
      partition_hash: {
        status: "invalid",
        declared_hex: "00".repeat(32),
        observed_hex: sha(expected[0]!).toString("hex"),
      },
    });
    const result = artifactExtractionResultSchema.parse(
      (await client.evidence("extract_artifact", args)).normalized_result,
    );
    onTestFinished(() =>
      rm(result.output_root, { recursive: true, force: true }),
    );
    expect(
      await readFile(
        join(result.output_root, "reconstructed/partition-0000.img"),
      ),
    ).toEqual(expected[0]);
    await client.call("close_binary");
    await writeFile(path, fixture(false, true));
    await client.call("open_binary", { path });
    expect(
      parseMcpToolError(
        await client.call("inspect_artifact", {
          android_ota_partition_index: 1,
        }),
      ).error,
    ).toMatchObject({ details: { reason: "unavailable" } });
    expect(
      graph(await client.evidence("inspect_artifact")).occurrences.length,
    ).toBeGreaterThan(1);
    await client.call("close_binary");
    await writeFile(path, buildBootImage({ version: 3 }));
    await client.call("open_binary", { path });
    expect(
      parseMcpToolError(
        await client.call("inspect_artifact", {
          android_ota_partition_index: 0,
        }),
      ).error.code,
    ).toBe("invalid_request");
  },
  60_000,
);
