import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { expect, it, onTestFinished } from "vitest";
import { createServer } from "../../../src/server/createServer.js";
import { parseMcpToolError } from "../../fixtures/mcpToolError.js";

it("refuses summary without a retained session before reading the selected file", async () => {
  const server = createServer({
    kind: "fixed",
    analysis: {
      execute: () => {
        throw Error("No target operation authorized");
      },
    },
  });
  const client = new Client({ name: "devicetree-retention", version: "1" });
  onTestFinished(async () => {
    await client.close();
    await server.close();
  });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(b);
  await client.connect(a);
  const reply = await client.callTool({
    name: "inspect_devicetree",
    arguments: { path: "/missing/devicetree.dtb", detail: "summary" },
  });
  expect(parseMcpToolError(reply).error.code).toBe("capability_unavailable");
});
