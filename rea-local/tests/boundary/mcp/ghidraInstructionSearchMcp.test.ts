import { Ajv2020 } from "ajv/dist/2020.js";
import { expect, it, onTestFinished } from "vitest";
import { parseEvidence } from "../../../src/domain/evidence.js";
import { jsonObjectSchema } from "../../../src/domain/jsonValue.js";
import { ok, err } from "../../../src/domain/result.js";
import { GhidraSessionError } from "../../../src/ghidra/GhidraSessionError.js";
import { parseMcpToolError } from "../../fixtures/mcpToolError.js";
import { connectGhidraMcp } from "./ghidraMcpHarness.js";

it("validates advertised schemas, retains exact 64-bit inputs and revalidates live searches", async () => {
  const { mcp, close, calls } = await connectGhidraMcp(
    "instruction-search",
    async (name, input) => {
      expect(name).toBe("search_instructions");
      expect(input).toMatchObject({
        scalar: "18446744073709551615",
        scalar_mask: "0xffffffffffffffff",
        max_instructions: 1,
        limit: 1001,
        mode: "literal",
        case_sensitive: false,
        document: null,
      });
      return ok({
        matches: [
          {
            address: "0x10",
            procedure: null,
            mnemonic: "MOV",
            operands: ["RAX", "-0x1"],
            bytes: "48c7c0ffffffff",
            matched_operand: 1,
            matched_text_operand: 0,
            matched_scalar: {
              unsigned: "0xffffffffffffffff",
              signed: "-1",
              bit_width: 64,
            },
          },
        ],
        searched: {
          scope: "range",
          ranges: [{ start: "0x10", end: "0x20" }],
          skipped: [],
          instructions: 1,
          first: "0x10",
          last: "0x10",
        },
        budget: { parameter: "max_instructions", max_instructions: 1 },
        truncated: true,
        complete: false,
        next_cursor: "bound:0x17",
      });
    },
  );
  onTestFinished(close);
  const contract = (await mcp.listTools()).tools.find(
    (t) => t.name === "search_instructions",
  );
  if (!contract) throw Error("Missing instruction-search contract");
  const ajv = new Ajv2020({ strict: false, validateFormats: false });
  const input = ajv.compile(jsonObjectSchema.parse(contract.inputSchema));
  const output = ajv.compile(jsonObjectSchema.parse(contract.outputSchema));
  const query = {
    operand: "rax",
    scalar: "18446744073709551615",
    scalar_mask: "0xffffffffffffffff",
    start: "0x10",
    end: "0x20",
    max_instructions: 1,
    limit: 1001,
  };
  expect(input(query)).toBe(true);
  for (let count = 0; count < 2; count++) {
    const reply = await mcp.callTool({
      name: "search_instructions",
      arguments: query,
    });
    expect(reply.isError).not.toBe(true);
    expect(output(reply.structuredContent)).toBe(true);
    expect(parseEvidence(reply.structuredContent).parameters).toEqual({
      ...query,
      mode: "literal",
      case_sensitive: false,
    });
  }
  expect(calls).toEqual(["search_instructions", "search_instructions"]);
  for (const bad of [
    {},
    { scalar: "18446744073709551616" },
    { scalar: "-9223372036854775809" },
    { scalar: 42 },
    { scalar_mask: "0xff" },
    { scalar: "1", scalar_mask: "0" },
    { mnemonic: "ret", procedure: "main", start: "0x10" },
  ]) {
    const reply = await mcp.callTool({
      name: "search_instructions",
      arguments: bad,
    });
    expect(reply.isError).toBe(true);
  }
  expect(calls).toHaveLength(2);
});

it("rejects cursor binding mismatches without claiming which identity changed", async () => {
  const { mcp, close } = await connectGhidraMcp(
    "instruction-cursor",
    async () =>
      err(
        new GhidraSessionError(
          "remote",
          "Cursor differs from analyzed Program context",
          {},
          { remoteCode: "instruction_search_cursor_mismatch" },
        ),
      ),
  );
  onTestFinished(close);
  const reply = await mcp.callTool({
    name: "search_instructions",
    arguments: { mnemonic: "ret", cursor: "other:0x10" },
  });
  expect(parseMcpToolError(reply).error).toMatchObject({
    code: "invalid_request",
    details: {
      issues: [
        {
          path: ["cursor"],
          message: expect.stringContaining("unchanged retry will fail again"),
        },
      ],
    },
  });
});

it("rejects inconsistent provider coverage before publishing successful Evidence", async () => {
  const { mcp, close } = await connectGhidraMcp(
    "instruction-output",
    async () =>
      ok({
        matches: [],
        searched: {
          scope: "program",
          ranges: [],
          skipped: [],
          instructions: 2,
          first: "0x10",
          last: "0x20",
        },
        budget: { parameter: "max_instructions", max_instructions: 1 },
        truncated: false,
        complete: true,
        next_cursor: null,
      }),
  );
  onTestFinished(close);
  const reply = await mcp.callTool({
    name: "search_instructions",
    arguments: { mnemonic: "ret" },
  });
  expect(parseMcpToolError(reply).error).toMatchObject({
    code: "unreadable_output",
  });
});
