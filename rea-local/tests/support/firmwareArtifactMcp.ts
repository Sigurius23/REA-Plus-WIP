import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { Ajv2020 } from "ajv/dist/2020.js";
import { resolve } from "node:path";
import { expect, onTestFinished } from "vitest";
import { parseMcpToolError } from "../fixtures/mcpToolError.js";
import { parseEvidence } from "../../src/domain/evidence.js";
import {
  jsonObjectSchema,
  type JsonValue,
} from "../../src/domain/jsonValue.js";
export async function connectArtifactMcp() {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [resolve("scripts/rea.mjs"), "mcp"],
    cwd: process.cwd(),
    env: { PATH: process.env.PATH ?? "", REA_LOG_LEVEL: "silent" },
    stderr: "pipe",
  });
  const client = new Client({ name: "firmware-artifact-public", version: "1" });
  onTestFinished(async () => {
    try {
      await client.close();
    } finally {
      await transport.close();
    }
  });
  await client.connect(transport);
  const catalog = (await client.listTools()).tools;
  const call = (name: string, arguments_: Record<string, JsonValue> = {}) =>
    client.callTool({ name, arguments: arguments_ });
  const evidence = async (
    name: string,
    args: Record<string, JsonValue> = {},
  ) => {
    const reply = await call(name, args);
    if (reply.isError) throw Error(JSON.stringify(parseMcpToolError(reply)));
    const contract = catalog.find((t) => t.name === name)!;
    const ajv = new Ajv2020({ strict: false, validateFormats: false });
    expect(ajv.validateSchema(contract.inputSchema)).toBe(true);
    expect(
      ajv.compile(jsonObjectSchema.parse(contract.outputSchema))(
        reply.structuredContent,
      ),
    ).toBe(true);
    const text = reply.content.find((c) => c.type === "text");
    expect(text?.type === "text" ? JSON.parse(text.text) : null).toEqual(
      reply.structuredContent,
    );
    return parseEvidence(reply.structuredContent);
  };
  return { call, evidence };
}
