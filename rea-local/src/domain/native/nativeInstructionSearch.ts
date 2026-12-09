import { z } from "zod";

/** Java array indexing bounds a page; transport and memory limits remain separate. */
export const MAX_INSTRUCTION_SEARCH_MATCHES = 2147483647;

/** Caller-owned page and examined-instruction resource budgets, independent of query identity. */
export const instructionSearchPageFields = {
  limit: z
    .number()
    .int()
    .min(1)
    .max(MAX_INSTRUCTION_SEARCH_MATCHES)
    .default(100),
  max_instructions: z.number().int().min(1).max(2147483647).default(100000),
  cursor: z.string().min(1).optional(),
};

const SIGNED_64_MINIMUM = -(2n ** 63n);
const UNSIGNED_64_MAXIMUM = 2n ** 64n - 1n;
const SCALAR_SYNTAX = /^-?(?:0[xX][0-9a-fA-F]+|[0-9]+)$/u;
const MASK_SYNTAX = /^0[xX][0-9a-fA-F]+$/u;

/**
 * Parse one caller scalar: decimal or 0x-prefixed hexadecimal, optionally
 * negated. The value must be representable as a signed or unsigned 64-bit
 * integer; undefined reports any other spelling.
 */
export const parseInstructionScalar = (text: string): bigint | undefined => {
  if (!SCALAR_SYNTAX.test(text)) return undefined;
  const negative = text.startsWith("-");
  const magnitude = BigInt(negative ? text.slice(1) : text);
  const value = negative ? -magnitude : magnitude;
  return value < SIGNED_64_MINIMUM || value > UNSIGNED_64_MAXIMUM
    ? undefined
    : value;
};

const parseScalarMask = (text: string): bigint | undefined => {
  if (!MASK_SYNTAX.test(text)) return undefined;
  const value = BigInt(text);
  return value === 0n || value > UNSIGNED_64_MAXIMUM ? undefined : value;
};

/**
 * Query fields shared by the public contract and the provider request. At
 * least one of mnemonic, operand and scalar must be supplied; supplied
 * criteria must all match one instruction.
 */
export const instructionQueryFields = {
  mnemonic: z
    .string()
    .min(1)
    .optional()
    .describe(
      "Instruction mnemonic. literal mode compares the whole provider mnemonic (for example cpuid, svc or mrs); regex mode searches it, so anchor with ^...$ for an exact mnemonic.",
    ),
  operand: z
    .string()
    .min(1)
    .optional()
    .describe(
      "Operand text. literal mode finds this text inside one operand's provider representation (for example TPIDR_EL0 or fs:); regex mode searches each operand.",
    ),
  mode: z.enum(["literal", "regex"]).default("literal"),
  // Ghidra matches instruction text, so describe its folding rather than the
  // shared multi-provider wording.
  case_sensitive: z
    .boolean()
    .default(false)
    .describe(
      "Whether mnemonic and operand matching distinguishes case; scalar is unaffected. Case-insensitive literal matching uses Unicode simple case folding, one character at a time. Regex mode uses Java regular expressions with Unicode-aware case-insensitive matching.",
    ),
  scalar: z
    .string()
    .optional()
    .describe(
      "Decoded immediate operand value: decimal or 0x hexadecimal, optionally negated, within 64 bits. It matches the provider's signed or unsigned reading of an immediate, so -1 matches an all-ones immediate of any width as a signed value, and 0xffffffff matches a 32-bit all-ones immediate. Only immediate (Scalar) operands match, including memory displacements; branch and call targets and RIP/PC-relative addresses do not. Constants split across instructions are not combined.",
    ),
  scalar_mask: z
    .string()
    .optional()
    .describe(
      "Optional 0x hexadecimal bit mask applied to both the immediate and scalar before comparison. Requires scalar.",
    ),
};

/** Semantic checks shared by public and provider inputs. */
export const validateInstructionSearch = (
  value: {
    readonly mnemonic?: string | undefined;
    readonly operand?: string | undefined;
    readonly scalar?: string | undefined;
    readonly scalar_mask?: string | undefined;
    readonly procedure?: string | undefined;
    readonly start?: string | undefined;
    readonly end?: string | undefined;
  },
  context: z.RefinementCtx,
): void => {
  if (
    value.mnemonic === undefined &&
    value.operand === undefined &&
    value.scalar === undefined
  )
    context.addIssue({
      code: "custom",
      path: [],
      message: "Supply at least one of mnemonic, operand, or scalar",
    });
  if (
    value.scalar !== undefined &&
    parseInstructionScalar(value.scalar) === undefined
  )
    context.addIssue({
      code: "custom",
      path: ["scalar"],
      message:
        "Use a decimal or 0x hexadecimal integer, optionally negated, within signed or unsigned 64 bits",
    });
  if (value.scalar_mask !== undefined) {
    if (value.scalar === undefined)
      context.addIssue({
        code: "custom",
        path: ["scalar_mask"],
        message: "scalar_mask requires scalar",
      });
    if (parseScalarMask(value.scalar_mask) === undefined)
      context.addIssue({
        code: "custom",
        path: ["scalar_mask"],
        message: "Use a nonzero 0x hexadecimal mask within 64 bits",
      });
  }
  if (
    value.procedure !== undefined &&
    (value.start !== undefined || value.end !== undefined)
  )
    context.addIssue({
      code: "custom",
      path: ["procedure"],
      message: "Select either procedure or start/end bounds, not both",
    });
};

const searchAddress = z
  .string()
  .regex(/^(?:(?:[A-Za-z0-9._~-]|%[0-9A-F]{2})+:)?0x[0-9a-f]+$/u);
const scopeRange = z.strictObject({ start: searchAddress, end: searchAddress });

