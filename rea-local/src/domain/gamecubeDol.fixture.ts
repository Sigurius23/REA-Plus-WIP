export interface DolFixtureSection {
  readonly kind: "text" | "data";
  readonly index: number;
  readonly fileOffset: number;
  readonly address: number;
  readonly size: number;
}

/** Small byte-owned header fixture; no parser or admission code is reused. */
export const buildDolFixture = (
  options: {
    readonly sections?: readonly DolFixtureSection[];
    readonly bss?: { readonly address: number; readonly size: number };
    readonly entryPoint?: number;
    readonly bytes?: number;
  } = {},
): Uint8Array => {
  const sections = options.sections ?? [
    {
      kind: "text",
      index: 0,
      fileOffset: 0x100,
      address: 0x80003100,
      size: 32,
    },
  ];
  const file = new Uint8Array(
    options.bytes ??
      Math.max(
        0x100,
        ...sections.map((section) => section.fileOffset + section.size),
      ),
  );
  const view = new DataView(file.buffer);
  for (const section of sections) {
    const bases =
      section.kind === "text" ? [0x00, 0x48, 0x90] : [0x1c, 0x64, 0xac];
    for (const [index, value] of [
      section.fileOffset,
      section.address,
      section.size,
    ].entries())
      view.setUint32((bases[index] ?? 0) + section.index * 4, value, false);
  }
  view.setUint32(0xd8, options.bss?.address ?? 0, false);
  view.setUint32(0xdc, options.bss?.size ?? 0, false);
  view.setUint32(0xe0, options.entryPoint ?? 0x80003100, false);
  return file;
};

export const textFixture = {
  kind: "text",
  index: 0,
  fileOffset: 0x100,
  address: 0x80003100,
  size: 32,
} as const;
