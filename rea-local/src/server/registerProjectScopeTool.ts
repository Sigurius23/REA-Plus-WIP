import type { EvidenceMcpServer } from "./EvidenceMcpServer.js";
import { calculateProjectScope } from "../application/ProjectScopeService.js";
import type { EvidenceWriter } from "../application/investigation/InvestigationRecordPort.js";
import { toolContract } from "../contracts/toolContracts.js";
import type { Logger } from "pino";
import { createEvidenceToolHandler } from "./contractToolHandler.js";
import type { WithAdmittedAnalysis } from "./analysisAdmission.js";
import { toolRegistrationOptions } from "./toolRegistrationOptions.js";

/** Retain requested project estimates through the ordinary Evidence workflow. */
export const registerProjectScopeTool = (
  server: EvidenceMcpServer,
  logger: Logger,
  recordEvidence?: EvidenceWriter["recordEvidence"],
  withAdmittedAnalysis?: WithAdmittedAnalysis,
): void => {
  const contract = toolContract("estimate_project_scope");
  const handler = createEvidenceToolHandler(
    server,
    (input, options) => Promise.resolve(calculateProjectScope(input, options)),
    logger,
    recordEvidence,
    withAdmittedAnalysis,
  );
  server.registerTool(
    contract.name,
    toolRegistrationOptions(contract),
    handler(contract),
  );
};
