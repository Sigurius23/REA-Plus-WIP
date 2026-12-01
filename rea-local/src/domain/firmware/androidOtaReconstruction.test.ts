import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import {
  androidOtaPayload,
  otaExtent as e,
  otaField as f,
  otaMessage as m,
} from "./androidOta.fixture.js";
import { parseAndroidOtaImage } from "./androidOtaImage.js";
import { reconstructAndroidOtaPartition } from "./androidOtaReconstruction.js";
import {
  androidOtaReconstructedPartitionMetadataSchema,
  androidOtaReconstructionSummarySchema,
} from "./androidOtaReconstructionMetadata.js";
const capacity = {
  maxOutputBytes: 134217728,
  maxElements: 65536,
  maxMetadataBytes: 33554432,
  maxHashBytes: 1073741824,
};
const hash = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const op = (
  type: number,
  dst: readonly [number | bigint, number | bigint][],
  options: {
    offset?: number | bigint;
    length?: number | bigint;
    src?: boolean;
  } = {},
) =>
  m(
    f(1, type),
    ...(options.offset === undefined ? [] : [f(2, options.offset)]),
    ...(options.length === undefined ? [] : [f(3, options.length)]),
    ...(options.src ? [f(4, e(0, 1)), f(5, 4), f(9, Buffer.alloc(32))] : []),
    ...dst.map(([at, n]) => f(6, e(at, n))),
  );
