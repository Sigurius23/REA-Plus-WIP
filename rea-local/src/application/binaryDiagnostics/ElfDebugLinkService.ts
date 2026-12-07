import type { ExecutionOptions } from "../AnalysisProvider.js";
import {
  inspectInlineReport,
  parseInputWithAbsolutePaths,
} from "../InlineReportService.js";
import type { ElfDebugLinkPort } from "./ElfDebugLinkPort.js";
import {
  elfDebugLinkSchema,
  inspectElfDebugLinkInputSchema,
} from "../../domain/native/elfDebugLink.js";

/** Source/candidate selection and complete-phase checks shared by CLI and MCP. */
export class ElfDebugLinkService {
  constructor(readonly provider: ElfDebugLinkPort) {}
  close(): Promise<void> {
    return this.provider.close();
  }
  inspect(rawInput: unknown, options?: ExecutionOptions) {
    return inspectInlineReport(
      {
        operation: "inspect_elf_debug_link",
        parseInput: (raw) =>
          parseInputWithAbsolutePaths(
            "inspect_elf_debug_link",
            inspectElfDebugLinkInputSchema,
            raw,
            (input) => [
              [["path"], input.path],
              [["candidate_path"], input.candidate_path],
            ],
          ),
        reportSchema: elfDebugLinkSchema,
        inputPath: (i) => i.path,
        reportPath: (r) => r.artifact.path,
        reportSha256: (r) => r.artifact.sha256,
        matchesSelection: (r, i) => {
          const within = (
            span: { offset: number; bytes: number },
            maximum: number,
          ) => span.offset <= maximum - span.bytes;
          const idsWithin = (id: typeof r.build_id, bytes: number) =>
            id.sources.every(
              (s) =>
                within(s.note, bytes) &&
                within(s.descriptor, bytes) &&
                s.descriptor.offset >= s.note.offset &&
                s.descriptor.bytes <=
                  s.note.bytes - (s.descriptor.offset - s.note.offset) &&
                s.hex.length === s.descriptor.bytes * 2,
            );
          return (
            r.artifact.bytes <= i.max_file_bytes &&
            idsWithin(r.build_id, r.artifact.bytes) &&
            r.sections.every(
              (s) =>
                s.location === null || within(s.location, r.artifact.bytes),
            ) &&
            (i.candidate_path === undefined
              ? r.candidate === null && r.verification === null
              : r.candidate !== null &&
                r.candidate.artifact.path === i.candidate_path &&
                r.candidate.artifact.bytes <= i.max_candidate_file_bytes &&
                idsWithin(r.candidate.build_id, r.candidate.artifact.bytes) &&
                r.verification !== null &&
                r.verification.candidate_path === i.candidate_path &&
                r.verification.status !== "incomplete" &&
                r.verification.crc32.observed_hex === r.candidate.crc32_hex)
          );
        },
        malformedMessage:
          "ELF debug-link reader changed artifact identity, candidate selection, source ranges or completion phase.",
        confidence: "derived",
      },
      (input, invocation) => this.provider.inspect(input, invocation),
      rawInput,
      options,
    );
  }
}
