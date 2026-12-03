import type { BinaryTarget } from "../domain/binaryTargetTypes.js";
import { ghidraMipsUnsupportedReason } from "./GhidraMipsProfile.js";
import {
  ghidraPspUnsupportedReason,
  isGhidraPspTarget,
} from "./GhidraPspProfile.js";
import { ghidraRiscvUnsupportedReason } from "./GhidraRiscvProfile.js";

/** Route processor declarations to their qualified interpretation owner. */
export const ghidraProcessorUnsupportedReason = (
  target: BinaryTarget,
): string | null => {
  if (target.kind !== "executable") return null;
  if (target.architecture === "riscv")
    return ghidraRiscvUnsupportedReason(target);
  if (isGhidraPspTarget(target)) return ghidraPspUnsupportedReason(target);
  return ghidraMipsUnsupportedReason(target);
};
