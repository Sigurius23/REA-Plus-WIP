import { z } from "zod";
import { localPathStringSchema } from "../localPath.js";

const offset = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const entropy = z.number().min(0).max(8);
const blockSize = z.literal([
  256, 512, 1024, 2048, 4096, 8192, 16384, 32768, 65536,
]);

/** Resolution is relative to the selected window; identity remains file-wide. */
export const inspectByteEntropyInputSchema = z.strictObject({
  path: localPathStringSchema,
  block_size: blockSize.default(4096),
  offset: offset.default(0),
  length: offset.optional(),
  max_blocks: z
    .number()
    .int()
    .positive()
    .max(0xffffffff)
    .default(32768)
    .describe(
      "Caller budget for retained block rows; checked before reading bytes. Raising it increases memory and output size. The upper bound is the JavaScript array length limit.",
    ),
});

export const byteEntropySchema = z.strictObject({
  artifact: z.strictObject({
    path: z.string(),
    bytes: offset,
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  block_size: blockSize,
  window: z.strictObject({ offset, length: offset }),
  file_entropy: entropy,
  thresholds: z.strictObject({ high: entropy, low: entropy }),
  blocks: z.array(z.strictObject({ offset, length: offset, entropy })),
  runs: z.array(
    z.strictObject({
      offset,
      length: offset,
      classification: z.enum(["high", "low"]),
    }),
  ),
  limitations: z.array(z.string()),
});
export type ByteEntropy = z.output<typeof byteEntropySchema>;

/** Shannon entropy in bits/byte; round only at the reporting boundary. */
export const entropyFromCounts = (
  counts: ArrayLike<number>,
  length: number,
): number => {
  if (length === 0) return 0;
  let value = 0;
  for (let i = 0; i < counts.length; i++) {
    const count = counts[i] ?? 0;
    if (count > 0) {
      const p = count / length;
      value -= p * Math.log2(p);
    }
  }
  return Math.round(value * 10000) / 10000;
};

export const computeBlockEntropy = (bytes: Uint8Array): number => {
  const counts = new Float64Array(256);
  for (const byte of bytes) counts[byte] = (counts[byte] ?? 0) + 1;
  return entropyFromCounts(counts, bytes.length);
};

/** Classify rounded measurements; only adjacent equally classified blocks merge. */
export const mergeEntropyRuns = (
  blocks: ByteEntropy["blocks"],
  thresholds: ByteEntropy["thresholds"],
): ByteEntropy["runs"] => {
  const runs: ByteEntropy["runs"] = [];
  for (const block of blocks) {
    const classification =
      block.entropy >= thresholds.high
        ? "high"
        : block.entropy <= thresholds.low
          ? "low"
          : null;
    if (classification === null || block.length === 0) continue;
    const previous = runs.at(-1);
    if (
      previous?.classification === classification &&
      previous.offset + previous.length === block.offset
    )
      previous.length += block.length;
    else
      runs.push({ offset: block.offset, length: block.length, classification });
  }
  return runs;
};
