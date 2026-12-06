import type { FileHandle } from "node:fs/promises";
import type { ElfFamilyMetadata } from "../domain/binaryTargetTypes.js";
import { parseMipsGnuAttributes } from "../domain/mipsGnuAttributes.js";
import { readElfAttributes } from "./ElfAttributes.js";

/** Typed SHT_GNU_ATTRIBUTES only; compression and foreign payloads stay opaque. */
export const readMipsGnuElfAttributes = (
  handle: FileHandle,
  metadata: ElfFamilyMetadata,
  checkCancelled: () => void,
  options: { readonly representationBudgetBytes: number },
) =>
  readElfAttributes(handle, metadata, checkCancelled, options, {
    label: "MIPS GNU",
    elfMachine: 8,
    sectionType: 0x6ffffff5,
    inspectSectionFlags: true,
    parsePayload: parseMipsGnuAttributes,
  });
