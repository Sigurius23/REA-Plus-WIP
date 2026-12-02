import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  devicetreeSchema,
  inspectDevicetreeInputSchema,
} from "./devicetree.js";
import { devicetreeLimitOf, parseDevicetree } from "./devicetreeParser.js";
import {
  cells,
  devicetreeFixture,
  dtString,
  type FixtureNode,
} from "./fdt.fixture.js";
import { devicetreeReservationsFixture } from "./devicetree.fixture.js";
const parse = (bytes: Buffer, limits = {}, signal?: AbortSignal) =>
  parseDevicetree(
    bytes,
    {
      path: "/board.dtb",
      sha256: createHash("sha256").update(bytes).digest("hex"),
      bytes: bytes.length,
    },
    inspectDevicetreeInputSchema.parse({ path: "/board.dtb", ...limits }),
    signal,
  );
const report = (bytes = devicetreeFixture(), limits = {}) => {
  const result = parse(bytes, limits);
  if (!result.ok) throw new Error(result.error.message);
  return devicetreeSchema.parse(result.value);
};
const field = (
  result: ReturnType<typeof report>,
  path: string,
  name: string,
) => {
  const value = result.nodes
    .find((node) => node.path === path)
    ?.properties.find((p) => p.name === name);
  if (!value) throw new Error(`Missing ${path} ${name}`);
  return value;
};
describe("complete flattened devicetree semantics", () => {
  it.each([16, 17])(
    "examines v%i structure with exact source facts and conservative derivations",
    (version) => {
      const bytes = devicetreeFixture(undefined, version),
        result = report(bytes);
      expect(result.summary).toEqual({
        confidence: "derived",
        compatible: ["test,board"],
        model: "Test board",
        bootargs: "console=ttyS0",
        stdout_path: "serial0",
        aliases: [{ name: "serial0", path: "/serial@1000" }],
      });
      expect(result.header.size_dt_struct).toBe(
        version === 17 ? bytes.readUInt32BE(36) : null,
      );
      expect(result.coverage).toEqual({
        status: "complete",
        examined_nodes: 5,
        examined_properties: 11,
        examined_reservations: 1,
      });
      expect(result.references).toMatchObject([
        { phandle: 99, status: "unresolved", target: null, candidates: [] },
        {
          phandle: 1,
          status: "resolved",
          target: "/serial@1000",
          candidates: ["/serial@1000"],
        },
      ]);
      const reg = field(result, "/serial@1000", "reg");
      expect(
        bytes.subarray(reg.offset, reg.offset + reg.bytes).toString("hex"),
      ).toBe(reg.hex);
      expect(reg.derived.reg).toEqual([{ address: "0x1000", size: "0x100" }]);
      expect(result.carrier_trailing).toBeNull();
    },
  );
  it("preserves every raw property byte, UTF-8 BOM, alias spelling and opaque values", () => {
    const opaque = Buffer.alloc(513, 255),
      bom = Buffer.from("\ufeffdisplay\0"),
      result = report(
        devicetreeFixture({
          name: "",
          properties: {
            opaque,
            bom,
            model: cells(1),
            binary: Buffer.from([255, 0]),
          },
          children: [
            {
              name: "aliases",
              properties: {
                display0: dtString("/bus@0/display@1:raw"),
                unusual: cells(7),
              },
            },
          ],
        }),
      );
    expect(field(result, "/", "opaque")).toMatchObject({
      bytes: 513,
      hex: opaque.toString("hex"),
      truncated: false,
      derived: { strings: null, cells: null, reg: null },
    });
    expect(field(result, "/", "bom").derived.strings).toEqual([
      "\ufeffdisplay",
    ]);
    expect(field(result, "/", "binary").derived.strings).toBeNull();
    expect(result.summary.model).toBeNull();
    expect(result.summary.aliases).toEqual([
      { name: "display0", path: "/bus@0/display@1:raw" },
      { name: "unusual", path: null },
    ]);
  });
});
describe("devicetree cell derivations", () => {
  it("uses immediate-parent defaults instead of inheriting ancestor cell declarations", () => {
    const result = report(
      devicetreeFixture({
        name: "",
        properties: { "#address-cells": cells(1), "#size-cells": cells(0) },
        children: [
          {
            name: "bus",
            children: [
              {
                name: "device",
                properties: { reg: cells(0x12345678, 0xabcdef01, 0x200) },
              },
            ],
          },
        ],
      }),
    );
    expect(field(result, "/bus/device", "reg").derived.reg).toEqual([
      { address: "0x12345678abcdef01", size: "0x200" },
    ]);
  });
  it.each([
    [0, 1, cells(12), { address: null, size: "0xc" }],
    [
      2,
      0,
      cells(0xfedcba98, 0x76543210),
      { address: "0xfedcba9876543210", size: null },
    ],
    [
      5,
      0,
      cells(1, 2, 3, 4, 5),
      { address: "0x100000002000000030000000400000005", size: null },
    ],
  ] as const)(
    "keeps %i address/%i size cells exact",
    (addresses, sizes, reg, tuple) => {
      const result = report(
        devicetreeFixture({
          name: "",
          properties: {
            "#address-cells": cells(addresses),
            "#size-cells": cells(sizes),
          },
          children: [{ name: "device", properties: { reg } }],
        }),
      );
      expect(field(result, "/device", "reg").derived.reg).toEqual([tuple]);
    },
  );
  it.each([cells(0xffffffff), Buffer.from([1]), cells(1, 2)])(
    "keeps reg unknown for huge or malformed immediate-parent cell counts: %j",
    (count) => {
      const bytes = devicetreeFixture({
          name: "",
          properties: { "#address-cells": count },
          children: [{ name: "device", properties: { reg: cells(5, 6, 7) } }],
        }),
        result = report(bytes);
      expect(field(result, "/device", "reg")).toMatchObject({
        hex: cells(5, 6, 7).toString("hex"),
        derived: { reg: null },
      });
      expect(result.limitations.some((s) => s.includes("reg at /device"))).toBe(
        true,
      );
    },
  );
  it("handles zero-width tuples and malformed reg without inventing partial tuples", () => {
    const result = report(
      devicetreeFixture({
        name: "",
        properties: { "#address-cells": cells(0), "#size-cells": cells(0) },
        children: [
          { name: "empty", properties: { reg: Buffer.alloc(0) } },
          { name: "nonempty", properties: { reg: cells(1) } },
        ],
      }),
    );
    expect(field(result, "/empty", "reg").derived.reg).toBeNull();
    expect(field(result, "/nonempty", "reg").derived.reg).toBeNull();
  });
});
describe("devicetree reservations and identities", () => {
  it("preserves uint64 reservation extents and retains nonzero address with zero size", () => {
    const bytes = devicetreeReservationsFixture([
        [0xfedcba9876543210n, 0xffffffffffffffffn],
        [0x100n, 0n],
      ]),
      result = report(bytes);
    expect(result.reservations).toEqual([
      { offset: 40, address: "0xfedcba9876543210", size: "0xffffffffffffffff" },
      { offset: 56, address: "0x100", size: "0x0" },
    ]);
    expect(result.coverage.examined_reservations).toBe(2);
    expect(
      report(Buffer.concat([bytes, Buffer.from([1, 2, 3])])).carrier_trailing,
    ).toEqual({ offset: bytes.length, bytes: 3 });
  });
  it("keeps duplicate and conflicting identities ambiguous, without legacy first-wins fallback", () => {
    const result = report(
      devicetreeFixture({
        name: "",
        children: [
          { name: "a", properties: { phandle: cells(1) } },
          { name: "b", properties: { phandle: cells(1) } },
          {
            name: "split",
            properties: { phandle: cells(2), "linux,phandle": cells(3) },
          },
          { name: "legacy", properties: { "linux,phandle": cells(4) } },
          {
            name: "malformed",
            properties: { phandle: cells(5, 6), "linux,phandle": cells(5) },
          },
          {
            name: "consumer",
            properties: {
              "interrupt-parent": cells(1),
              "remote-endpoint": cells(2),
              "msi-parent": cells(3),
            },
          },
          {
            name: "consumer2",
            properties: {
              "interrupt-parent": cells(4),
              "remote-endpoint": cells(5),
            },
          },
        ],
      }),
    );
    expect(
      result.references.map((r) => [
        r.phandle,
        r.status,
        r.target,
        r.candidates,
      ]),
    ).toEqual([
      [1, "ambiguous", null, ["/a", "/b"]],
      [2, "ambiguous", null, ["/split"]],
      [3, "unresolved", null, []],
      [4, "resolved", "/legacy", ["/legacy"]],
      [5, "unresolved", null, []],
    ]);
  });
  it("reports only selected single-cell reference candidates and the explicit libfdt profile", () => {
    const result = report(
      devicetreeFixture({
        name: "",
        children: [
          {
            name: "consumer",
            properties: {
              "interrupt-parent": cells(0),
              "remote-endpoint": cells(0xffffffff),
              "msi-parent": cells(1, 2),
              clocks: cells(3),
              opaque: cells(1),
            },
          },
        ],
      }),
    );
    expect(result.references.map((r) => [r.phandle, r.status])).toEqual([
      [0, "invalid"],
      [0xffffffff, "invalid"],
    ]);
    expect(field(result, "/consumer", "clocks").derived.cells).toBeNull();
    expect(result.limitations.join(" ")).toContain("libfdt-compatible");
  });
});
describe("FDT structural refusals and caller policies", () => {
  it.each([
    ["truncated header", (b: Buffer) => b.subarray(0, 32)],
    [
      "overlap",
      (b: Buffer) => {
        b.writeUInt32BE(72, 12);
        return b;
      },
    ],
    [
      "unterminated name",
      (b: Buffer) => {
        b.fill(65, 76, b.readUInt32BE(12));
        return b;
      },
    ],
    [
      "bad property string",
      (b: Buffer) => {
        b.writeUInt32BE(0xffffffff, 88);
        return b;
      },
    ],
    [
      "misaligned block",
      (b: Buffer) => {
        b.writeUInt32BE(73, 8);
        return b;
      },
    ],
    [
      "missing END",
      (b: Buffer) => {
        b.writeUInt32BE(4, b.readUInt32BE(12) - 4);
        return b;
      },
    ],
  ] as const)(
    "returns neutral typed format failure for %s",
    (_label, mutate) => {
      const result = parse(mutate(devicetreeFixture()));
      expect(result).toMatchObject({ ok: false, error: { kind: "format" } });
      if (!result.ok) expect(result.error.message).not.toContain("FIT");
    },
  );
  it("rejects duplicate paths/properties without collapsing their identities", () => {
    for (const root of [
      { name: "", children: [{ name: "same" }, { name: "same" }] },
      {
        name: "",
        properties: { x: cells(1) },
        repeatedProperties: [["x", cells(2)]],
      },
    ] satisfies FixtureNode[])
      expect(parse(devicetreeFixture(root))).toMatchObject({
        ok: false,
        error: { kind: "format" },
      });
  });
  it("keeps format versions distinct from unsupported magic", () => {
    const b = devicetreeFixture();
    b.writeUInt32BE(18, 20);
    expect(parse(b)).toMatchObject({
      ok: false,
      error: {
        kind: "unsupported",
        message: expect.stringContaining("version 18"),
      },
    });
    expect(parse(Buffer.alloc(4))).toMatchObject({
      ok: false,
      error: { kind: "unsupported" },
    });
  });
});
describe("devicetree resource admission", () => {
  it.each([
    "max_file_bytes",
    "max_nodes",
    "max_properties",
    "max_depth",
    "max_reservations",
    "max_decoded_bytes",
  ] as const)("attributes refusal to the actual %s policy", (name) => {
    const bytes =
      name === "max_reservations"
        ? devicetreeReservationsFixture([
            [1n, 1n],
            [2n, 2n],
          ])
        : devicetreeFixture();
    const result = parse(bytes, { [name]: 1 });
    expect(result).toMatchObject({ ok: false, error: { kind: "limit" } });
    if (!result.ok) {
      expect(devicetreeLimitOf(result.error)).toEqual({
        limit: name,
        maximum: 1,
      });
      expect(result.error.message).toContain("unchanged limits");
    }
  });
  it("allows explicit policies above the old fixed node/depth ceilings", () => {
    const many = devicetreeFixture({
      name: "",
      children: Array.from({ length: 8200 }, (_, i) => ({ name: `n${i}` })),
    });
    expect(parse(many)).toMatchObject({
      ok: false,
      error: { kind: "limit", limit: { name: "max_nodes" } },
    });
    expect(report(many, { max_nodes: 8201 }).coverage.examined_nodes).toBe(
      8201,
    );
    let node: FixtureNode = { name: "leaf" };
    for (let i = 0; i < 96; i++) node = { name: `n${i}`, children: [node] };
    const deep = devicetreeFixture({ name: "", children: [node] });
    expect(parse(deep)).toMatchObject({
      ok: false,
      error: { kind: "limit", limit: { name: "max_depth" } },
    });
    expect(report(deep, { max_depth: 98 }).coverage.examined_nodes).toBe(98);
  });
  it("accepts positive safe caller policies without an arbitrary format maximum", () => {
    for (const key of [
      "max_file_bytes",
      "max_nodes",
      "max_properties",
      "max_depth",
      "max_reservations",
      "max_decoded_bytes",
    ]) {
      expect(
        inspectDevicetreeInputSchema.safeParse({
          path: "/board.dtb",
          [key]: Number.MAX_SAFE_INTEGER,
        }).success,
      ).toBe(true);
      expect(
        inspectDevicetreeInputSchema.safeParse({
          path: "/board.dtb",
          [key]: Number.MAX_SAFE_INTEGER + 1,
        }).success,
      ).toBe(false);
    }
  });
  it("preserves cancellation rather than misreporting malformed input", () => {
    const controller = new AbortController(),
      reason = new Error("cancel devicetree");
    controller.abort(reason);
    expect(() => parse(devicetreeFixture(), {}, controller.signal)).toThrow(
      reason,
    );
  });
});
