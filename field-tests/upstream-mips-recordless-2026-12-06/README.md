# Independent recordless legacy MIPS controls

This producer and separate byte reader import no REA+ parser, provider, policy,
decoder or bridge. Existing LLVM 23.1.6 compiles an integer-only owned source for
MIPS-I, MIPS32r1 and MIPS32r2 in both byte orders. No target, JVM, provider, GUI,
application service, installation, download or linker is invoked.

The original compiler objects explicitly declare o32: `-mabi=32` and ELF ABI
field `0x1000`. The recordless carriers deliberately omit that ABI header field
and the modern ABI record. Their ABI field0 means **unspecified**. Original
compiler o32 provenance is a separate fact and does not prove a provider's
inferred-o32 interpretation or floating-point convention. Admission expectations
are explicitly provisional and separate from the independent source facts.

## Code and carriers

The owned C contains `return42`, `add3`, `abs_value`, `memory_add7` and
`stack_pair`. Arithmetic/negation observations apply only within the source's
defined domain: no signed overflow and no negation of `INT_MIN`. Source symbols
are compiler/source names, not recovered application identities.

All six variants retain full source UTF-8/digests, commands, tool versions,
original object hex, compiler assembly and reassembled object hex. Reassembly
omits only `.ent`/`.end` directives to remove non-loadable `.pdr` relocations.
Whole original and reassembled C `.text` sections must be byte-identical; the
carrier-input object must have no relocations. No instruction or relocation is
patched. The compiler emits MIPS-I load-delay NOPs for integer memory accesses.

The source-owned `.text.call` implements `call_add3` and `add3_asm` with a local
assembler-resolved BAL, a branch-delay NOP and an explicit MIPS-I load-delay NOP
between restoring `ra` and consuming it. The caller is32 bytes, BAL is at
`0x12008`, its delay slot at `0x1200c`, and the helper at `0x12020`. Independent
word readback validates the target, link address, branch delay and load delay.

Fixed ELF32 containers map `.text` at `0x11000`, `.text.call` at `0x12000`, and
source `.reginfo` at `0x13000`. They wrap complete relocation-free sections and
source symbols. They are **authored inert carriers, not source-linked
executables**. Source `.MIPS.abiflags` is deliberately omitted from the recordless
controls, while the modern-record negative retains its exact compiler bytes.
Binaries remain in the owned OS temporary directory recorded by the receipt;
Git contains source and textual evidence only.

## Representative metadata matrix

The matrix has40 carriers with12 provisional admissions and28 refusals:

- Six LE/BE ISA baselines have no GNU attributes or modern record, ABI field0,
  ET_EXEC, and source ISA plus NOREORDER in `e_flags`.
- Representative GNU FP0/1/5 controls and cleared NOREORDER declarations are
  provisional positive controls. GNU FP0 declares no floating-point use and is
  neutral here; it does not establish hard-float or any other ABI. GNU FPXX/5
  requires at least MIPS II: the MIPS-I
  cross-combination refuses, while MIPS32r1/r2 controls are positive.
- GNU FP3 (soft), FP2 (single), FP6 (FP64), and unknown content refuse. This is
  separate from the qualified modern-record soft-float lane; recordless GNU3
  remains outside this initial scope.
- Negative header controls cover ABI_ON32, 32BITMODE, PIC/CPIC, EABI32/64, FP64,
  NAN2008, MIPS16, microMIPS, MDMX, machine4010, an unknown low bit, and other
  MIPS-II/MIPS64 ISA declarations. These are authored header mismatches with
  unchanged MIPS32r2 code, not independently compiled other-ISA samples.
- ET_REL/ET_DYN, partial section/program declaration tables, and an existing
  modern ABI record paired with header ABI0 also refuse. Complete coverage must
  establish the absence of incompatible declarations before fallback.
- ELF identification bytes7/8 are retained as `identification.osAbi` and
  `identification.abiVersion`. Baselines explicitly capture both0. Separate
  OSABI3 and ABIVERSION1/3 controls refuse; missing or nonzero identification
  cannot establish the qualified System V version0 interpretation.

The sources are integer-only. A GNU hard-float declaration does not establish
floating behavior. Source facts, compiler observations, preanalysis provider
decisions and postanalysis inference must be reported separately. Target
execution, runtime arithmetic, devices and unrelated application recovery remain
unverified.

## Reproduction and freezing

Run with existing Python and LLVM tools from this study directory:

```bash
python3 build_fixtures.py --keep-binaries
python3 verify_producer.py
```

The independent reader imports neither the producer nor REA+. It reparses ELF
headers, GNU framing, source ranges, source symbols and exact code slices. The
receipt also retains `llvm-readelf -h -S -s -r -A` and `llvm-objdump -d` output.
Failed producer attempts preserve diagnostics in numbered JSON/log files.
No new producer failure occurred while compiling this integer-only corpus.

Only after the coordinating root agent reviews the exact draft SHA-256:

```bash
python3 freeze_oracles.py --reviewed-draft-sha256 REVIEWED_DIGEST
python3 verify_producer.py fixture-oracles.json
```

Freezing creates a new receipt and never replaces an existing frozen file.
Expected readback is40 files,280 function slices, nine GNU sources and six
source variants with exact C text preservation and zero input relocations. No
corpus change may follow freezing. Later repository/REA+ commands must use the
Node version from `rea-local/.nvmrc`; the producer itself uses Python and LLVM.
