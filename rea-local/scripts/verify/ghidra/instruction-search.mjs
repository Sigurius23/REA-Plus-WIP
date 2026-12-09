// Real CLI/MCP qualification on inert source-built Mach-O fixtures; never executed.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { Ajv2020 } from "ajv/dist/2020.js";
import { parseEvidence } from "../../../dist/domain/evidence.js";
import { toolContract } from "../../../dist/contracts/toolContracts.js";
import {
  createVerifierRun,
  completeVerifierRun,
} from "../../lib/verifier-run.mjs";

const exec = promisify(execFile);
const { values } = parseArgs({
  options: {
    "output-dir": { type: "string" },
    "fixture-source": { type: "string" },
  },
});
assert.equal(process.platform, "darwin", "This compiler lane requires macOS");
assert.ok(
  process.env.GHIDRA_INSTALL_DIR && process.env.JAVA_HOME,
  "Use installed Ghidra/JDK; nothing is installed",
);
const out = values["output-dir"]
  ? resolve(values["output-dir"])
  : await mkdtemp(join(tmpdir(), "rea-instruction-search-"));
if (values["output-dir"]) await mkdir(out);
const source =
  values["fixture-source"] ??
  fileURLToPath(
    new URL(
      "../../../tests/conformance/ghidra/instruction-search.S",
      import.meta.url,
    ),
  );
const cli = fileURLToPath(new URL("../../rea.mjs", import.meta.url));
const llvm = process.env.LLVM_OBJDUMP ?? "llvm-objdump";
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const save = (path, value) =>
  writeFile(path, JSON.stringify(value, null, 2) + "\n");
const at = (value) => `0x${value.toString(16)}`;
const run = createVerifierRun(),
  results = [];
