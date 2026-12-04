# Explicit DOL analysis with Ghidra

Select `format: "gamecube-dol"` when opening a local DOL file. DOL has no magic
signature; REA+ does not infer this interpretation from a filename or instruction
bytes. The initial profile uses the stock `PowerPC:BE:32:default` language and
`default` compiler specification. These are analysis conventions and do not
identify the original ABI or establish Gekko/paired-single support.

```json
{
  "path": "/absolute/control.dol",
  "format": "gamecube-dol",
  "provider_id": "ghidra"
}
```

The CLI uses the same selection and evidence:

```sh
rea inspect-native-load-image /absolute/control.dol --target-format gamecube-dol --provider ghidra --json
rea instructions /absolute/control.dol 0x80003134 --target-format gamecube-dol --provider ghidra --json
```

The header owns section offsets, load addresses and the entry point. An optional
`entry_point` (CLI `--entry-point`) must equal the header numerically; its exact
accepted spelling and presence remain in target identity, analysis profiles,
Evidence and snapshots. No `architecture` or `load_address` selection applies.

The bounded static import admits up to seven text and eleven data sections in
cached MEM1, `0x80000000..0x81800000` (exclusive end). Text offsets, addresses and
sizes must be four-byte aligned. Used file ranges and load ranges must be
disjoint; the aligned entry must lie in text. The complete file must fit the
initial 32-bit BinaryLoader extent, at most `0xffffffff` bytes. These restrictions
define this qualified import profile rather than every possible DOL bootloader.

The private Ghidra import replaces the temporary whole-file mapping with the
exact declared used sections. BSS can overlap initialized data: only its
remaining gaps become uninitialized blocks. Text/BSS overlap is refused.
Unused slot fields, reserved header bytes, padding and trailing file bytes stay
in whole-file identity. They are not silently mapped as code or data.

`inspect_native_load_image` verifies whole-file/header/section digests, exact
section and BSS mappings, entry inclusion and measured permissions. Text r-x
and data/BSS rw- permissions are analysis conventions; the header does not
declare hardware protection. Uninitialized BSS does not establish zero bytes or
observed startup clearing. Mapping ends in observations are inclusive.

This profile accepts optional Ghidra seed files as separate caller commitments.
DOL has no symbol table; source-oracle labels are not recovered original names.
Existing projects, packed checkpoints, language overrides, NativeAOT extensions,
Windows imports and other providers remain unqualified for DOL. Wii MEM2,
uncached aliases, processor variants, boot, device I/O and runtime behavior need
separate support and evidence. Analysis never executes the target.
