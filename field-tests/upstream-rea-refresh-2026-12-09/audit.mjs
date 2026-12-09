// Static TypeScript syntax inspection only. No upstream module is imported or run.
import fs from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
const out = path.dirname(fileURLToPath(import.meta.url)),
  root = path.resolve(out, "../..");
const req = createRequire(root + "/rea-local/package.json"),
  ts = req("typescript-termux");
const repo = root + "/rea-local/.cache/upstream-review-2026-12-09";
const base = "f7849cad3fe3bffb207b4dc30f34394978c20297",
  head = "9d27f774837753b84c83e0dbbdf9e5bd595552b7";
const git = (...args) =>
  execFileSync("git", ["-C", repo, ...args], { maxBuffer: 32 * 1024 * 1024 });
const sha = (b) => createHash("sha256").update(b).digest("hex");
async function inventory(kind) {
  const cache = new Map(),
    reads = [],
    unresolved = [],
    entries = [];
  const files = (
    kind === "local"
      ? execFileSync(
          "git",
          ["-C", root, "ls-files", "rea-local/src/contracts"],
          { encoding: "utf8" },
        )
          .split("\n")
          .map((p) => p.replace(/^rea-local\//, ""))
      : git(
          "ls-tree",
          "-r",
          "--name-only",
          kind === "baseline" ? base : head,
          "src/contracts",
        )
          .toString()
          .split("\n")
  ).filter(
    (p) =>
      p.endsWith(".ts") &&
      !/\.(?:test|fixture)\.ts$/.test(p) &&
      p !== "src/contracts/promptContracts.ts" &&
      p !== "src/contracts/catalog/catalogDiscovery.ts",
  );
  function source(file) {
    if (cache.has(file)) return cache.get(file);
    const b =
      kind === "local"
        ? execFileSync("git", ["-C", root, "show", "HEAD:rea-local/" + file])
        : git("show", (kind === "baseline" ? base : head) + ":" + file);
    const sf = ts.createSourceFile(
      file,
      b.toString(),
      ts.ScriptTarget.Latest,
      true,
    );
    cache.set(file, sf);
    reads.push({ path: file, sha256: sha(b) });
    return sf;
  }
  function string(expr, file, seen = new Set()) {
    if (!expr) return;
    if (ts.isStringLiteralLike(expr)) return expr.text;
    if (
      ts.isAsExpression(expr) ||
      ts.isParenthesizedExpression(expr) ||
      ts.isSatisfiesExpression(expr)
    )
      return string(expr.expression, file, seen);
    if (!ts.isIdentifier(expr)) return;
    const key = file + ":" + expr.text;
    if (seen.has(key)) return;
    seen.add(key);
    const sf = source(file);
    for (const statement of sf.statements) {
      if (ts.isVariableStatement(statement))
        for (const d of statement.declarationList.declarations)
          if (ts.isIdentifier(d.name) && d.name.text === expr.text)
            return string(d.initializer, file, seen);
      if (
        ts.isImportDeclaration(statement) &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.moduleSpecifier.text.startsWith(".")
      ) {
        const bindings = statement.importClause?.namedBindings;
        if (bindings && ts.isNamedImports(bindings))
          for (const element of bindings.elements)
            if (element.name.text === expr.text) {
              const target = path.posix.normalize(
                path.posix.join(
                  path.posix.dirname(file),
                  statement.moduleSpecifier.text.replace(/\.js$/, ".ts"),
                ),
              );
              return string(
                ts.factory.createIdentifier(
                  element.propertyName?.text ?? element.name.text,
                ),
                target,
                seen,
              );
            }
      }
    }
  }
  for (const file of files) {
    const sf = source(file);
    function visit(node) {
      if (ts.isObjectLiteralExpression(node)) {
        const props = node.properties.filter(ts.isPropertyAssignment),
          get = (n) => props.find((p) => p.name.getText(sf) === n);
        const name = get("name");
        if (
          name &&
          ((get("inputSchema") && get("outputSchema")) || get("description"))
        ) {
          const value = string(name.initializer, file),
            line = sf.getLineAndCharacterOfPosition(name.pos).line + 1;
          if (value) entries.push({ name: value, path: file, line });
          else if (get("inputSchema") && get("outputSchema"))
            unresolved.push({
              path: file,
              line,
              expression: name.initializer.getText(sf),
            });
        }
      }
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        [
          "official",
          "enhanced",
          "native",
          "session",
          "artifact",
          "functionWorkflow",
        ].includes(node.expression.text)
      ) {
        const value = string(node.arguments[0], file),
          line = sf.getLineAndCharacterOfPosition(node.pos).line + 1;
        if (value) entries.push({ name: value, path: file, line });
      }
      ts.forEachChild(node, visit);
    }
    visit(sf);
  }
  const names = [...new Set(entries.map((e) => e.name))].sort();
  return {
    names,
    entries,
    unresolved,
    source_files: reads.sort((a, b) => a.path.localeCompare(b.path)),
  };
}
const result = {
  schema: 1,
  baseline: base,
  head,
  local_commit: execFileSync("git", ["-C", root, "rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim(),
  method:
    "Static named contract objects and the six existing contract factories, with literal/imported constant resolution. Prompt contracts and the separate discover_tools catalog wrapper are excluded. No upstream module is imported or executed.",
  inventories: {},
};
for (const kind of ["baseline", "current", "local"])
  result.inventories[kind] = await inventory(kind);
const sets = Object.fromEntries(
  Object.entries(result.inventories).map(([k, v]) => [k, new Set(v.names)]),
);
const before = JSON.parse(
  await fs.readFile(
    root + "/field-tests/upstream-rea-comparison-2026-11-18/comparison.json",
    "utf8",
  ),
);
result.baseline_cross_check = {
  missing: Object.keys(before.inventories.upstream).filter(
    (n) => !sets.baseline.has(n),
  ),
  extra: [...sets.baseline].filter(
    (n) => !Object.hasOwn(before.inventories.upstream, n),
  ),
};
result.new_upstream_names = [...sets.current].filter(
  (n) => !sets.baseline.has(n),
);
result.removed_upstream_names = [...sets.baseline].filter(
  (n) => !sets.current.has(n),
);
result.new_upstream_names_absent_locally = result.new_upstream_names.filter(
  (n) => !sets.local.has(n),
);
result.current_upstream_only = [...sets.current].filter(
  (n) => !sets.local.has(n),
);
result.local_only = [...sets.local].filter((n) => !sets.current.has(n));
const formatFacts = {};
for (const [kind, ref] of [
  ["baseline", base],
  ["current", head],
]) {
  const raw = git("show", ref + ":src/domain/artifactGraph.ts"),
    sf = ts.createSourceFile(
      "artifactGraph.ts",
      raw.toString(),
      ts.ScriptTarget.Latest,
      true,
    );
  let values;
  for (const st of sf.statements)
    if (ts.isVariableStatement(st))
      for (const d of st.declarationList.declarations)
        if (d.name.getText(sf) === "ARTIFACT_FORMAT_IDS") {
          let value = d.initializer;
          while (
            ts.isAsExpression(value) ||
            ts.isSatisfiesExpression(value) ||
            ts.isParenthesizedExpression(value)
          )
            value = value.expression;
          if (ts.isArrayLiteralExpression(value)) {
            values = [];
            for (const e of value.elements) {
              if (ts.isStringLiteralLike(e)) {
                values.push(e.text);
                continue;
              }
              if (
                !ts.isSpreadElement(e) ||
                e.expression.getText(sf) !== "ZIP_APPLICATION_PACKAGE_FORMATS"
              )
                throw Error("Unhandled format declaration element");
              const zipSource = git(
                  "show",
                  ref + ":src/domain/zipPackageFormat.ts",
                ),
                zipSf = ts.createSourceFile(
                  "zipPackageFormat.ts",
                  zipSource.toString(),
                  ts.ScriptTarget.Latest,
                  true,
                );
              let zipIds;
              for (const zst of zipSf.statements)
                if (ts.isVariableStatement(zst))
                  for (const zd of zst.declarationList.declarations)
                    if (
                      zd.name.getText(zipSf) ===
                      "ZIP_APPLICATION_PACKAGE_FORMATS"
                    ) {
                      let zv = zd.initializer;
                      while (
                        ts.isAsExpression(zv) ||
                        ts.isParenthesizedExpression(zv)
                      )
                        zv = zv.expression;
                      if (
                        ts.isArrayLiteralExpression(zv) &&
                        zv.elements.every(ts.isStringLiteralLike)
                      )
                        zipIds = zv.elements.map((v) => v.text);
                    }
              if (!zipIds) throw Error("Missing ZIP format declarations");
              values.push(...zipIds);
            }
          }
        }
  if (!values) throw Error("Missing declared format ID array");
  formatFacts[kind] = { sha256: sha(raw), ids: values };
}
result.format_declarations = {
  ...formatFacts,
  added: formatFacts.current.ids.filter(
    (n) => !formatFacts.baseline.ids.includes(n),
  ),
  removed: formatFacts.baseline.ids.filter(
    (n) => !formatFacts.current.ids.includes(n),
  ),
  qualification:
    "Declared format IDs; does not establish parser/runtime support for all bytes or complete source recovery.",
};
if (
  result.baseline_cross_check.missing.length ||
  result.baseline_cross_check.extra.length
)
  throw Error("Baseline inventory differs from the earlier sealed inventory");
const catalog = JSON.parse(
  await fs.readFile(
    root +
      "/field-tests/upstream-kernel-module-2026-12-09/mcp-final/catalog.json",
    "utf8",
  ),
);
const localAdvertised = new Set(catalog.map((t) => t.name));
result.local_catalog_cross_check = {
  missing: [...localAdvertised].filter((n) => !sets.local.has(n)),
  extra: [...sets.local].filter((n) => !localAdvertised.has(n)),
};
if (
  result.local_catalog_cross_check.missing.length ||
  result.local_catalog_cross_check.extra.length
)
  throw Error("Local inventory differs from the sealed public catalog");
await fs.writeFile(
  out + "/contract-inventory.json",
  JSON.stringify(result, null, 2) + "\n",
);
console.log(
  JSON.stringify({
    counts: Object.fromEntries(
      Object.entries(result.inventories).map(([k, v]) => [k, v.names.length]),
    ),
    baseline_cross_check: result.baseline_cross_check,
    unresolved: Object.fromEntries(
      Object.entries(result.inventories).map(([k, v]) => [k, v.unresolved]),
    ),
    new_names: result.new_upstream_names,
    added_format_ids: result.format_declarations.added,
    removed: result.removed_upstream_names,
    new_names_absent_locally: result.new_upstream_names_absent_locally,
  }),
);
