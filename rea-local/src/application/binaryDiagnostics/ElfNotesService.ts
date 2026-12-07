import type { ExecutionOptions } from "../AnalysisProvider.js";
import { inspectInlineReport, parsePathInput } from "../InlineReportService.js";
import type { ElfNotesPort } from "./ElfNotesPort.js";
import {
  elfNotesSchema,
  inspectElfNotesInputSchema,
} from "../../domain/native/elfNotes.js";

/** Shared selection, range and source identity validation for CLI/MCP Evidence. */
export class ElfNotesService {
  constructor(readonly provider: ElfNotesPort) {}
  close(): Promise<void> {
    return this.provider.close();
  }
  inspect(rawInput: unknown, options?: ExecutionOptions) {
    return inspectInlineReport(
      {
        operation: "inspect_elf_notes",
        parseInput: (raw) =>
          parsePathInput("inspect_elf_notes", inspectElfNotesInputSchema, raw),
        reportSchema: elfNotesSchema,
        inputPath: (i) => i.path,
        reportPath: (r) => r.artifact.path,
        reportSha256: (r) => r.artifact.sha256,
        matchesSelection: (r, i) => {
          const tables = new Map(
            r.tables.map((t) => [t.kind + ":" + t.index, t]),
          );
          const within = (
            range: { offset: number; bytes: number },
            parent: { offset: number; bytes: number },
          ) =>
            range.offset >= parent.offset &&
            range.offset - parent.offset <= parent.bytes - range.bytes;
          return (
            r.artifact.bytes <= i.max_file_bytes &&
            tables.size === r.tables.length &&
            r.coverage.examined_entries === r.entries.length &&
            r.entries.length <= i.max_entries &&
            r.coverage.examined_tables === r.tables.length &&
            r.tables.every((t) =>
              within(t.location, { offset: 0, bytes: r.artifact.bytes }),
            ) &&
            r.entries.every((e, index) => {
              const table = tables.get(e.table_kind + ":" + e.table_index);
              return (
                e.index === index &&
                table !== undefined &&
                within(e.location, table.location) &&
                within(e.descriptor.location, e.location) &&
                e.descriptor.location.offset >=
                  e.location.offset + 12 + e.namesz &&
                e.descriptor.bytes === e.descsz &&
                e.descriptor.location.bytes === e.descsz &&
                (e.descsz <= 64
                  ? e.descriptor.hex !== null &&
                    e.descriptor.hex.length === e.descsz * 2
                  : e.descriptor.hex === null)
              );
            })
          );
        },
        malformedMessage:
          "ELF note reader changed artifact identity, selected budgets, source ranges or occurrence coverage.",
        confidence: "observed",
      },
      (input, invocation) => this.provider.inspect(input, invocation),
      rawInput,
      options,
    );
  }
}