function coordinate(address: string): { space: string; offset: bigint } {
  const colon = address.lastIndexOf(":");
  return {
    space: colon < 0 ? "" : address.slice(0, colon),
    offset: BigInt(address.slice(colon + 1)),
  };
}
function ordered(low: string, high: string): boolean {
  const a = coordinate(low),
    b = coordinate(high);
  return a.space === b.space && a.offset <= b.offset;
}

/** One page of analyzed instructions that matched every supplied criterion. */
export const instructionSearchResultSchema = z
  .strictObject({
    matches: z
      .array(
        z.strictObject({
          address: searchAddress,
          procedure: z
            .strictObject({ address: searchAddress, name: z.string() })
            .nullable()
            .describe(
              "Function containing the instruction; null outside every function.",
            ),
          mnemonic: z.string(),
          operands: z
            .array(z.string())
            .describe("Provider operand representations in operand order."),
          bytes: z
            .string()
            .regex(/^(?:[0-9a-f]{2})+$/u)
            .describe("Instruction bytes as lowercase hexadecimal."),
          matched_operand: z
            .int()
            .nonnegative()
            .nullable()
            .describe(
              "Operand index that satisfied scalar, else operand; null when only mnemonic was queried.",
            ),
          matched_text_operand: z
            .number()
            .int()
            .nonnegative()
            .nullable()
            .describe(
              "Operand index satisfying the operand-text query, independent of the scalar operand; null when operand was not queried.",
            ),
          matched_scalar: z
            .strictObject({
              unsigned: z.string().regex(/^0x[0-9a-f]+$/u),
              signed: z.string().regex(/^-?[0-9]+$/u),
              bit_width: z.int().nonnegative().max(64),
            })
            .nullable()
            .describe("The decoded immediate that matched scalar."),
        }),
      )
      .max(MAX_INSTRUCTION_SEARCH_MATCHES),
    searched: z.strictObject({
      scope: z
        .enum(["program", "range", "procedure"])
        .describe(
          "program covers loaded, initialized, non-overlay memory; range covers the inclusive start/end bounds; procedure covers one function body.",
        ),
      ranges: z
        .array(scopeRange)
        .describe("Inclusive address ranges selected by the scope."),
      skipped: z
        .array(
          z.strictObject({
            segment: z.string(),
            reason: z.enum(["not_loaded", "overlay", "uninitialized"]),
          }),
        )
        .describe(
          "Memory blocks a program-scope search excluded; select a range to search a loaded overlay.",
        ),
      instructions: z
        .int()
        .nonnegative()
        .max(Number.MAX_SAFE_INTEGER)
        .describe("Analyzed instructions examined on this page."),
      first: searchAddress
        .nullable()
        .describe("First instruction examined on this page."),
      last: searchAddress
        .nullable()
        .describe("Last instruction examined on this page."),
    }),
    budget: z.strictObject({
      parameter: z.literal("max_instructions"),
      max_instructions: z.int().positive().max(2147483647),
    }),
    truncated: z
      .boolean()
      .describe(
        "The page stopped because it examined max_instructions instructions; continue with next_cursor or raise max_instructions.",
      ),
    complete: z
      .boolean()
      .describe(
        "No analyzed instruction remains in the scope. Bytes not disassembled into instructions are never searched.",
      ),
    next_cursor: z.string().min(1).nullable(),
  })
  .superRefine((value, context) => {
    if (value.complete !== (value.next_cursor === null))
      context.addIssue({
        code: "custom",
        message: "Instruction search completion and continuation disagree",
      });
    if (value.truncated && value.complete)
      context.addIssue({
        code: "custom",
        message: "A truncated instruction search cannot be complete",
      });
    if (value.searched.instructions > value.budget.max_instructions)
      context.addIssue({
        code: "custom",
        message: "Instruction search examined more than its budget",
      });
    if (value.matches.length > value.searched.instructions)
      context.addIssue({
        code: "custom",
        message:
          "Instruction search reported more matches than examined instructions",
      });
    if (
      (value.searched.first === null) !== (value.searched.instructions === 0) ||
      (value.searched.last === null) !== (value.searched.instructions === 0)
    )
      context.addIssue({
        code: "custom",
        message: "Instruction search coverage and examined count disagree",
      });
    const rangesValid = value.searched.ranges.every((range) =>
      ordered(range.start, range.end),
    );
    const inScope = (address: string) =>
      value.searched.ranges.some(
        (range) => ordered(range.start, address) && ordered(address, range.end),
      );
    if (
      !rangesValid ||
      (value.searched.first !== null && !inScope(value.searched.first)) ||
      (value.searched.last !== null && !inScope(value.searched.last))
    )
      context.addIssue({
        code: "custom",
        message: "Instruction coverage must lie in ordered selected ranges",
      });
    value.matches.forEach((match, index) => {
      if (!inScope(match.address))
        context.addIssue({
          code: "custom",
          path: ["matches", index, "address"],
          message: "Instruction match lies outside selected scope",
        });
      if (
        match.matched_operand !== null &&
        match.matched_operand >= match.operands.length
      )
        context.addIssue({
          code: "custom",
          path: ["matches", index, "matched_operand"],
          message:
            "Matched operand index is outside the instruction's operands",
        });
      if (
        match.matched_text_operand !== null &&
        match.matched_text_operand >= match.operands.length
      )
        context.addIssue({
          code: "custom",
          path: ["matches", index, "matched_text_operand"],
          message:
            "Matched text operand index is outside the instruction's operands",
        });
      if (match.matched_scalar !== null && match.matched_operand === null)
        context.addIssue({
          code: "custom",
          path: ["matches", index, "matched_operand"],
          message: "A matched scalar must name the operand it came from",
        });
    });
  });
