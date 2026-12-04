import { describe, expect, it } from "vitest";
import { buildDolFixture, textFixture } from "./gamecubeDol.fixture.js";
import { parseDolHeader } from "./gamecubeDol.js";

describe("DOL structural declarations", () => {
  it("retains unused slots and reserved bytes from an offset header view", () => {
    const file = buildDolFixture({ bss: { address: 0xffffffff, size: 0 } });
    const view = new DataView(file.buffer);
    view.setUint32(4, 0xfffffff1, false);
    view.setUint32(0x4c, 3, false);
    file[0xfe] = 0xa5;
    const padded = new Uint8Array(file.length + 7);
    padded.set(file, 7);
    const parsed = parseDolHeader(padded.subarray(7, 7 + 0x100), file.length);
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.value.sections).toEqual([textFixture]);
    expect(parsed.value.rawHeaderHex).toBe(
      Buffer.from(file.subarray(0, 0x100)).toString("hex"),
    );
    expect(parsed.value.bss).toEqual({ address: 0xffffffff, size: 0 });
    expect(parsed.value.bssGaps).toEqual([]);
  });

  it("clips BSS/data intersections and keeps slot order distinct from address order", () => {
    const file = buildDolFixture({
      sections: [
        textFixture,
        {
          kind: "data",
          index: 7,
          fileOffset: 0x120,
          address: 0x80004020,
          size: 12,
        },
        {
          kind: "data",
          index: 1,
          fileOffset: 0x12c,
          address: 0x80003ff8,
          size: 12,
        },
        {
          kind: "data",
          index: 10,
          fileOffset: 0x138,
          address: 0x80004038,
          size: 16,
        },
      ],
      bss: { address: 0x80004000, size: 0x40 },
    });
    const parsed = parseDolHeader(file.subarray(0, 256), file.length);
    if (!parsed.ok) throw new Error(parsed.error);
    expect(
      parsed.value.sections.map(({ kind, index }) => [kind, index]),
    ).toEqual([
      ["text", 0],
      ["data", 1],
      ["data", 7],
      ["data", 10],
    ]);
    expect(parsed.value.bssOverlaps).toEqual([1, 7, 10]);
    expect(parsed.value.bssGaps).toEqual([
      { address: 0x80004004, size: 0x1c },
      { address: 0x8000402c, size: 12 },
    ]);
  });

  it("derives no BSS gaps when one data section covers the whole declaration", () => {
    const parsed = parseDolHeader(
      buildDolFixture({
        sections: [
          textFixture,
          {
            kind: "data",
            index: 2,
            fileOffset: 0x120,
            address: 0x80003ff0,
            size: 0x60,
          },
        ],
        bss: { address: 0x80004000, size: 0x40 },
      }),
    );
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.value.bssOverlaps).toEqual([2]);
    expect(parsed.value.bssGaps).toEqual([]);
  });

  it.each([NaN, Infinity, -1, 1.5])(
    "rejects invalid file facts %s before range arithmetic",
    (fileSize) => {
      expect(parseDolHeader(buildDolFixture(), fileSize)).toEqual({
        ok: false,
        error: "DOL file size must be a nonnegative safe integer",
      });
    },
  );

  it("rejects truncated supplied prefixes and declared physical files separately", () => {
    expect(parseDolHeader(new Uint8Array(255), 500)).toEqual({
      ok: false,
      error:
        "DOL header bytes are incomplete: needs 256 bytes; 255 were supplied",
    });
    expect(parseDolHeader(new Uint8Array(256), 255)).toEqual({
      ok: false,
      error: "DOL header is truncated: needs 256 bytes; the file has 255",
    });
  });

  it.each([
    {
      field: 0x00,
      value: 0xe4,
      message: "overlaps the 256-byte header extent",
    },
    { field: 0x90, value: 33, message: "exceeds the 288-byte file" },
    {
      field: 0x48,
      value: 0xfffffff0,
      message: "wraps the 32-bit address space",
    },
  ])(
    "rejects unrepresentable source ranges: $message",
    ({ field, value, message }) => {
      const file = buildDolFixture();
      new DataView(file.buffer).setUint32(field, value, false);
      const parsed = parseDolHeader(file);
      if (parsed.ok) throw new Error("Expected a structural rejection");
      expect(parsed.error).toContain(message);
    },
  );

  it("rejects BSS uint32 wrap without allocating BSS bytes", () => {
    expect(
      parseDolHeader(
        buildDolFixture({ bss: { address: 0xffffffff, size: 2 } }),
      ),
    ).toEqual({
      ok: false,
      error: "bss: declared range wraps the 32-bit address space",
    });
  });
});
