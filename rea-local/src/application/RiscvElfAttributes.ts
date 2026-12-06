import type { FileHandle } from "node:fs/promises";
import type { ElfFamilyMetadata } from "../domain/binaryTargetTypes.js";
import { parseRiscvAttributes } from "../domain/riscvAttributes.js";
import { readElfAttributes } from "./ElfAttributes.js";

/** Inspect both typed RISC-V attribute origins through the caller's descriptor. */
export const readRiscvElfAttributes = (
  handle: FileHandle,
  metadata: ElfFamilyMetadata,
  checkCancelled: () => void,
  options: { readonly representationBudgetBytes: number },
) =>
  readElfAttributes(handle, metadata, checkCancelled, options, {
    label: "RISC-V",
    elfMachine: 243,
    sectionType: 0x70000003,
    programType: 0x70000003,
    parsePayload: parseRiscvAttributes,
  });
