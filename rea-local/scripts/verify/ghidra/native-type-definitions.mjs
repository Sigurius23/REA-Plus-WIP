// Real public CLI/MCP on source-built controls. The targets are never executed.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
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
    architecture: { type: "string" },
  },
});
assert.equal(process.platform, "darwin");
assert.ok(process.env.GHIDRA_INSTALL_DIR && process.env.JAVA_HOME);
const out = values["output-dir"]
  ? resolve(values["output-dir"])
  : await mkdtemp(join(tmpdir(), "rea-type-evidence-"));
if (values["output-dir"]) await mkdir(out);
const scratch = await mkdtemp(join(tmpdir(), "rea-type-inputs-"));
const source = resolve(
  values["fixture-source"] ??
    fileURLToPath(
      new URL(
        "../../../tests/conformance/ghidra/native-type-definitions.c",
        import.meta.url,
      ),
    ),
);
const declarations = await readFile(
  join(dirname(source), "native-type-definitions.h"),
  "utf8",
);
const cli = fileURLToPath(new URL("../../rea.mjs", import.meta.url));
const digest = (value) => createHash("sha256").update(value).digest("hex");
const save = (path, value) =>
  writeFile(path, JSON.stringify(value, null, 2) + "\n");
const at = (value) => `0x${value.toString(16)}`;
const run = createVerifierRun(),
  results = [];
let lineage;
const architectures = values.architecture
  ? [values.architecture]
  : ["x86_64", "arm64"];
