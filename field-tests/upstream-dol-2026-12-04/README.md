# Independent DOL controls, 2026-12-04

This directory owns inert DOL carriers and independent structural/byte oracles.
It imports no REA+ production parser, admission, loader or attestation module.
No target code, emulator, linker or provider was run to produce these controls.
The final producer receipt contains **32 fixtures: ten positives and 22
rejection controls**, with 84,959 binary bytes in a retained owned temporary
directory. Only source, full hex, hashes and UTF-8 receipts are retained here.

## Source and format provenance

`controls.S` is an exact copy of the previously qualified source-owned PowerPC
assembly. The prior [PowerPC oracle](../upstream-powerpc-2026-12-03/fixture-oracles.json)
commits LLVM23.1.6's relocation-free BE32 instruction bytes, assembler/object
identity, readelf/objdump output and function ranges. This producer copies those
108 verified bytes and separately copies the first eight bytes for tail
return42 controls. It does not reassemble, resolve relocations or pretend to
source-link a DOL executable. All local PC-relative branches remain inside the
unchanged main stream, so their displacements are unchanged after mapping.

The [Dolphin header](https://raw.githubusercontent.com/dolphin-emu/dolphin/master/Source/Core/Core/Boot/DolReader.h)
describes seven text slots and eleven data slots, with offset, address and size
arrays followed by BSS address/size and entry. Those core fields occupy the first
0xe4 bytes. The [Dolphin reader](https://raw.githubusercontent.com/dolphin-emu/dolphin/master/Source/Core/Core/Boot/DolReader.cpp)
reads big-endian words; its boot path rounds section reads to 32 bytes and has
specific truncation handling. These facts do not make that emulator's boot
behavior the static mapping contract used here.

The initial static profile retains the complete conventional 256-byte header
and maps the **declared** section bytes only. Four-byte text alignment, disjoint
file/load ranges, the cached MEM1 window `0x80000000..0x81800000`, and refusal of
text/BSS overlap are bounded load-policy constraints, not claims that every DOL
accepted by a bootloader must satisfy those rules. The header has no magic;
the caller must explicitly select `gamecube-dol`.

`build_fixtures.py` serializes fields using fixed byte offsets. A separate
reader unpacks successive 32-bit word arrays and checks the serializer's
declared slots, BSS and entry. Positive BSS expectations use individual byte
coverage and contiguous-hole grouping rather than the production domain's
interval-subtraction algorithm. Thus leading, internal, trailing, fully
covered and clipped overlaps are checked independently.

## Positive layouts

| Fixture                 | Independent challenge                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------- |
| `dol-sparse-bss`        | Text slots 0/6, data slots 0/10; BSS overlaps data and has three gaps                       |
| `dol-no-bss`            | Zero BSS size with the unused address `0xdeadbeef` retained                                 |
| `dol-covered-bss`       | BSS lies wholly inside initialized data, so no uninitialized gap exists                     |
| `dol-clipped-bss`       | Data overlaps both BSS boundaries; only the internal hole remains                           |
| `dol-all-slots`         | All seven text and eleven data slots; twelve BSS gaps, the format-derived maximum           |
| `dol-tail-entry`        | Header entry selects text slot 6 at `0x800040a0`                                            |
| `dol-header-looking`    | An unused slot starts with MZ-looking bytes; explicit DOL selection must own interpretation |
| `dol-odd-data`          | Unaligned data offsets/addresses/lengths remain valid for this profile                      |
| `dol-nonmonotonic-file` | Used-slot order differs from file-offset order, challenging slice-hash attribution          |
| `dol-mem1-boundary`     | Text ends exactly at exclusive MEM1 end; uninitialized BSS starts exactly at MEM1 start     |

The main code begins at `0x80003100`; its default entry is the source caller
`call_add3` at `0x80003134`, making the local add3 leaf reachable without seeds.
The ordinary sparse tail lives at `0x800040a0`; the boundary tail starts at
`0x817ffff8` and its final instruction ends at `0x817fffff`.

Every carrier preserves deliberate garbage values in zero-size unused slots
and nonzero bytes in the header's reserved tail. File padding and an explicit
trailer marker are unmapped. Whole-file identity includes those bytes even
though no DOL section maps them. Text permissions are r-x; data and declared
uninitialized BSS gaps are rw-. BSS declarations do not establish captured zero
bytes, actual startup clearing, or runtime memory contents.

## Rejection and caller controls

The 22 negatives cover incomplete core/header bytes, header/file-range overlap,
file truncation and uint32 range overflow, outside-MEM1 ranges, initial text
alignment policy, text/data load overlaps, file overlap, absent text, unaligned
or nontext entry points, BSS/text overlap and BSS window/overflow failures.
These are synthetic byte/header controls, not corrupted real game images.
The receipt records each exact mutation and reason without inventing alternate
CPU, ABI or boot conformance.

Caller controls preserve separate facts: omitted entry selection; equal
uppercase or leading-zero entry spelling; conflicting entry; architecture
supplied with explicit DOL; and omission of the format despite a `.dol` suffix.
The physical header owns the canonical entry, while an accepted caller spelling
and its presence remain part of provenance. The source-owned aliases include
`0x800040A0` and `0x0000000080003134`.

## Function naming and seeds

DOL carries no symbol table. The `functions` names are **oracle labels from
authored assembly**, not original DOL symbols or guaranteed Ghidra names.
Unseeded analysis can qualify the entry caller, reachable leaf and exact bytes
or standalone instruction decodes. It must not infer that every unreachable
leaf has been discovered as a function.

`seeds.tsv` contains eight two-column `address<TAB>function` rows: seven main
source functions and the tail. `seeds-all-slots.tsv` covers the main seven and
six tails; `seeds-mem1-boundary.tsv` covers the endpoint layout. Sizes remain in
the oracle JSON because the seed format has no size column. The seed files
apply no names or original C types. Seeded qualification, if run, is a separate
caller-selected analysis commitment and must retain that fact in Evidence.

The prior PowerPC caller-return inference boundary still applies. Source
instructions preserve the leaf's R3 value through the caller epilogue, but
assembly does not declare original C prototypes. No complete interprocedural
return typing, ABI identification or actual runtime result is claimed.

## Receipt and reproduction

`fixture-oracles.json` retains complete file/header hex, all 18 raw slot facts,
used-slot source hashes/bytes/permissions, exact BSS gaps and overlapped data
indexes, function/source ranges, direct control-flow facts, unmapped file
ranges, caller selections, and the prior producer/tool identities. Positive
file ranges are independently read back. Invalid negative ranges are marked
incomplete rather than assigned fabricated section digests.

```sh
python3 field-tests/upstream-dol-2026-12-04/build_fixtures.py --keep-binaries
```

Reproduction creates a fresh owned temporary directory and overwrites the
producer receipt. Preserve its pinned digest before a separate run. Omitting
`--keep-binaries` removes that run's temporary binary directory. The full hex
can restore missing files without running a compiler or target.

This producer does not establish a successful REA+ import. Public Ghidra/CLI/MCP
observations and their independent semantic verification are separate work.
