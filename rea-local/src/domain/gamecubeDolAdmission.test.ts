import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  admitGamecubeDol,
  gamecubeDolAdmissionSchema,
  type GamecubeDolAdmission,
} from "./gamecubeDolAdmission.js";
import {
  buildDolFixture,
  textFixture,
  type DolFixtureSection,
} from "./gamecubeDol.fixture.js";
import { parseDolHeader } from "./gamecubeDol.js";

const admitted = (
  file = buildDolFixture(),
  entryPoint?: string,
): GamecubeDolAdmission => {
  const result = admitGamecubeDol({
    bytes: file,
    ...(entryPoint === undefined ? {} : { entryPoint }),
  });
  if (!result.ok) throw new Error(result.error.reason);
  return result.value;
};

describe("DOL caller identity and persisted admission", () => {
  it("keeps omission separate from matching original caller spellings", () => {
    const implicit = admitted();
    const explicit = admitted(buildDolFixture(), "0x0000000080003100");
    expect(implicit).not.toHaveProperty("requestedEntryPoint");
    expect(explicit.requestedEntryPoint).toBe("0x0000000080003100");
    expect(implicit.entryPoint).toBe(explicit.entryPoint);
    expect(explicit.entryPointSource).toBe("dol-header");
    expect(explicit.fileBytes).toBe(288);
    expect(gamecubeDolAdmissionSchema.parse(implicit)).toEqual(implicit);
    expect(gamecubeDolAdmissionSchema.parse(explicit)).toEqual(explicit);
  });

  it.each([
    "80003100",
    "0X80003100",
    "0x80003104",
    " 0x80003100",
    0x80003100,
    null,
  ])("refuses an invalid or conflicting caller entry %j", (entryPoint) => {
    const result = admitGamecubeDol({ bytes: buildDolFixture(), entryPoint });
    if (result.ok) throw new Error("Expected a selection rejection");
    expect(result.error.constraint).toBe("load_selection_rejected");
  });

  it("rejects forged derived declarations instead of repairing them", () => {
    const value = admitted();
    const mutations = [
      { ...value, entryPoint: "0x80003104" },
      { ...value, entryPointSource: "caller" },
      { ...value, requestedEntryPoint: "0x80003104" },
      { ...value, header: { ...value.header, entryPoint: 0x80003104 } },
      {
        ...value,
        header: {
          ...value.header,
          sections: [{ ...value.header.sections[0], address: 0x80003104 }],
        },
      },
      {
        ...value,
        header: {
          ...value.header,
          bssGaps: [{ address: 0x80004000, size: 4 }],
        },
      },
      { ...value, header: { ...value.header, bssOverlaps: [0] } },
      { ...value, header: { ...value.header, extra: true } },
    ];
    for (const mutation of mutations)
      expect(gamecubeDolAdmissionSchema.safeParse(mutation).success).toBe(
        false,
      );
  });

  it("accepts semantically identical object key ordering", () => {
    const value = admitted();
    const reordered: Record<string, unknown> = Object.fromEntries(
      Object.entries(value).reverse(),
    );
    reordered.header = Object.fromEntries(
      Object.entries(value.header).reverse(),
    );
    expect(gamecubeDolAdmissionSchema.parse(reordered)).toEqual(value);
  });

  it("admits every physical slot and all twelve independently derived BSS gaps", () => {
    const sections: DolFixtureSection[] = [];
    for (let index = 0; index < 7; index++)
      sections.push({
        kind: "text",
        index,
        fileOffset: 0x100 + index * 4,
        address: 0x80003100 + index * 4,
        size: 4,
      });
    for (let index = 0; index < 11; index++)
      sections.push({
        kind: "data",
        index,
        fileOffset: 0x11c + index,
        address: 0x80004001 + index * 2,
        size: 1,
      });
    const value = admitted(
      buildDolFixture({ sections, bss: { address: 0x80004000, size: 23 } }),
    );
    expect(value.header.sections).toHaveLength(18);
    expect(value.header.bssGaps).toEqual(
      Array.from({ length: 12 }, (_, index) => ({
        address: 0x80004000 + index * 2,
        size: 1,
      })),
    );
    expect(gamecubeDolAdmissionSchema.parse(value)).toEqual(value);
  });
});