assert.ok(architectures.every((a) => ["x86_64", "arm64"].includes(a)));
await save(join(out, "producer.json"), {
  compiler: (await exec("/usr/bin/xcrun", ["clang", "--version"])).stdout,
  dwarf_reader: (
    await exec(process.env.LLVM_DWARFDUMP ?? "llvm-dwarfdump", ["--version"])
  ).stdout,
  source,
  source_sha256: digest(await readFile(source)),
  declarations,
  declarations_sha256: digest(declarations),
  scratch,
  target_executed: false,
});
async function session(directory, binary, seed, checkpoint, action) {
  await mkdir(directory);
  const env = {
    PATH: process.env.PATH ?? "/usr/bin:/bin",
    JAVA_HOME: process.env.JAVA_HOME,
    GHIDRA_INSTALL_DIR: process.env.GHIDRA_INSTALL_DIR,
    REA_ANALYSIS_PROVIDER: "ghidra",
    REA_LOG_LEVEL: "silent",
    REA_PROCESS_RUN_ID: run.run_id,
    REA_GHIDRA_STARTUP_TIMEOUT_MS: "330000",
    REA_GHIDRA_SEED_FILE: seed,
    ...(checkpoint ? { REA_GHIDRA_CHECKPOINT_DIR: checkpoint } : {}),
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
    name: "rea-type-definitions-verifier",
    version: "1",
  });
  const calls = [],
    evidence = [],
    schemas = new Map(),
    ajv = new Ajv2020({ strict: false, validateFormats: false });
  let catalog;
  function validator(schema) {
    assert.ok(ajv.validateSchema(schema));
    if (schema.$id && schemas.has(schema.$id)) {
      const old = schemas.get(schema.$id);
      assert.deepEqual(old.schema, schema);
      return old.fn;
    }
    const fn = ajv.compile(schema);
    if (schema.$id) schemas.set(schema.$id, { schema, fn });
    return fn;
  }
  async function invoke(name, args, label, success = true) {
    const contract = catalog.find((tool) => tool.name === name);
    assert.ok(contract, name);
    if (success) {
      const validate = validator(contract.inputSchema);
      assert.ok(validate(args), JSON.stringify(validate.errors));
    }
    const start = Date.now();
    const reply = await client.callTool(
      { name, arguments: args },
      { timeout: 390000 },
    );
    await save(join(directory, label + ".reply.json"), reply);
    calls.push({
      name,
      arguments: args,
      label,
      elapsed_ms: Date.now() - start,
      is_error: reply.isError === true,
    });
    await save(join(directory, "invocations.json"), calls);
    if (!success) {
      assert.equal(reply.isError, true, label);
      return JSON.parse(reply.content.find((b) => b.type === "text").text)
        .error;
    }
    assert.notEqual(reply.isError, true, JSON.stringify(reply));
    const value = reply.structuredContent;
    assert.ok(value);
    const validate = validator(contract.outputSchema);
    assert.ok(validate(value), JSON.stringify(validate.errors));
    toolContract(name).outputSchema.parse(value);
    assert.deepEqual(
      JSON.parse(reply.content.find((b) => b.type === "text").text),
      value,
    );
    if (value.evidence_id) {
      parseEvidence(value);
      assert.equal(value.subject.digest.sha256, digest(await readFile(binary)));
      if (
        name === "define_native_data_types" ||
        (name === "inspect_native_data_type" &&
          value.normalized_result.source === "caller-defined")
      )
        assert.equal(value.authority, "analyst-inference");
      evidence.push(value);
      await save(join(directory, label + ".evidence.json"), value);
    }
    return value.normalized_result ?? value;
  }
  try {
    await client.connect(transport);
    catalog = (await client.listTools()).tools;
    await save(join(directory, "catalog.json"), catalog);
    await invoke(
      "open_binary",
      { path: binary, provider_id: "ghidra" },
      "open",
    );
    await action(invoke, evidence, env);
    const retained = await invoke(
      "get_evidence_bundle",
      { detail: "complete" },
      "get",
    );
    for (const record of evidence)
      assert.deepEqual(
        retained.result.records.find(
          (r) => r.evidence_id === record.evidence_id,
        ),
        record,
      );
    const bundlePath = join(directory, "bundle.json");
    await invoke("export_evidence_bundle", { path: bundlePath }, "export");
    const bundle = JSON.parse(await readFile(bundlePath, "utf8"));
    for (const record of evidence)
      assert.deepEqual(
        bundle.records.find((r) => r.evidence_id === record.evidence_id),
        record,
      );
    await invoke("close_binary", {}, "close");
  } finally {
    await client.close();
    await transport.close();
    await writeFile(join(directory, "stderr.log"), stderr);
  }
  return { calls: calls.length, evidence: evidence.length };
}
try {
  for (const architecture of architectures) {
    const directory = join(out, architecture),
      input = join(scratch, architecture);
    await mkdir(directory);
    await mkdir(input);
    const binary = join(input, "fixture.dylib"),
      object = join(input, "oracle.o"),
      seed = join(input, "seeds.tsv");
    await exec("/usr/bin/xcrun", [
      "clang",
      "-arch",
      architecture,
      "-dynamiclib",
      "-g0",
      source,
      "-o",
      binary,
    ]);
    await exec("/usr/bin/xcrun", [
      "clang",
      "-arch",
      architecture,
      "-c",
      "-g",
      "-fstandalone-debug",
      source,
      "-o",
      object,
    ]);
    const layout = await exec("/usr/bin/xcrun", [
      "clang",
      "-arch",
      architecture,
      "-Xclang",
      "-fdump-record-layouts-complete",
      "-fsyntax-only",
      source,
    ]);
    await writeFile(
      join(directory, "clang-layouts.txt"),
      layout.stdout + layout.stderr,
    );
    const dwarf = (
      await exec(process.env.LLVM_DWARFDUMP ?? "llvm-dwarfdump", [
        "--debug-info",
        object,
      ])
    ).stdout;
    await writeFile(join(directory, "llvm-dwarf.txt"), dwarf);
    // Compiler-produced oracle: no product parser or Ghidra imports.
    for (const [type, size, alignment] of [
      ["struct rea_record", 32, 8],
      ["union rea_payload", 8, 8],
      ["struct rea_callbacks", 16, 8],
      ["struct rea_wire", 5, 1],
      ["struct rea_bits", 4, 4],
    ]) {
      const block = layout.stdout.slice(layout.stdout.indexOf(`| ${type}\n`));
      assert.ok(block.startsWith(`| ${type}\n`), type);
      assert.ok(
        block
          .slice(
            0,
            block.indexOf("***", 1) < 0 ? undefined : block.indexOf("***", 1),
          )
          .includes(`[sizeof=${size}, align=${alignment}]`),
        type,
      );
    }
    assert.match(dwarf, /DW_TAG_structure_type/u);
    assert.match(dwarf, /DW_AT_data_member_location\s+\(0x18\)/u);
    const hash = digest(await readFile(binary));
    const symbols = (await exec("/usr/bin/nm", ["-n", binary])).stdout;
    await writeFile(join(directory, "symbols.txt"), symbols);
    const entry = BigInt(
      `0x${
        symbols
          .split("\n")
          .find((l) => l.trim().endsWith(" _rea_types_entry"))
          .trim()
          .split(/\s+/u)[0]
      }`,
    );
    await writeFile(seed, `${at(entry)}\tfunction\n`);
    const type = (name) => `/rea_caller_defined/${name}`;
    const main = await session(
      join(directory, "ephemeral"),
      binary,
      seed,
      null,
      async (invoke, evidence, env) => {
        const body = await invoke(
          "read_function_instructions",
          { procedure: at(entry) },
          "body-before",
        );
        const searchQuery = {
          procedure: at(entry),
          mnemonic: ".",
          mode: "regex",
          limit: 1,
        };
        const search = await invoke(
          "search_instructions",
          searchQuery,
          "cursor-before",
        );
        assert.equal(search.complete, false);
        assert.ok(search.next_cursor);
        const defined = await invoke(
          "define_native_data_types",
          { declarations },
          "define",
        );
        assert.ok(defined.types.every((t) => t.status === "defined"));
        assert.deepEqual(defined.effects, {
          scope: "session-analysis-database",
          source_bytes_modified: false,
          persists_after_close: false,
        });
        assert.deepEqual(defined.dropped_qualifiers, [
          {
            qualifier: "const",
            line: 11,
            column: declarations.split("\n")[10].indexOf("const") + 1,
          },
        ]);
        const again = await invoke(
          "define_native_data_types",
          { declarations },
          "unchanged",
        );
        assert.ok(again.types.every((t) => t.status === "unchanged"));
        const layouts = {};
        for (const name of [
          "rea_record",
          "rea_payload",
          "rea_callbacks",
          "rea_wire",
          "rea_bits",
          "rea_mode",
          "rea_id",
          "rea_callback",
        ]) {
          layouts[name] = await invoke(
            "inspect_native_data_type",
            { type: type(name) },
            name,
          );
          assert.equal(layouts[name].source, "caller-defined");
          assert.equal(layouts[name].status, "available");
        }
        assert.deepEqual(
          layouts.rea_record.fields.map((f) => [
            f.name,
            f.offset_bytes,
            f.size_bytes,
          ]),
          [
            ["kind", 0, 1],
            ["count", 4, 4],
            ["id", 8, 8],
            ["label", 16, 5],
            ["next", 24, 8],
          ],
        );
        for (const [name, size, alignment] of [
          ["rea_record", 32, 8],
          ["rea_payload", 8, 8],
          ["rea_callbacks", 16, 8],
          ["rea_wire", 5, 1],
          ["rea_bits", 4, 4],
        ]) {
          assert.equal(layouts[name].size_bytes, size);
          assert.equal(layouts[name].alignment_bytes, alignment);
        }
        assert.deepEqual(layouts.rea_mode.members, [
          { name: "REA_IDLE", value: "0" },
          { name: "REA_OFF", value: "-1" },
          { name: "REA_READY", value: "7" },
        ]);
        assert.deepEqual(
          layouts.rea_bits.fields.map((f) => [
            f.bit_size,
            f.bit_offset,
            f.bit_field.base_type_id,
          ]),
          [
            [3, 0, "/uint"],
            [5, 3, "/uint"],
          ],
        );
        const pointer = await invoke(
          "inspect_native_data_type",
          { type: layouts.rea_callback.referenced_type },
          "callback-pointer",
        );
        const prototype = await invoke(
          "inspect_native_data_type",
          { type: pointer.referenced_type },
          "callback-prototype",
        );
        assert.equal(prototype.kind, "function");
        assert.equal(prototype.source, "caller-defined");
        assert.equal(prototype.function_definition.varargs, true);
        assert.equal(prototype.function_definition.parameters.length, 2);
        assert.equal(prototype.function_definition.parameters[1].type, "/int");
        const after = await invoke(
          "read_function_instructions",
          { procedure: at(entry) },
          "body-after",
        );
        assert.deepEqual(after, body);
        const stale = await invoke(
          "search_instructions",
          { ...searchQuery, cursor: search.next_cursor },
          "cursor-stale",
          false,
        );
        assert.equal(stale.code, "invalid_request");
        assert.deepEqual(stale.details.issues[0].path, ["cursor"]);
        const refusals = [
          [
            "conflict",
            "struct rea_rollback { int x; }; struct rea_record { char other; };",
            "rea_rollback",
          ],
          [
            "missing",
            "struct rea_missing_owner { struct rea_missing value; };",
            "rea_missing_owner",
          ],
          ["syntax", "struct rea_syntax { int x ", "rea_syntax"],
          [
            "attribute",
            "struct rea_attribute { int x; } __attribute__((packed));",
            "rea_attribute",
          ],
          [
            "include",
            '#include "never-read.h"\nstruct rea_include { int x; };',
            "rea_include",
          ],
          [
            "macro",
            "#define REA_SIZE 8\nstruct rea_macro { int x; };",
            "rea_macro",
          ],
          [
            "expression",
            "struct rea_expression { int values[1+2]; };",
            "rea_expression",
          ],
          [
            "duplicate",
            "struct rea_duplicate { int x; int x; };",
            "rea_duplicate",
          ],
          ["kr", "typedef int (*rea_kr)(unknown_name);", "rea_kr"],
          [
            "literal-overflow",
            "enum rea_overflow { REA_OVERFLOW=2147483648 };",
            "rea_overflow",
          ],
          ["depth", `typedef int ${"*".repeat(257)}rea_deep;`, "rea_deep"],
          ["nul", "struct rea_nul { int x; };\0", "rea_nul"],
        ];
        for (const [label, text, name] of refusals) {
          const refusal = await invoke(
            "define_native_data_types",
            { declarations: text },
            label,
            false,
          );
          assert.equal(
            refusal.code,
            label === "depth" ? "resource_constraint" : "invalid_request",
            label,
          );
          if (label === "depth") assert.equal(refusal.retryable, false);
          assert.equal(
            (
              await invoke(
                "inspect_native_data_type",
                { type: type(name) },
                label + "-absent",
              )
            ).status,
            "unavailable",
          );
        }
        assert.deepEqual(
          await invoke(
            "inspect_native_data_type",
            { type: type("rea_record") },
            "after-rollback",
          ),
          layouts.rea_record,
        );
        const bounded = "struct rea_bounded { int x; };";
        const lengthRefusal = await invoke(
          "define_native_data_types",
          { declarations: bounded, declarations_max_utf16: bounded.length - 1 },
          "length-refused",
          false,
        );
        assert.equal(lengthRefusal.code, "resource_constraint");
        assert.equal(lengthRefusal.retryable, false);
        assert.equal(
          (
            await invoke(
              "inspect_native_data_type",
              { type: type("rea_bounded") },
              "length-absent",
            )
          ).status,
          "unavailable",
        );
        await invoke(
          "define_native_data_types",
          { declarations: bounded, declarations_max_utf16: bounded.length },
          "exact-length",
        );
        await invoke(
          "define_native_data_types",
          {
            declarations: "struct rea_maximum { int x; };".padEnd(8192, " "),
            declarations_max_utf16: 8192,
          },
          "maximum-length",
        );
        const arrayDeclarations =
          "typedef int (*rea_callback_array[2])(int value);";
        await invoke(
          "define_native_data_types",
          { declarations: arrayDeclarations },
          "array-defined",
        );
        assert.equal(
          (
            await invoke(
              "define_native_data_types",
              { declarations: arrayDeclarations },
              "array-unchanged",
            )
          ).types[0].status,
          "unchanged",
        );
        const arrayAlias = await invoke(
          "inspect_native_data_type",
          { type: type("rea_callback_array") },
          "array-alias",
        );
        const array = await invoke(
          "inspect_native_data_type",
          { type: arrayAlias.referenced_type },
          "array",
        );
        assert.equal(array.kind, "array");
        assert.equal(array.array_count, 2);
        assert.equal(array.size_bytes, 16);
        const arrayPointer = await invoke(
          "inspect_native_data_type",
          { type: array.referenced_type },
          "array-pointer",
        );
        assert.equal(
          (
            await invoke(
              "inspect_native_data_type",
              { type: arrayPointer.referenced_type },
              "array-prototype",
            )
          ).function_definition.parameters.length,
          1,
        );
        const cliText = "struct rea_cli { int id; char label[8]; };";
        const mcp = await invoke(
          "define_native_data_types",
          { declarations: cliText },
          "cli-control",
        );
        const command = [
          cli,
          "define-native-data-types",
          binary,
          cliText,
          "--provider",
          "ghidra",
          "--json",
        ];
        const direct = await exec(process.execPath, command, {
          env,
          maxBuffer: 16 * 1024 * 1024,
          timeout: 390000,
        });
        await writeFile(join(directory, "cli.stdout.json"), direct.stdout);
        await writeFile(join(directory, "cli.stderr.log"), direct.stderr);
        const cliEvidence = parseEvidence(JSON.parse(direct.stdout));
        assert.equal(cliEvidence.operation, "define_native_data_types");
        assert.deepEqual(
          cliEvidence,
          evidence.at(-1),
          "Whole CLI/MCP Evidence equality",
        );
        assert.deepEqual(JSON.parse(direct.stdout).normalized_result, mcp);
        assert.deepEqual(
          JSON.parse(direct.stdout).raw_result,
          evidence.at(-1).raw_result,
        );
      },
    );
    await session(
      join(directory, "reopened-ephemeral"),
      binary,
      seed,
      null,
      async (invoke) => {
        assert.equal(
          (
            await invoke(
              "inspect_native_data_type",
              { type: type("rea_record") },
              "absent",
            )
          ).status,
          "unavailable",
        );
      },
    );
    const checkpoint = join(input, "checkpoints");
    await mkdir(checkpoint, { mode: 0o700 });
    await session(
      join(directory, "checkpoint-cold"),
      binary,
      seed,
      checkpoint,
      async (invoke) => {
        const result = await invoke(
          "define_native_data_types",
          { declarations: "struct rea_persist { int id; };" },
          "persist",
        );
        assert.equal(result.effects.persists_after_close, true);
      },
    );
    await session(
      join(directory, "checkpoint-warm"),
      binary,
      seed,
      checkpoint,
      async (invoke) => {
        assert.equal(
          (
            await invoke(
              "inspect_native_data_type",
              { type: type("rea_persist") },
              "restored",
            )
          ).source,
          "caller-defined",
        );
        assert.equal(
          (
            await invoke(
              "define_native_data_types",
              { declarations: "struct rea_persist { int id; };" },
              "unchanged",
            )
          ).types[0].status,
          "unchanged",
        );
      },
    );
    assert.equal(digest(await readFile(binary)), hash);
    results.push({
      architecture,
      target_sha256: hash,
      ...main,
      target_executed: false,
    });
    await save(join(out, "progress.json"), results);
    console.log(JSON.stringify({ event: "fixture-passed", ...results.at(-1) }));
  }
} finally {
  lineage = await completeVerifierRun(run);
  await save(join(out, "verifier-run.json"), lineage);
}
assert.equal(lineage.process_lineage.status, "verified");
assert.deepEqual(lineage.process_lineage.descendants, []);
await save(join(out, "verification.json"), {
  status: "passed",
  results,
  verifier_run: lineage,
  target_executed: false,
});
console.log(JSON.stringify({ status: "passed", results }));