function fixture(
  size: number | bigint | null,
  operations: readonly Uint8Array[],
  blob = Buffer.from("ABCDEFGH"),
  options: { declaredHash?: Uint8Array; delta?: boolean; block?: number } = {},
) {
  const info =
    size === null
      ? new Uint8Array()
      : f(
          7,
          m(
            f(1, size),
            ...(options.declaredHash === undefined
              ? []
              : [f(2, options.declaredHash)]),
          ),
        );
  const manifest = m(
    f(3, options.block ?? 4),
    ...(options.delta ? [f(12, 9)] : []),
    f(
      13,
      m(
        f(1, "../logical"),
        ...(options.delta ? [f(6, m(f(1, 8), f(2, Buffer.alloc(32))))] : []),
        info,
        ...operations.map((o) => f(8, o)),
      ),
    ),
  );
  const bytes = androidOtaPayload({ manifest, blob });
  const parsed = parseAndroidOtaImage(bytes, capacity);
  if (!parsed.ok) throw Error(parsed.error.message);
  return { bytes, payload: parsed.value.metadata };
}
const reconstruct = (input: ReturnType<typeof fixture>, caps = capacity) => {
  const r = reconstructAndroidOtaPartition(input.bytes, input.payload, 0, caps);
  if (!r.ok) throw Error(r.error.message);
  return r.value;
};
it("reconstructs ordered REPLACE/ZERO with exact proof, valid declared hash and no source/device claim", () => {
  const expected = Buffer.from([65, 66, 67, 68, 0, 0, 0, 0]);
  const input = fixture(
    8,
    [op(0, [[0, 1]], { offset: 0, length: 4 }), op(6, [[1, 1]])],
    Buffer.from("ABCD"),
    { declaredHash: Buffer.from(hash(expected), "hex") },
  );
  const r = reconstruct(input);
  expect(r.bytes).toEqual(expected);
  expect(r.integrityFailures).toEqual([]);
  expect(
    androidOtaReconstructedPartitionMetadataSchema.parse(r.metadata),
  ).toEqual(r.metadata);
  expect(r.metadata).toMatchObject({
    path: "reconstructed/partition-0000.img",
    name: { value: "../logical" },
    partition_hash: { status: "valid", observed_hex: hash(expected) },
    coverage: "complete",
    replace_operations: 1,
    zero_operations: 1,
    source_hashes_verified: false,
    signatures_verified: false,
  });
  expect(
    r.metadata.writes.map((w) => [
      w.type_code,
      w.destination_offset,
      w.length,
      w.source_length,
    ]),
  ).toEqual([
    [0, 0, 4, 4],
    [6, 4, 4, 0],
  ]);
  expect(
    androidOtaReconstructionSummarySchema.parse({
      partition_index: 0,
      path: r.metadata.path,
      output_size: r.metadata.output_size,
      sha256: r.metadata.sha256,
      partition_hash_status: r.metadata.partition_hash.status,
    }),
  ).toMatchObject({ output_size: 8 });
});
it("honors manifest order and repeated overlapping writes without merging away provenance", () => {
  const input = fixture(8, [
    op(
      0,
      [
        [1, 1],
        [0, 1],
      ],
      { offset: 0, length: 8 },
    ),
    op(6, [[0, 1]]),
    op(0, [[0, 1]], { offset: 4, length: 4 }),
  ]);
  const r = reconstruct(input);
  expect(r.bytes).toEqual(Buffer.from("EFGHABCD"));
  expect(r.metadata.overlap_write_bytes).toBe(8);
  expect(r.metadata.writes.map((w) => w.operation_index)).toEqual([0, 0, 1, 2]);
});
it("retains the full extent-stream cursor when clipping the final logical block", () => {
  const input = fixture(6, [
    op(
      0,
      [
        [1, 1],
        [0, 1],
      ],
      { offset: 0, length: 8 },
    ),
  ]);
  const r = reconstruct(input);
  expect(r.bytes).toEqual(Buffer.from("EFGHAB"));
  expect(r.metadata.operations[0]?.ignored_data_bytes).toBe(2);
  expect(
    r.metadata.writes.map((w) => [
      w.extent_stream_offset,
      w.length,
      w.clipped_block_bytes,
    ]),
  ).toEqual([
    ["0", 2, 2],
    ["4", 4, 0],
  ]);
});
it("allows exactly supplied partial logical data while never inventing short REPLACE padding", () => {
  const r = reconstruct(
    fixture(3, [op(0, [[0, 1]], { offset: 0, length: 3 })], Buffer.from("ABC")),
  );
  expect(r.bytes).toEqual(Buffer.from("ABC"));
  const input = fixture(
    4,
    [op(0, [[0, 1]], { offset: 0, length: 3 })],
    Buffer.from("ABC"),
  );
  expect(
    reconstructAndroidOtaPartition(input.bytes, input.payload, 0, capacity),
  ).toMatchObject({
    ok: false,
    error: {
      kind: "unsupported",
      message: expect.stringContaining("implicit zero padding"),
    },
  });
});
it("ignores unused source declarations and the delta label for source-independent types", () => {
  const r = reconstruct(
    fixture(
      8,
      [
        op(0, [[0, 1]], { offset: 0, length: 4, src: true }),
        op(6, [[1, 1]], { src: true }),
      ],
      Buffer.from("ABCD"),
      { delta: true },
    ),
  );
  expect(r.bytes).toEqual(Buffer.from([65, 66, 67, 68, 0, 0, 0, 0]));
  expect(r.metadata.source_hashes_verified).toBe(false);
});
it("rejects explicit ZERO data_offset/data_length presence, including numeric zero", () => {
  for (const options of [
    { offset: 0 },
    { length: 0 },
    { offset: 0, length: 0 },
  ]) {
    const input = fixture(4, [op(6, [[0, 1]], options)]);
    expect(
      reconstructAndroidOtaPartition(input.bytes, input.payload, 0, capacity),
    ).toMatchObject({
      ok: false,
      error: {
        kind: "format",
        message: expect.stringContaining("even explicit zero"),
      },
    });
  }
});
it("refuses unsupported operations, sparse holes, missing declarations, gaps, overruns and absent data", () => {
  const cases = [
    fixture(4, [op(4, [[0, 1]])]),
    fixture(4, [op(8, [[0, 1]], { offset: 0, length: 4 })]),
    fixture(4, [op(7, [[0, 1]])]),
    fixture(4, [op(99, [[0, 1]])]),
    fixture(4, [op(6, [[0xffffffffffffffffn, 1]])]),
    fixture(null, [op(6, [[0, 1]])]),
    fixture(8, [op(6, [[1, 1]])]),
    fixture(4, [op(0, [[0, 1]], { offset: 100, length: 4 })]),
    fixture(4, [op(0, [[0, 1]], { length: 4 })]),
  ];
  for (const input of cases)
    expect(
      reconstructAndroidOtaPartition(input.bytes, input.payload, 0, capacity),
    ).toMatchObject({ ok: false, error: { kind: "unsupported" } });
  const overrun = fixture(4, [op(6, [[1, 1]])]);
  expect(
    reconstructAndroidOtaPartition(overrun.bytes, overrun.payload, 0, capacity),
  ).toMatchObject({ ok: false, error: { kind: "format" } });
  const extra = fixture(4, [op(0, [[0, 1]], { offset: 0, length: 5 })]);
  expect(
    reconstructAndroidOtaPartition(extra.bytes, extra.payload, 0, capacity),
  ).toMatchObject({ ok: false, error: { kind: "format" } });
});
it("preserves bytes and exact invalid/unverified partition hash facts for the caller integrity policy", () => {
  const input = fixture(
    4,
    [op(0, [[0, 1]], { offset: 0, length: 4 })],
    Buffer.from("ABCD"),
    { declaredHash: Buffer.alloc(32) },
  );
  const r = reconstruct(input);
  expect(r.bytes).toEqual(Buffer.from("ABCD"));
  expect(r.integrityFailures).toHaveLength(1);
  expect(r.metadata.partition_hash).toEqual({
    declared_hex: "00".repeat(32),
    observed_hex: hash(Buffer.from("ABCD")),
    status: "invalid",
  });
  const short = reconstruct(
    fixture(4, [op(6, [[0, 1]])], Buffer.alloc(0), {
      declaredHash: Buffer.from([1, 2]),
    }),
  );
  expect(short.metadata.partition_hash.status).toBe("unverified");
  expect(short.integrityFailures).toEqual([]);
});
it("charges all output, repeated writes, proof metadata and image/hash work before allocation", () => {
  const input = fixture(4, [op(6, [[0, 1]])]);
  for (const [key, boundary] of [
    ["maxOutputBytes", "capacity"],
    ["maxHashBytes", "cpu"],
    ["maxMetadataBytes", "capacity"],
    ["maxElements", "capacity"],
  ] as const)
    expect(
      reconstructAndroidOtaPartition(input.bytes, input.payload, 0, {
        ...capacity,
        [key]: 0,
      }),
    ).toMatchObject({ ok: false, error: { kind: "limit", boundary } });
  const repeated = fixture(4, [
    op(6, [[0, 1]]),
    op(6, [[0, 1]]),
    op(6, [[0, 1]]),
  ]);
  expect(
    reconstructAndroidOtaPartition(repeated.bytes, repeated.payload, 0, {
      ...capacity,
      maxHashBytes: 19,
    }),
  ).toMatchObject({ ok: false, error: { kind: "limit", boundary: "cpu" } });
  const huge = fixture(9007199254740993n, []);
  expect(
    reconstructAndroidOtaPartition(huge.bytes, huge.payload, 0, capacity),
  ).toMatchObject({
    ok: false,
    error: { kind: "limit", boundary: "capacity" },
  });
});
it("keeps empty images explicit and reports unavailable selections without target retargeting", () => {
  const input = fixture(0, [], Buffer.alloc(0));
  const r = reconstruct(input);
  expect(r.bytes).toEqual(Buffer.alloc(0));
  expect(r.metadata.sha256).toBe(hash(Buffer.alloc(0)));
  expect(r.metadata.coverage).toBe("complete");
  expect(
    reconstructAndroidOtaPartition(input.bytes, input.payload, 1, capacity),
  ).toMatchObject({ ok: false, error: { kind: "unsupported" } });
  expect(
    reconstructAndroidOtaPartition(input.bytes, input.payload, -1, capacity),
  ).toMatchObject({ ok: false, error: { kind: "format" } });
});
it("preserves cancellation reasons during planning", () => {
  const input = fixture(4, [op(6, [[0, 1]])]);
  const controller = new AbortController();
  controller.abort(new Error("stop reconstruction"));
  expect(() =>
    reconstructAndroidOtaPartition(
      input.bytes,
      input.payload,
      0,
      capacity,
      controller.signal,
    ),
  ).toThrow("stop reconstruction");
});

it("does not demand nonexistent source padding for a trailing zero-block destination declaration", () => {
  const input = fixture(
    3,
    [
      op(
        0,
        [
          [0, 1],
          [1, 0],
        ],
        { offset: 0, length: 3 },
      ),
    ],
    Buffer.from("ABC"),
  );
  const r = reconstruct(input);
  expect(r.bytes).toEqual(Buffer.from("ABC"));
  expect(r.metadata.writes[1]).toMatchObject({
    length: 0,
    source_length: 0,
    extent_stream_offset: "4",
  });
});