let lineage;
try {
  await save(join(out, "producer.json"), {
    source_sha256: digest(await readFile(source)),
    compiler: (await exec("/usr/bin/xcrun", ["clang", "--version"])).stdout,
    disassembler: (await exec(llvm, ["--version"])).stdout,
    target_executed: false,
  });
  for (const architecture of ["x86_64", "arm64"]) {
    const directory = join(out, architecture);
    await mkdir(directory);
    const binary = join(directory, "fixture.dylib"),
      seed = join(directory, "seeds.tsv");
    await exec("/usr/bin/xcrun", [
      "clang",
      "-arch",
      architecture,
      "-dynamiclib",
      source,
      "-o",
      binary,
    ]);
    const hash = digest(await readFile(binary));
    const symbols = (await exec("/usr/bin/nm", ["-n", binary])).stdout;
    await writeFile(join(directory, "symbols.txt"), symbols);
    const symbol = (name) => {
      const row = symbols
        .split("\n")
        .find((line) => line.trim().endsWith(` ${name}`));
      assert.ok(row, name);
      return BigInt(`0x${row.trim().split(/\s+/u)[0]}`);
    };
    const entry = symbol("_rea_search_entry"),
      callee = symbol("_rea_search_callee");
    const disassembly = (await exec(llvm, ["-d", binary])).stdout;
    await writeFile(join(directory, "llvm-objdump.txt"), disassembly);
    const instructions = disassembly.split("\n").flatMap((line) => {
      const match = /^\s*([0-9a-f]+):\s+([0-9a-f ]+)\t(.*)$/u.exec(line);
      if (!match) return [];
      const raw = match[2].trim();
      const bytes =
        architecture === "arm64"
          ? Buffer.from(raw, "hex").reverse().toString("hex")
          : raw.replaceAll(" ", "");
      return [
        { address: at(BigInt("0x" + match[1])), bytes, llvm_text: match[3] },
      ];
    });
    assert.equal(
      instructions.length,
      9,
      "Fixture oracle must contain exactly nine instructions",
    );
    const end = instructions.at(-1).address,
      bounds = { start: at(entry), end };
    await save(join(directory, "oracle.json"), {
      architecture,
      target_sha256: hash,
      instructions,
      target_executed: false,
    });
    await writeFile(seed, `${at(entry)}\tfunction\n${at(callee)}\tfunction\n`);
    const env = {
      PATH: process.env.PATH ?? "/usr/bin:/bin",
      JAVA_HOME: process.env.JAVA_HOME,
      GHIDRA_INSTALL_DIR: process.env.GHIDRA_INSTALL_DIR,
      REA_ANALYSIS_PROVIDER: "ghidra",
      REA_LOG_LEVEL: "silent",
      REA_PROCESS_RUN_ID: run.run_id,
      REA_GHIDRA_STARTUP_TIMEOUT_MS: "330000",
      REA_GHIDRA_SEED_FILE: seed,
    };
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "mcp"],
      env,
      stderr: "pipe",
    });
    let stderr = "";
    transport.stderr?.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    const client = new Client({
      name: "rea-instruction-search-verifier",
      version: "1",
    });
    const calls = [],
      evidence = [],
      schemas = new Map(),
      ajv = new Ajv2020({ strict: false, validateFormats: false });
    let catalog;
    const validate = (schema) => {
      assert.ok(ajv.validateSchema(schema));
      if (schema.$id && schemas.has(schema.$id)) {
        const old = schemas.get(schema.$id);
        assert.deepEqual(schema, old.schema);
        return old.fn;
      }
      const fn = ajv.compile(schema);
      if (schema.$id) schemas.set(schema.$id, { schema, fn });
      return fn;
    };
    const invoke = async (name, args, label, success = true) => {
      const contract = catalog.find((tool) => tool.name === name);
      assert.ok(contract);
      if (success) {
        const check = validate(contract.inputSchema);
        assert.ok(check(args), JSON.stringify(check.errors));
      }
      const reply = await client.callTool(
        { name, arguments: args },
        { timeout: 390000 },
      );
      await save(join(directory, label + ".reply.json"), reply);
      calls.push({
        name,
        arguments: args,
        label,
        is_error: reply.isError === true,
      });
      await save(join(directory, "invocations.json"), calls);
      if (!success) {
        assert.equal(reply.isError, true, label);
        return reply;
      }
      assert.notEqual(reply.isError, true, JSON.stringify(reply));
      const value = reply.structuredContent;
      assert.ok(value);
      assert.ok(validate(contract.outputSchema)(value));
      toolContract(name).outputSchema.parse(value);
      assert.deepEqual(
        JSON.parse(reply.content.find((block) => block.type === "text").text),
        value,
      );
      if (value.evidence_id) {
        parseEvidence(value);
        assert.equal(value.subject.digest.sha256, hash);
        evidence.push(value);
        await save(join(directory, label + ".evidence.json"), value);
      }
      return value.normalized_result ?? value;
    };
    const search = (query, label, success = true) =>
      invoke("search_instructions", query, label, success);
    const addresses = (value) => value.matches.map((match) => match.address);
    const allQuery = { ...bounds, mnemonic: ".", mode: "regex" };
    try {
      await client.connect(transport);
      catalog = (await client.listTools()).tools;
      await save(join(directory, "catalog.json"), catalog);
      await invoke(
        "open_binary",
        { path: binary, provider_id: "ghidra" },
        "open",
      );
      const before = await invoke(
        "read_function_instructions",
        { procedure: at(entry) },
        "body-before",
      );
      const all = await search(allQuery, "all");
      assert.equal(all.complete, true);
      assert.equal(all.truncated, false);
      assert.equal(all.searched.instructions, 9);
      assert.deepEqual(
        all.matches.map(({ address, bytes }) => ({ address, bytes })),
        instructions.map(({ address, bytes }) => ({ address, bytes })),
      );
      assert.deepEqual(
        (await search({ ...allQuery, limit: 1001 }, "raised-match-limit"))
          .matches,
        all.matches,
      );
      const expected = (indexes) =>
        indexes.map((index) => instructions[index].address);
      const mnemonic = architecture === "arm64" ? "mrs" : "cpuid";
      assert.deepEqual(
        addresses(await search({ ...bounds, mnemonic }, "mnemonic")),
        expected([4]),
      );
      const wrongCase =
        all.matches[4].mnemonic === mnemonic
          ? mnemonic.toUpperCase()
          : mnemonic;
      assert.deepEqual(
        addresses(
          await search(
            { ...bounds, mnemonic: wrongCase, case_sensitive: true },
            "case-sensitive",
          ),
        ),
        [],
      );
      assert.deepEqual(
        addresses(
          await search(
            { ...bounds, mnemonic: `^${mnemonic}$`, mode: "regex" },
            "regex",
          ),
        ),
        expected([4]),
      );
      const scalar = architecture === "arm64" ? "0x1234" : "0xfedcba9876543210";
      assert.deepEqual(
        addresses(await search({ ...bounds, scalar }, "scalar")),
        expected([0]),
      );
      if (architecture === "x86_64") {
        assert.deepEqual(
          addresses(
            await search(
              { ...bounds, scalar: (BigInt(scalar) - (1n << 64n)).toString() },
              "signed64",
            ),
          ),
          expected([0]),
        );
        for (const [label, value] of [
          ["signed-ones", "-1"],
          ["unsigned-ones", "0xffffffff"],
        ])
          assert.deepEqual(
            addresses(await search({ ...bounds, scalar: value }, label)),
            expected([1]),
          );
      }
      const compound = await search(
        { ...bounds, operand: architecture === "arm64" ? "x0" : "rax", scalar },
        "text-and-scalar",
      );
      assert.deepEqual(addresses(compound), expected([0]));
      assert.notEqual(
        compound.matches[0].matched_text_operand,
        compound.matches[0].matched_operand,
      );
      assert.deepEqual(
        addresses(
          await search(
            { ...bounds, scalar: "0x1230", scalar_mask: "0xfff0" },
            "masked",
          ),
        ),
        expected([architecture === "arm64" ? 0 : 3]),
      );
      assert.deepEqual(
        addresses(
          await search(
            { ...bounds, scalar: architecture === "arm64" ? "0x20" : "0x1234" },
            "displacement",
          ),
        ),
        expected([3]),
      );
      assert.deepEqual(
        addresses(
          await search(
            { ...bounds, scalar: at(callee) },
            "address-is-not-scalar",
          ),
        ),
        [],
      );
      assert.deepEqual(
        addresses(
          await search(
            { ...bounds, mnemonic: "ret", scalar: "0x12" },
            "and-negative",
          ),
        ),
        [],
      );
      assert.equal(
        (
          await search(
            { procedure: at(entry), mnemonic: ".", mode: "regex" },
            "procedure",
          )
        ).matches.length,
        7,
      );
      for (const [label, point] of [
        ["data", symbol("_rea_search_data")],
        ["bss", symbol("_rea_search_bss")],
        ["outside", 0xffffffffffff0000n],
      ]) {
        const value = await search(
          { start: at(point), end: at(point), mnemonic: ".", mode: "regex" },
          label,
        );
        assert.deepEqual(value.matches, []);
        assert.equal(value.complete, true);
        assert.equal(value.searched.instructions, 0);
      }
      if (architecture === "x86_64")
        assert.deepEqual(
          (
            await search(
              {
                start: at(entry + 1n),
                end: at(entry + 1n),
                mnemonic: ".",
                mode: "regex",
              },
              "interior",
            )
          ).matches,
          [],
        );
      const program = await search({ mnemonic: "ret" }, "program");
      assert.ok(
        program.searched.skipped.some((row) => row.reason === "uninitialized"),
      );
      let page = await search({ ...allQuery, limit: 2 }, "page-first"),
        cursor = page.next_cursor,
        seen = [...addresses(page)],
        examined = page.searched.instructions,
        number = 0;
      assert.equal(page.complete, false);
      assert.equal(page.truncated, false);
      assert.equal(examined, 2);
      while (page.next_cursor) {
        assert.ok(++number < 10);
        page = await search(
          { ...allQuery, limit: 3, cursor: page.next_cursor },
          `page-${number}`,
        );
        seen.push(...addresses(page));
        examined += page.searched.instructions;
      }
      assert.deepEqual(seen, expected([0, 1, 2, 3, 4, 5, 6, 7, 8]));
      assert.equal(examined, 9);
      page = await search(
        { ...bounds, mnemonic: "REA_MISSING", max_instructions: 1 },
        "budget-first",
      );
      examined = page.searched.instructions;
      number = 0;
      assert.equal(page.truncated, true);
      assert.equal(page.matches.length, 0);
      while (page.next_cursor) {
        assert.ok(++number < 10);
        page = await search(
          {
            ...bounds,
            mnemonic: "REA_MISSING",
            max_instructions: 4,
            cursor: page.next_cursor,
          },
          `budget-${number}`,
        );
        examined += page.searched.instructions;
      }
      assert.equal(examined, 9);
      assert.equal(page.truncated, false);
      await search(
        { ...allQuery, mnemonic: "ret", cursor },
        "changed-query-cursor",
        false,
      );
      for (const [label, query] of [
        ["no-query", {}],
        ["large-scalar", { scalar: "18446744073709551616" }],
        ["numeric-scalar", { scalar: 42 }],
        ["mask-only", { scalar_mask: "0xff" }],
        [
          "scope-conflict",
          { mnemonic: "ret", procedure: at(entry), start: at(entry) },
        ],
        ["zero-budget", { mnemonic: "ret", max_instructions: 0 }],
        ["bad-regex", { mnemonic: "[", mode: "regex" }],
        ["reversed-range", { mnemonic: "ret", start: end, end: at(entry) }],
      ])
        await search(query, label, false);
      assert.deepEqual(
        await invoke(
          "read_function_instructions",
          { procedure: at(entry) },
          "body-after",
        ),
        before,
        "Search must not create/change Listing instructions or function bodies",
      );
      // Each CLI invocation owns a separate session. Compare complete Evidence when profile and inputs coincide.
      for (const [label, query] of [
        ["all", allQuery],
        ["scalar", { ...bounds, scalar }],
        [
          "budget-first",
          { ...bounds, mnemonic: "REA_MISSING", max_instructions: 1 },
        ],
        ["masked", { ...bounds, scalar: "0x1230", scalar_mask: "0xfff0" }],
      ]) {
        const argv = [cli, "search-instructions", binary];
        for (const [key, value] of Object.entries(query))
          argv.push("--" + key.replaceAll("_", "-"), String(value));
        argv.push("--provider", "ghidra", "--json");
        const result = await exec(process.execPath, argv, {
          env,
          timeout: 390000,
          maxBuffer: 16 * 1024 * 1024,
        });
        await writeFile(join(directory, `cli-${label}.json`), result.stdout);
        await writeFile(join(directory, `cli-${label}.stderr`), result.stderr);
        const returned = JSON.parse(result.stdout),
          value = returned.data ?? returned;
        parseEvidence(value);
        assert.deepEqual(
          value,
          JSON.parse(
            await readFile(join(directory, label + ".evidence.json"), "utf8"),
          ),
          `Whole CLI/MCP Evidence ${architecture}/${label}`,
        );
      }
      await invoke(
        "set_address_name",
        { address: at(callee), name: "rea_search_renamed" },
        "rename-callee",
      );
      const stale = await search(
        { ...allQuery, cursor },
        "stale-cursor",
        false,
      );
      const error = JSON.parse(
        stale.content.find((block) => block.type === "text").text,
      ).error;
      assert.equal(error.code, "invalid_request");
      assert.deepEqual(error.details.issues[0].path, ["cursor"]);
      const refreshed = await search(allQuery, "after-rename");
      assert.deepEqual(
        refreshed.matches.map(({ address, bytes }) => ({ address, bytes })),
        instructions.map(({ address, bytes }) => ({ address, bytes })),
      );
      const retained = await invoke(
        "get_evidence_bundle",
        { detail: "complete" },
        "get",
      );
      for (const record of evidence.filter(
        (row) => row.operation === "search_instructions",
      ))
        assert.deepEqual(
          retained.result.records.find(
            (row) => row.evidence_id === record.evidence_id,
          ),
          record,
          "Get must preserve whole selected Evidence",
        );
      const bundlePath = join(directory, "final.bundle.json");
      await invoke("export_evidence_bundle", { path: bundlePath }, "export");
      const bundle = JSON.parse(await readFile(bundlePath, "utf8"));
      for (const record of evidence)
        assert.deepEqual(
          bundle.records.find((row) => row.evidence_id === record.evidence_id),
          record,
          "Export must preserve whole retained Evidence",
        );
      await invoke("close_binary", {}, "close");
      await invoke("close_binary", {}, "close-idempotent");
      assert.equal(digest(await readFile(binary)), hash);
      results.push({
        architecture,
        calls: calls.length,
        cli_whole_evidence_pairs: 4,
        instruction_bytes_equal_llvm: 9,
        target_sha256: hash,
        target_executed: false,
      });
      console.log(
        JSON.stringify({ event: "fixture-passed", ...results.at(-1) }),
      );
    } finally {
      await client.close();
      await transport.close();
      await writeFile(join(directory, "stderr.log"), stderr);
    }
  }
} finally {
  lineage = await completeVerifierRun(run);
  await save(join(out, "verifier-run.json"), lineage);
}
assert.equal(lineage.process_lineage.status, "verified");
assert.deepEqual(lineage.process_lineage.descendants, []);
const report = {
  status: "passed",
  results,
  verifier_run: lineage,
  target_executed: false,
};
await save(join(out, "verification.json"), report);
console.log(JSON.stringify(report));
