import type { ExecutionOptions } from "../AnalysisProvider.js";
import { inspectInlineReport, parsePathInput } from "../InlineReportService.js";
import type { ElfDependenciesPort } from "./ElfDependenciesPort.js";
import {
  elfDependenciesSchema,
  inspectElfDependenciesInputSchema,
} from "../../domain/native/elfDependencies.js";
import type { JsonValue } from "../../domain/jsonValue.js";

/** Every decoded source span is checked after schema validation, including nested names. */
const spansWithin = (value: JsonValue, bytes: number): boolean => {
  if (value === null || typeof value !== "object") return true;
  if (Array.isArray(value)) return value.every((v) => spansWithin(v, bytes));
  if (
    "offset" in value &&
    "bytes" in value &&
    (typeof value.offset !== "number" ||
      typeof value.bytes !== "number" ||
      value.offset > bytes - value.bytes)
  )
    return false;
  return Object.values(value).every((v) => spansWithin(v, bytes));
};

/** Selection, coverage and identity checks shared by both public adapters. */
export class ElfDependenciesService {
  constructor(readonly provider: ElfDependenciesPort) {}
  close(): Promise<void> {
    return this.provider.close();
  }
  inspect(rawInput: unknown, options?: ExecutionOptions) {
    return inspectInlineReport(
      {
        operation: "inspect_elf_dependencies",
        parseInput: (raw) =>
          parsePathInput(
            "inspect_elf_dependencies",
            inspectElfDependenciesInputSchema,
            raw,
          ),
        reportSchema: elfDependenciesSchema,
        inputPath: (i) => i.path,
        reportPath: (r) => r.artifact.path,
        reportSha256: (r) => r.artifact.sha256,
        matchesSelection: (r, i) =>
          r.artifact.bytes <= i.max_file_bytes &&
          spansWithin(r, r.artifact.bytes) &&
          r.dynamic.entries.length <= i.max_dynamic_entries &&
          r.needed.length <= i.max_needed &&
          r.imports.length <= i.max_imports &&
          r.symbols.examined <= i.max_symbols &&
          r.coverage.examined_version_records <= i.max_versions &&
          r.coverage.examined_dynamic_entries === r.dynamic.entries.length &&
          r.coverage.examined_needed === r.needed.length &&
          r.coverage.examined_symbols === r.symbols.examined &&
          r.coverage.examined_imports === r.imports.length &&
          r.coverage.examined_version_records >=
            r.version_requirements.reduce(
              (n, v) => n + 1 + v.versions.length,
              0,
            ) +
              r.version_definitions.reduce(
                (n, v) => n + 1 + v.names.length,
                0,
              ) &&
          r.dynamic.entries.every((e, n) => e.index === n) &&
          r.needed.every((e, n) => e.index === n) &&
          r.imports.every(
            (e, n) => e.index === n && e.symbol_index < r.symbols.examined,
          ) &&
          r.coverage.status === (r.issues.length ? "partial" : "complete"),
        malformedMessage:
          "ELF dependency reader changed captured source identity, ranges, selected budgets or examined coverage.",
        confidence: "derived",
      },
      (input, invocation) => this.provider.inspect(input, invocation),
      rawInput,
      options,
    );
  }
}
