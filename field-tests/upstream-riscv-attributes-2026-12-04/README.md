# Independent RISC-V declaration and soft-float controls

This producer creates inert source-owned objects and fixed ELF carriers without
importing any REA+ parser, admission, decoder or provider module. No target code,
Ghidra, emulator, linker or device is executed. LLVM23.1.6's compiler, readelf and
objdump run only as development tools on source and generated artifacts.
The source/metadata receipt is frozen after independent readback and parser-policy
cross-checking. Its compiler-module identities are expectations; real provider
qualification is recorded separately.

## Compiler and calling-convention evidence

`controls.c` has unsigned 64-bit add/store/return, ninth/tenth stack arguments,
a conditional double selector, double store/return and, when F/D is available,
double addition. It contains no calls to libc or operating-system/device code.
The 64-bit constant control is RV32-only: LLVM's RV64 output otherwise uses a
constant pool and relocations, which this wrapper deliberately refuses.

Five independently compiled variants separate ISA and ABI facts:

| Variant            | Declared architecture | Compiler ABI |
| ------------------ | --------------------- | ------------ |
| `rv32-soft`        | `rv32im`              | `ilp32`      |
| `rv32-soft-rvc`    | `rv32imc`             | `ilp32`      |
| `rv32-soft-fp-isa` | `rv32imafd`           | `ilp32`      |
| `rv32-double`      | `rv32imafd`           | `ilp32d`     |
| `rv64-double`      | `rv64imafd`           | `lp64d`      |

The soft-float ABI does not imply an absence of floating-point instructions.
The third control passes double bits through integer pairs while using actual
`fld`, `fsd` and `fadd.d` instructions internally. In the generated RV32 soft
selector, the doubles occupy `a0/a1` and `a2/a3`, with selector `a4`; the hard
control uses `fa0/fa1` and selector `a0`. The complete source, generated assembly,
compiler commands, object bytes/digests, symbol/relocation/attribute readelf
output and instruction disassembly remain in the receipt. These facts alone do
not establish Ghidra's analysis behavior or original application prototypes.

`caller.S` is appended unchanged to Clang's assembly and assembled as one object.
Its authored local call saves/restores `ra` in a 16-byte stack frame and calls
an authored add3 leaf. LLVM resolves its same-section local JAL; the producer
independently decodes the immediate and checks the callee and return label.
The wrapper refuses every nonempty relocation section rather than acting as an
unacknowledged linker. It copies text and attributes exactly, rebases text symbols
and creates one RX PT_LOAD. The result is **not a source-linked executable**.
All compiler objects and local names are source-oracle labels, not symbols
recovered from an unrelated application.

The prior independent wrapper/ELF reader is reused from
`../upstream-riscv-2026-12-03/build_fixtures.py`; its exact source digest is
committed by this receipt. It is not REA+ production code. `-fno-ident` prevents
an unrelated `.comment` mapping symbol from requiring section removal/remapping.
No code byte or relocation is patched after compilation.

## Attribute controls

The second group changes only declared attribute/table metadata around the
unchanged `rv32-soft` text. Original bytes, including old unclaimed metadata,
remain part of whole-file identity. Explicit new table offsets determine what
is declared; the old bytes are not silently scanned as additional declarations.

The independent byte serializer and separate readback retain:

- Outer format byte, complete vendor/subsection bytes and every tag/value offset.
- Integer values and tags as decimal strings, including values above JavaScript's
  safe integer range; raw encodings are preserved without shortest-form rewriting.
- NTBS byte strings as hex as well as a readable projection, including optional
  unknown strings that are not UTF-8. LLVM's corresponding invalid-UTF8 stdout
  is retained as exact hex alongside an escaped display.
- All known, unknown, repeated and conflicting declarations in original order.
- Both PT_RISCV_ATTRIBUTES and SHT_RISCV_ATTRIBUTES origins. A physical alias
  retains two origins; equal distinct source ranges remain distinct declarations.
- Partial table coverage and partial/unavailable declared source ranges.

Cases include absent tables, a misleading section name with the wrong type,
known tags, unknown optional/mandatory tags, wide ULEB values, unknown vendors
and scopes, future format version, duplicate equal/conflicting values and
sources, program-only and program/section aliases/conflicts, uppercase or
versionless arch strings, embedded base E, an unknown versioned extension,
unqualified x3 usage, stack alignment conflict, noncanonical ULEB, incomplete
tables, and malformed/truncated length, tag, integer and NTBS encodings.

Expected profile accepts/refusals are policy expectations, separate from the
independent structural/source facts. Unknown formats remain opaque rather than
being misread as A. Source/version/extension declarations do not establish
hardware support, implemented p-code, boot behavior or runtime compatibility.

Primary format reference:
[RISC-V ELF psABI attributes](https://riscv-non-isa.github.io/riscv-elf-psabi-doc/#_attributes).
The specification's known integer/string tags, mandatory-versus-optional
unknown-tag rule and file-subsection format inform the byte controls. No
specification implementation is copied.

## Reproduction and retained artifacts

```sh
python3 field-tests/upstream-riscv-attributes-2026-12-04/build_fixtures.py --keep-binaries
```

Each invocation creates a new owned temporary directory. Only UTF-8 sources,
full hex/hash receipts and primary producer output are stored in this study
directory; compiled binaries remain outside the repository. Omitting
`--keep-binaries` removes that invocation's temporary directory. A later run
rewrites the producer receipt, so pin its digest before final qualification.
Final public qualification and its explicit limitations are recorded in
[the qualification report](../upstream-riscv-attributes-2026-12-04.md); the
immutable source receipt remains separate from the observed provider policy.
