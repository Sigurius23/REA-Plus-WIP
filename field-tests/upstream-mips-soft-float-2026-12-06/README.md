# Independent MIPS32r2 o32 soft-float source controls

This producer and separate byte reader import no REA+ parser, provider, policy,
decoder or bridge. LLVM 23.1.6 compiles owned C and assembly for both byte orders.
The scripts do not invoke Ghidra/JVM, run targets, install tools, download files,
use application services or control a UI. Public REA+ verification belongs in
separate receipts produced by the coordinating agent.

`fixture-oracles-draft.json` records independent source facts and separately
labeled provisional admission expectations. Only an explicit root-agent review
of its exact SHA-256 permits `freeze_oracles.py` to create the frozen receipt.
The frozen receipt must never be edited to agree with provider output.

## Carrier provenance

Four variants compile `controls.c`: MIPS32r2 o32 hard-float (`-mfp32`) and
soft-float (`-msoft-float`), each little and big endian. Full original object
hex, compiler assembly, commands, tool versions, source UTF-8 and digests are
retained. Reassembly omits only `.ent`/`.end` directives to remove non-loadable
`.pdr` relocations. The original and reassembled whole C `.text` sections must
be byte-identical. The appended source-owned `.text.call` uses a local BAL
target resolved by the assembler, with a retained delay-slot NOP.

The fixed ELF32 ET_EXEC carriers map `.text` at `0x11000`, `.text.call` at
`0x12000` and compiler ABI/RegInfo metadata at `0x13000`. They wrap complete
relocation-free sections and source symbols. They are **authored containers,
not source-linked executables**. No instruction or relocation is patched.
Authored metadata variants change only declared metadata/header fields.
Binaries remain in the owned OS temporary directory recorded by the receipt;
Git contains source and textual evidence only.

## Typed and untyped controls

The same compiler code has an untyped baseline and a companion with explicitly
authored, source-owned DWARF4 metadata for function names, return types, parameter
names/types, `low_pc` and `high_pc`. It is **authored metadata, not recovered
source or original compiler debug information**. It contains no `DW_AT_location`,
frame base, call-site values, parameter registers, stack offsets or calling
convention overrides. The consuming provider must assign storage according to
its selected compiler specification. These controls can therefore reveal
different storage for the same float/double signatures under soft and hard
conventions without imposing the expected storage through debug locations.

The source covers float/double identity, choose/store operations, raw unsigned
64-bit addition, fifth/sixth arguments, a double following one integer, a double
following three integers, and an integer local BAL call. Signed addition is
examined only within the source's defined no-overflow range. No floating
arithmetic is used, avoiding external soft-float helper relocations.

Supplemental original `-g -gdwarf-4` compiler objects retain their actual debug
relocations and debug output. They are not relocated, linked or provider inputs.
The absence of a local ELF linker is explicit. The installed `llvm-readelf`
rejects GNU's `--debug-dump=info`, and `llvm-objdump --dwarf` supports only frames;
the failed probes are retained. The already-installed `llvm-dwarfdump` performs
semantic DWARF dumps and verification. The independent Python reader also walks
the abbreviation and DIE bytes, resolves type references, checks every
signature/address range, and rejects storage/calling-convention attributes.

Untyped inferred signatures, a recovered `void` return or plausible pseudocode
do not establish the source ABI. Debugger/compiler facts, authored type facts,
REA+ preanalysis choices, and postanalysis inference must be reported separately.

## Independent compiler observations

These observations describe the retained compiler assembly. Provider behavior
has not been observed by this producer.

| Source control | Soft compiler observation | Hard compiler observation |
| --- | --- | --- |
| `identity_float(float)` | `a0` copied to `v0` | `f12` copied to `f0` |
| `identity_double(double)` | `a0/a1` copied to `v0/v1` | `f12` double copied to `f0` |
| `double_after_one_int(int,double)` | `a2/a3` copied to `v0/v1`; `a1` skipped | `a2/a3` transferred into `f0`; half ordering differs by endian |
| `double_after_three_ints(int,int,int,double)` | `sp+16/sp+20` loaded into `v0/v1` | double loaded from `sp+16` into `f0` |
| `stack_pair(a,b,c,d,e,f)` | `e/f` loaded from `sp+16/sp+20` | same integer stack slots |

## Metadata matrix

The modest matrix contains 41 carriers: 15 provisional admissions and 26 refusals.
Both endian soft/hard baselines and their typed companions are positive controls.
The intended soft lane uses a modern version-0 ABI record with ISA32r2,
GPR32, no CPR1/CPR2 registers, FP ABI3, zero ISA extensions/ASEs/flags2 and only
optional flags1 ODDSPREG bit0. The source compiler emits `flags1=1`; an authored
zero control is also positive. Both `e_flags=0x70001001` and `0x70001000` are
positive. GNU FP3 matches, FP0 is neutral, and absent GNU metadata is neutral.
Incompatible GNU FP1/FP5 refuse, while recordless GNU3 remains refused initially.

Additional negative controls cover unknown header flags, PIC, FP64 header flag,
modern version/ISA/GPR/CPR/FPU/extension/ASE/flag mismatches, missing modern
metadata, unknown GNU content, partial section/program tables, compressed ABI
section aliases, and physically distinct conflicting modern section/program
sources. The new soft lane requires complete header-table coverage. Historical
hard-float carved-file policy is outside this producer's scope.

## Reproduction

Run from the study directory with existing Python and LLVM tools:

```bash
python3 build_fixtures.py --keep-binaries
python3 verify_producer.py
```

After the root agent reviews that exact draft digest:

```bash
python3 freeze_oracles.py --reviewed-draft-sha256 REVIEWED_DIGEST
python3 verify_producer.py fixture-oracles.json
```

The independent readback must pass for all 41 files, 574 function slices, direct
BAL target/delay slots, eleven GNU sources and four typed controls. Every typed
control contains fourteen subprograms and source-owned parameters. Exact text
equality and zero relocation in all four carrier-input objects are required.
Use the qualified Node version from `rea-local/.nvmrc` for later repository/REA+
commands; this producer itself runs only Python and LLVM.

## Coordinating qualification

The producer boundary above remains unchanged. The separate public/native,
CLI, historical, package and cleanup qualification completed; see
[the report](../upstream-mips-soft-float-2026-12-06.md), `regression-verification.json`,
`shipping-runtime-verification.json`, `package-gate.json` and the final snapshot
manifest. Copied historical plans reused earlier owned RISC-V/PowerPC/DOL input
paths; exact selected-source SHA readback and whole Evidence equality are
recorded separately from the fresh unused copies. The reproducer now remaps
those already-rematerialized paths too.
