import { writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "vitest";
import { cliTest } from "../support/cli/cliFixture.js";
import { connectArtifactMcp } from "../support/firmwareArtifactMcp.js";
import { createTestTempDirectory } from "../fixtures/temporaryDirectory.js";
import { parseMcpToolError } from "../fixtures/mcpToolError.js";
import { parseEvidence } from "../../src/domain/evidence.js";
import {
  devicetreeFixture,
  dtString,
} from "../../src/domain/firmware/fdt.fixture.js";
import { devicetreeSchema } from "../../src/domain/firmware/devicetree.js";
import { analysisViewResultSchema } from "../../src/domain/analysisView/analysisView.js";

cliTest(
  "preserves complete FDT Evidence across public adapters and pages retained raw bytes without a target",
  async ({ cli }) => {
    const root = await createTestTempDirectory("rea-devicetree-public-");
    const path = join(root, "board.dtb");
    const blob = Buffer.alloc(513, 0xa5);
    await writeFile(
      path,
      devicetreeFixture({
        name: "",
        properties: { model: dtString("Offline board"), blob },
      }),
    );
    const client = await connectArtifactMcp();
    const complete = await client.evidence("inspect_devicetree", { path });
    const report = devicetreeSchema.parse(complete.normalized_result);
    expect(
      report.nodes[0]!.properties.find((p) => p.name === "blob")!.hex,
    ).toBe(blob.toString("hex"));
    const command = await cli.run({
      arguments: ["inspect-devicetree", path, "--json"],
    });
    expect(command.exitCode, command.stderr).toBe(0);
    expect(parseEvidence(command.json)).toEqual(complete);
    const summary = analysisViewResultSchema.parse(
      (await client.evidence("inspect_devicetree", { path, detail: "summary" }))
        .normalized_result,
    );
    expect(summary.kind).toBe("summary");
    expect(summary.parent_evidence_id).toBe(complete.evidence_id);
    const bytes = await client.evidence("inspect_analysis_view", {
      source: {
        kind: "retained-evidence",
        evidence_id: summary.parent_evidence_id,
      },
      view: {
        kind: "devicetree",
        collection: "property-bytes",
        path: "/",
        property: "blob",
        offset: 255,
        limit: 258,
      },
    });
    const inline = await cli.run({
      arguments: [
        "inspect-analysis-view",
        JSON.stringify({
          source: { kind: "inline", evidence: complete },
          view: {
            kind: "devicetree",
            collection: "property-bytes",
            path: "/",
            property: "blob",
            offset: 255,
            limit: 258,
          },
        }),
        "--json",
      ],
    });
    expect(inline.exitCode, inline.stderr).toBe(0);
    expect(parseEvidence(inline.json)).toEqual(bytes);
    const bundle = join(root, "parent.json");
    const portable = await cli.run({
      arguments: [
        "inspect-devicetree",
        path,
        "--detail",
        "summary",
        "--evidence-output",
        bundle,
        "--json",
      ],
    });
    expect(portable.exitCode, portable.stderr).toBe(0);
    expect(
      analysisViewResultSchema.parse(
        parseEvidence(portable.json).normalized_result,
      ),
    ).toEqual(summary);
    expect(await readFile(bundle, "utf8")).toContain(complete.evidence_id);
  },
);

cliTest(
  "reports caller limits truthfully and refuses unavailable summary delivery before opening a file",
  async ({ cli }) => {
    const root = await createTestTempDirectory("rea-devicetree-budget-");
    const path = join(root, "board.dtb");
    await writeFile(path, devicetreeFixture());
    const client = await connectArtifactMcp();
    for (const budget of [
      "max_file_bytes",
      "max_nodes",
      "max_properties",
      "max_depth",
      "max_decoded_bytes",
    ]) {
      const failure = parseMcpToolError(
        await client.call("inspect_devicetree", { path, [budget]: 1 }),
      ).error;
      expect(failure.code).toBe("resource_constraint");
      expect(JSON.stringify(failure)).toContain(budget);
      expect(JSON.stringify(failure)).toContain("Unchanged limits");
    }
    const noBundle = await cli.run({
      arguments: [
        "inspect-devicetree",
        join(root, "missing.dtb"),
        "--detail",
        "summary",
        "--json",
      ],
    });
    expect(JSON.stringify(noBundle.json)).toContain("evidence-output");
    expect(
      parseMcpToolError(
        await client.call("inspect_devicetree", { path: "relative.dtb" }),
      ).error.code,
    ).toBe("invalid_request");
  },
);
