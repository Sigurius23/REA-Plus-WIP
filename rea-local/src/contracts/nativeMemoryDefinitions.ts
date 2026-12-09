import {
  instructionQueryFields,
  instructionSearchPageFields,
  validateInstructionSearch,
} from "../domain/native/nativeInstructionSearch.js";
import { z } from "zod";
import {
  byteSearchPageFields,
  bytePatternFields,
  validateBytePattern,
} from "../domain/native/bytePattern.js";
import { address, document } from "./toolContractHelpers.js";

/** Provider-neutral memory and original-file mapping definitions. */
export const NATIVE_MEMORY_TOOL_DEFINITIONS = {
  search_instructions: {
    name: "search_instructions",
    description:
      "Find analyzed instructions by mnemonic, operand text and decoded immediate value. All supplied criteria must match one instruction; operand text and scalar may match different operands. Require at least one query criterion. Scope one procedure body OR inclusive start/end bounds, otherwise loaded initialized non-overlay memory. Returns exact addresses, containing functions, operands, bytes and matched immediate facts. Scalars include decoded memory displacements, exclude address-valued branch/call targets, and do not reconstruct constants split across instructions. Only existing Listing instructions are searched; an empty result never proves byte-pattern absence. Each page stops at limit matches or max_instructions examined instructions; complete and next_cursor describe remaining analyzed instructions, truncated names an instruction-budget stop. Continue with the same target, profile, query, scope, document and unchanged Program generation; budgets may change. Ghidra only; other providers report unavailable.",
    inputSchema: z
      .strictObject({
        ...instructionQueryFields,
        ...instructionSearchPageFields,
        document,
        procedure: z.string().min(1).optional(),
        start: address.optional(),
        end: address.optional(),
      })
      .superRefine(validateInstructionSearch),
  },
  search_bytes: {
    name: "search_bytes",
    description:
      "Find masked byte signatures in initialized byte-addressed analyzed memory. Hex byte pairs and ?? wildcards are supported; an optional equal-length hex mask selects bits. Bounds are inclusive. Without bounds, unloaded blocks and loaded overlays are skipped and listed separately; select an overlay address space with start or end to search it. Matches are ordered by provider address and may span adjacent eligible initialized blocks; gaps and excluded blocks end a contiguous range. A match’s segment and file offset describe its starting address. Coverage describes this page, including lookahead overlap; reuse the same query and analyzed Program generation with next_cursor to continue. Changing metadata may invalidate the cursor. Uninitialized blocks are listed separately. Ghidra only; Hopper is unavailable.",
    inputSchema: z
      .strictObject({
        ...bytePatternFields,
        document,
        start: address.optional(),
        end: address.optional(),
        ...byteSearchPageFields,
      })
      .superRefine(validateBytePattern),
  },

  read_bytes: {
    name: "read_bytes",
    description:
      "Read analyzed bytes from one provider-normalized virtual address. The hexadecimal payload reports the exact returned length; incomplete reads remain explicit and unsupported provider APIs return typed capability unavailability.",
    inputSchema: z.object({
      address,
      length: z.number().int().min(1).default(256),
      document,
    }),
  },
  address_to_file_offset: {
    name: "address_to_file_offset",
    description:
      "Map one provider-normalized virtual address to its original nonnegative file offset. Ghidra requires a unique source mapping backed by the full immutable original target; auxiliary or partial FileBytes coordinates do not establish a target offset. Hopper verifies the original bytes against the selected executable digest and translates FAT image-relative offsets using the loaded header. Results preserve the provider coordinate, image base, and source path. Unmapped addresses fail explicitly; changed or unavailable sources return typed errors retaining native mapping facts as partial evidence.",
    inputSchema: z.object({ address, document }),
  },
} as const;
