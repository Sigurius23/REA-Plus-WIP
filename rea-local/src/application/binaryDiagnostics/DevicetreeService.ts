import type { ExecutionOptions } from "../AnalysisProvider.js";
import { inspectInlineReport, parsePathInput } from "../InlineReportService.js";
import type { DevicetreePort } from "./DevicetreePort.js";
import {
  devicetreeSchema,
  inspectDevicetreeInputSchema,
} from "../../domain/firmware/devicetree.js";

/** Shared identity, caller-budget validation and Evidence creation for CLI/MCP. */
export class DevicetreeService {
  constructor(readonly provider: DevicetreePort) {}
  inspect(rawInput: unknown, options?: ExecutionOptions) {
    return inspectInlineReport(
      {
        operation: "inspect_devicetree",
        parseInput: (raw) =>
          parsePathInput(
            "inspect_devicetree",
            inspectDevicetreeInputSchema,
            raw,
          ),
        reportSchema: devicetreeSchema,
        matchesSelection: (report, input) =>
          report.artifact.bytes <= input.max_file_bytes &&
          report.coverage.examined_nodes === report.nodes.length &&
          report.nodes.length <= input.max_nodes &&
          report.coverage.examined_properties ===
            report.nodes.reduce((n, node) => n + node.properties.length, 0) &&
          report.coverage.examined_properties <= input.max_properties &&
          report.coverage.examined_reservations ===
            report.reservations.length &&
          report.reservations.length <= input.max_reservations &&
          report.header.totalsize <= report.artifact.bytes &&
          report.nodes.every((node) =>
            node.properties.every(
              (property) =>
                property.hex.length === property.bytes * 2 &&
                property.offset <= report.header.totalsize - property.bytes,
            ),
          ),
        inputPath: (input) => input.path,
        reportPath: (report) => report.artifact.path,
        reportSha256: (report) => report.artifact.sha256,
        malformedMessage:
          "Devicetree report changed artifact identity, caller selection or structural coverage.",
        confidence: "observed",
      },
      (input, invocation) => this.provider.inspect(input, invocation),
      rawInput,
      options,
    );
  }
  close(): Promise<void> {
    return this.provider.close();
  }
}