describe("DOL load policy stays separate from structural format facts", () => {
  const scenarios: {
    readonly name: string;
    readonly sections?: readonly DolFixtureSection[];
    readonly entryPoint?: number;
    readonly bss?: { readonly address: number; readonly size: number };
    readonly message: string;
  }[] = [
    {
      name: "MEM2",
      sections: [{ ...textFixture, address: 0x90003100 }],
      entryPoint: 0x90003100,
      message: "cached MEM1",
    },
    {
      name: "text offset alignment",
      sections: [{ ...textFixture, fileOffset: 0x101 }],
      message: "4-byte aligned",
    },
    {
      name: "text address alignment",
      sections: [{ ...textFixture, address: 0x80003102 }],
      entryPoint: 0x80003102,
      message: "4-byte aligned",
    },
    {
      name: "text size alignment",
      sections: [{ ...textFixture, size: 31 }],
      message: "4-byte aligned",
    },
    { name: "entry alignment", entryPoint: 0x80003101, message: "entry" },
    {
      name: "entry outside text",
      entryPoint: 0x80004000,
      message: "inside a used text",
    },
    {
      name: "no text",
      sections: [{ ...textFixture, kind: "data" }],
      message: "used text",
    },
    {
      name: "load overlap",
      sections: [
        textFixture,
        { ...textFixture, index: 1, fileOffset: 0x120, address: 0x80003110 },
      ],
      message: "load address range",
    },
    {
      name: "file overlap",
      sections: [
        textFixture,
        { ...textFixture, index: 1, fileOffset: 0x110, address: 0x80003200 },
      ],
      message: "file range",
    },
    {
      name: "BSS text overlap",
      bss: { address: 0x80003104, size: 4 },
      message: "BSS overlapping",
    },
    {
      name: "BSS memory window",
      bss: { address: 0x817fffff, size: 2 },
      message: "BSS inside cached MEM1",
    },
  ];
  it.each(scenarios)(
    "refuses $name as a load policy",
    ({ message, ...options }) => {
      const file = buildDolFixture(options);
      const parsed = parseDolHeader(file);
      if (!parsed.ok) throw new Error(parsed.error);
      const result = admitGamecubeDol({ bytes: file });
      if (result.ok) throw new Error("Expected a load policy rejection");
      expect(result.error.constraint).toBe("load_selection_rejected");
      expect(result.error.reason).toContain(message);
    },
  );

  it("classifies the whole-file BinaryLoader limit without allocating the file", () => {
    const file = buildDolFixture();
    const structural = parseDolHeader(file.subarray(0, 256), 0x1_0000_0000);
    if (!structural.ok) throw new Error(structural.error);
    const result = admitGamecubeDol({
      bytes: file.subarray(0, 256),
      fileSize: 0x1_0000_0000,
    });
    if (result.ok) throw new Error("Expected a load extent rejection");
    expect(result.error.constraint).toBe("load_selection_rejected");
    expect(result.error.reason).toContain("0xffffffff");
  });

  it("classifies source truncation as a format refusal", () => {
    const result = admitGamecubeDol({ bytes: new Uint8Array(255) });
    if (result.ok) throw new Error("Expected a format rejection");
    expect(result.error.constraint).toBe("file_format_rejected");
  });
});

describe("DOL persisted boundary capacity and advertised shape", () => {
  it.each([
    ["sections", 19],
    ["bssGaps", 13],
    ["bssOverlaps", 12],
  ] as const)(
    "refuses excessive %s before walking its elements",
    (field, length) => {
      const value = admitted();
      const collection = new Proxy(new Array<unknown>(length), {
        get: (target, key, receiver) => {
          if (typeof key === "string" && /^\d+$/u.test(key))
            throw new Error("Oversized format collection was walked");
          return Reflect.get(target, key, receiver);
        },
      });
      const parsed = gamecubeDolAdmissionSchema.safeParse({
        ...value,
        header: { ...value.header, [field]: collection },
      });
      expect(parsed.success).toBe(false);
      if (parsed.success) throw new Error("Expected a capacity rejection");
      expect(parsed.error.issues[0]?.path).toEqual(["header", field]);
    },
  );

  it("refuses oversized raw hex before attempting to interpret it", () => {
    const value = admitted();
    const parsed = gamecubeDolAdmissionSchema.safeParse({
      ...value,
      header: { ...value.header, rawHeaderHex: "0".repeat(513) },
    });
    if (parsed.success) throw new Error("Expected a raw prefix rejection");
    expect(parsed.error.issues).toHaveLength(1);
    expect(parsed.error.issues[0]?.path).toEqual(["header", "rawHeaderHex"]);
  });

  it("keeps strict nested output JSON Schema bounds", () => {
    const nested = z.strictObject({ gamecube_dol: gamecubeDolAdmissionSchema });
    const projected = z.toJSONSchema(nested, {
      target: "draft-2020-12",
      io: "output",
    });
    expect(projected).toMatchObject({
      type: "object",
      additionalProperties: false,
      properties: {
        gamecube_dol: {
          type: "object",
          additionalProperties: false,
          properties: {
            header: {
              type: "object",
              additionalProperties: false,
              properties: {
                sections: { type: "array", maxItems: 18 },
                bssGaps: { type: "array", maxItems: 12 },
                bssOverlaps: { type: "array", maxItems: 11 },
              },
            },
          },
        },
      },
    });
  });

  it("guards the same owner when nested under a persisted subject", () => {
    const value = admitted();
    const collection = new Proxy(new Array<unknown>(19), {
      get: (target, key, receiver) => {
        if (typeof key === "string" && /^\d+$/u.test(key))
          throw new Error("Nested excessive collection was walked");
        return Reflect.get(target, key, receiver);
      },
    });
    const nested = z.strictObject({
      subject: z.strictObject({ gamecube_dol: gamecubeDolAdmissionSchema }),
    });
    const result = nested.safeParse({
      subject: {
        gamecube_dol: {
          ...value,
          header: { ...value.header, sections: collection },
        },
      },
    });
    if (result.success) throw new Error("Expected a nested capacity rejection");
    expect(result.error.issues[0]?.path).toEqual([
      "subject",
      "gamecube_dol",
      "header",
      "sections",
    ]);
  });
});
