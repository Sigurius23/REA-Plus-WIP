# MIPS ELF analysis through Ghidra

This lane extends native ELF analysis; it does not execute MIPS code or rehost
firmware. It advances the generic-MIPS portion of
[#718](https://github.com/morluto/rea/issues/718), not the whole firmware roadmap.
PSP/Allegrex has a [separate static-ELF profile](ghidra-psp.md) tracked in
[#1330](https://github.com/morluto/rea/issues/1330).

## Admission boundary

ELF `EM_MIPS` is retained as the provider-neutral `mips` family. The target also
retains class, byte order, `e_type`, raw `e_flags`, and inspected ABI declarations.
Recognition does not mean every provider or MIPS variant is supported. Existing
PE, managed and Mach-O architecture sets are unchanged.

The executable modern-record Ghidra lane admits ELF32 `ET_EXEC`, little or big endian, with
explicit o32 and `EF_MIPS_ARCH_32R2` flags and no machine-specific or ASE encoding flags.
These are header declarations, not proof that every instruction conforms to
that ISA. ELF64, n32/n64, unspecified ABI, MIPS16/microMIPS, machine-specific
variants, shared objects and PSP PRX are not covered by this executable lane.
Separate bounded older explicit-ABI and relocatable-object profiles are described below.
Their family may be identified, but provider selection returns the specific
unsupported constraint rather than guessing a compatible profile.

Explicit `EF_MIPS_FP64` and `EF_MIPS_NAN2008` declarations are refused. Their
absence is insufficient: Clang can emit identical `e_flags` for FP32, FP64 and
soft-float targets. Target resolution also reads the 24-byte ABI flags record
identified by `PT_MIPS_ABIFLAGS` and/or `SHT_MIPS_ABIFLAGS`, without relying on
section names or the record being inside the initial 4 KiB header probe.
Program and section declarations must agree; duplicate, conflicting, truncated
or out-of-file records are rejected. Stripped section tables and section-only
records are supported. Extended table numbering is explicitly unsupported.
For the existing hard-float lane, carved ELFs whose section table extends beyond the captured file are handled separately: REA+
examines every complete captured section header and records the unavailable
headers as a limitation. A valid program-header ABI record can still establish
the supported declaration. Available section declarations must agree with it;
their duplicate, conflicting or unreadable records remain errors. A missing
program-header record does not make ABI declarations in uncaptured sections
absent or supply a default ABI.
The field layout follows
[`Elf_MIPS_ABIFlags_v0`](https://github.com/bminor/glibc/blob/master/elf/elf.h).

The stock hard-float profile requires record version 0, MIPS32r2, 32-bit GPR/CPR1,
no CPR2, and a double-precision or FPXX ABI declaration with no ISA extension, ASE
or unknown general flags. The separately qualified soft-float profile is described below. Missing modern records remain unknown. The GNU-backed lane below requires its
own explicit source declarations before analysis is admitted. Unknown record values
are retained for diagnosis but do not gain provider support. These checks bind
the declared interpretation; the integer-only fixture does not establish full
floating-point behavioral conformance.

MIPS header and ABI record facts are committed in the analysis profile so
interpretation changes invalidate profile-bound snapshots. The support-lane
identity is versioned independently of file identity. Evidence, lifecycle
outputs and saved snapshots preserve the `mips` family. Hopper and IDA adapters
do not implicitly gain MIPS support. Windows Ghidra P0 remains PE x86/x86-64 only.

## Older explicit-ABI executables

A separate profile covers ELF32 LE/BE `ET_EXEC`, explicit o32 and modern ABI
version0, with exactly matching MIPS-I (level1/revision0) or MIPS32r1
(level32/revision1) declarations. Double precision requires 32-bit CPR1;
MIPS32r1 also admits FPXX. MIPS-I FPXX, older soft-float, other ISA/ABI modes,
PIC/CPIC and partial declaration coverage remain unqualified. Only NOREORDER
is allowed beyond the selected ISA/o32 bits. Captured OSABI/ABIVERSION must be0/0.

`mips-older-elf-declarations-v1` pins the endian-matched stock MIPS32/default
analysis convention and commits the original header, identification, modern
record and GNU source inspection. Its ABI basis is explicit source declarations,
separate from the older recordless inferred-o32 convention. Caller overrides,
extensions, existing projects, packed-Program checkpoints and Windows remain
outside this profile; public result snapshots remain available.

The generic decoder supports an ISA superset. Decoding and pseudocode do not
prove complete ISA, load-delay or hardware conformance, original compiler identity
or complete source prototypes. FPXX register width and runtime state remain
unknown. Independent controls preserve all compiler code/ABI bytes in authored
relocation-free carriers; they are not source-linked executables. No code runs.
See [qualification](../../field-tests/upstream-mips-older-abi-2026-12-07.md).

## Relocatable object analysis

A separate profile covers ELF32 LE/BE `ET_REL` with explicit o32/MIPS32r2, modern
ABI record version0, GPR32, no CPR2 and no ISA extension/ASE. Hard double/FPXX
requires CPR1 size1 and FP ABI1/5; soft requires no CPR1 and FP ABI3. Header
flags permit only NOREORDER in addition to o32/MIPS32r2. Identification must be
captured EI_OSABI/EI_ABIVERSION0/0, and every ABI/GNU declaration table fully
examined. Recordless, PIC/CPIC, shared, other ABI/ISA and partial sources retain
separate refusals. Compatible/neutral GNU declarations preserve their exact
sources; they cannot replace the modern record for this profile.

Use ordinary `open_binary` / CLI native operations with Ghidra. Hard/FPXX pins
stock MIPS32/default; soft uses the existing preanalysis private integer-register
module. Distinct selection `mips-relocatable-elf-declarations-v1` commits original
header/type/identification, ABI/GNU facts, the model and analysis coordinate policy.
Caller overrides, extensions, existing projects, packed-Program checkpoints and
Windows remain outside this new profile. Public result snapshots/cache replay
are independent of packed Programs.

Ghidra assigns section addresses and applies relocations in its private Program.
Returned addresses are **analysis coordinates**, and EXTERNAL/GOT/GP state can
be synthetic. Undefined external definitions and runtime bindings remain unknown.
Original disk bytes stay unchanged. `inspect_native_load_image` preserves original
and modified FileBytes hashes, mapped memory, relocation statuses and available
original/current relocation bytes; some entries have null byte observations.
ELF independent load-image status remains `unsupported`, rather than falsely
claiming a verified runtime loader.

A `PARTIAL` HI16 can be deferred or unresolved. Ghidra can leave that table status
after logging a dangling-pair error, so status alone does not establish a correct
link. Inspect source addends and loaded words. Qualified checks independently
recompute R_MIPS_32, R_MIPS_26 and HI16/LO16, including full jump destination,
alignment, signed-low carry, multiple-HI/one-LO and shared-HI/multiple-LO patterns.
Unsupported/failed forms remain provider observations. Complete original
prototypes, decompiler semantic equivalence, arbitrary relocations, hardware
behavior and runtime external services are not established by those controls.
See the [object qualification](../../field-tests/upstream-mips-relocatable-2026-12-06.md)
for exact source/compiler and real-provider coverage.

## Integer-register soft-float convention

A separate profile admits ELF32 LE/BE `ET_EXEC`, explicit o32/MIPS32r2, modern
ABI record version0, 32-bit GPRs, no CPR1/CPR2, and FP ABI3 (soft-float).
It requires completely examined declaration tables, no ISA extension/ASE,
`flags1` zero or ODDSPREG only, and `flags2` zero. Header flags must be
`0x70001000` or `0x70001001` (NOREORDER clear/set). GNU FP3, FP0 or examined
absence can agree with that modern record; conflicting, opaque or unknown GNU
sources refuse the profile. Recordless GNU soft-float and incomplete source
coverage remain unqualified. CPR1 zero is this lane's qualified boundary, not
an assertion that every other producer's soft-float object is invalid.

On stock Ghidra12.1.4, REA+ creates an owned data-only module before analysis,
selecting `MIPS:LE:32:REA-o32-soft` or `MIPS:BE:32:REA-o32-soft`, compiler
`rea-o32-soft`. Exact installed decoder, processor, compiler, language and DWARF
mapping resources are hashed and committed in Evidence. The derived compiler
removes floating-register entries and floating-only allocation rules, including
the variadic rule that would otherwise consume a general register slot twice.
Integer allocation, alignment, stack, joins and endian conventions remain stock.
The decoder is read-only to avoid recompiling unavailable private Sleigh sources.
Installed Ghidra files are unchanged; private resources are owned and cleaned up.

This selects an analysis calling convention; it does not recover original
prototypes. Untyped functions can retain `undefined` types even when all
instructions are available. Four separately owned model contexts with supplied
formal types verify float in v0/a0/a1, aligned double/int64 pairs in v0/v1 and
a0/a1 or a2/a3, odd-slot skipping, stack offsets and variadic placement.
Independent Clang output establishes pair significance for both byte orders.
Public typed controls use explicitly authored DWARF types without parameter
locations or manual storage; those are qualification inputs, not recovered
original source types. Aggregate ABI behavior, arbitrary varargs, ISA conformance
and runtime behavior are not established by these scalar controls.

Caller language overrides, extensions, existing projects, other Ghidra releases,
Windows and packed-Program checkpoints are outside this new profile. Result
snapshots and primitive-cache replay are separately verified. See the
[soft-float qualification](../../field-tests/upstream-mips-soft-float-2026-12-06.md)
for exact inputs, public results and limitations.

## Older recordless executable headers

The separate legacy profile covers ELF32 LE/BE ET_EXEC headers with the ABI
field unspecified, ISA MIPS-I, MIPS32 or MIPS32r2, and only optional NOREORDER
beyond that ISA field. EI_OSABI and EI_ABIVERSION must both be captured zero;
other or unobserved identification declarations remain unqualified. Numeric
ABI/GNU declaration tables must be completely examined, with inspected absence
of modern ABI records and no unresolved coverage limitations. PIC/CPIC, ABI2,
ABI_ON32, 32BITMODE, FP64/NAN2008, machine/ASE, other ISA, relocatable and shared
modes remain separate qualifications. Older headers that explicitly declare o32
are outside this legacy assumption profile.

GNU FP absent,0 (no floating-point) or1 (double) are accepted source facts; FP5
(FPXX) is accepted only for MIPS32/r2. FPXX requires at least MIPS II, so a MIPS-I
header plus FP5 is refused. GNU3 soft-float and other incompatible or unknown
values remain unqualified. See [GNU FP ABI variants](https://sourceware.org/binutils/docs/as/MIPS-FP-ABI-Variants.html).

REA+ pins the stock endian-matched MIPS32/default analysis convention and records
`mips_abi_basis: inferred-o32-elf32-exec-assumption-v1`, with distinct selection
`mips-legacy-elf-assumption-v1`. **The header does not declare o32.** The model is
an analysis assumption, not recovered source ABI, original compiler identity,
FPR width, full prototypes or proof of ISA/hardware conformance. Absent or FP0
GNU declarations cannot become hard-float evidence. Raw identification/header
facts and every GNU source remain committed; no modern record is manufactured.
The generic decoder is a superset, so decoded instructions are not an ISA audit.
MIPS-I load-delay discipline is not tested by executing the target.

Caller overrides, extensions, existing projects, packed-Program checkpoints and
Windows remain outside this new profile. Public result snapshots and primitive
cache replay are separate. See the [recordless qualification](../../field-tests/upstream-mips-recordless-2026-12-06.md)
for real-provider scope and remaining unknowns.

## GNU-backed recordless images

A separate bounded profile covers ELF32 LE/BE `ET_EXEC`, explicit o32 and
MIPS32r2, with a completely examined absence of modern ABI flags and explicit
GNU file-scope `Tag_GNU_MIPS_ABI_FP` value1 (double) or5 (FPXX). The only
additional qualified header flag is NOREORDER, set or clear. PIC/CPIC/XGOT,
unspecified ABI, other ISA revisions and missing/any/soft/single/FP64 declarations
remain separate work. The upstream inferred-o32 legacy fallback is not part of
this declared-o32 profile.

REA+ pins `MIPS:LE:32:default` or `MIPS:BE:32:default`, compiler `default`, and
commits `mips_abi_basis: explicit-o32-gnu-file-fp-v1` with every retained source.
The pin selects a stock analysis convention. GNU FPXX permits either32- or64-bit
floating-point registers; the actual width remains unknown. The paired-register
model does not recover the original compiler, complete function prototypes or
runtime state. Caller language overrides, extensions, existing projects and
packed-Program checkpoints are outside this new profile. Result snapshots and
primitive-cache replay are independent of packed-Program checkpoints.

The shared ELF attribute reader inventories typed `SHT_GNU_ATTRIBUTES` sources,
exact integer/NTBS encodings, compound `Tag_compatibility` (integer plus vendor
string), repeated declarations and source/table/capacity coverage. Foreign
vendors, unknown tags/scopes/formats and nonzero compatibility restrictions are
preserved and refuse unqualified compatibility. Equal repeated known values stay
separate source facts. Conflicts with modern ABI records are explicit. GNU's
comprehension classification differs from RISC-V's mandatory-tag rule.
See [GNU Object Attributes](https://sourceware.org/binutils/docs/as/GNU-Object-Attributes.html).

Metadata retention accounts for buffers, hex, decoded objects and serialized
output before allocation. Large sources retain measured ranges/digests and
partial interpretation; 10 MiB is the default receive-frame representation
capacity, not an ELF format maximum. Header-only observations preserve an
uninspected sentinel. The existing modern-record carved-file lane retains its
supported partial section-table behavior and limitations; the new recordless
lane requires complete declaration coverage.

`SHF_COMPRESSED` is a section declaration. Physical encoded source bytes remain
opaque with their flags, range and digest; decoding requires separately
qualified decompression. The fixed modern ABI reader returns an explicit refusal
with header/payload coordinates. A valid program-header ABI alias cannot remove
that available encoded section declaration. This also repairs the shared
RISC-V attribute reader; program `p_flags` are not section compression flags.

`ET_EXEC` alone does not establish static linkage. Dynamic dependencies, GP/T9
state, external calls, boot behavior and devices remain outside this lane.

## Use

With a caller-installed Ghidra and compatible JDK on a supported Linux/macOS host:

```bash
rea analyze /absolute/path/to/mips.elf --provider ghidra --json
rea function /absolute/path/to/mips.elf function_name --provider ghidra --json
```

MCP uses the existing tools, including `open_binary` with an absolute path and
`provider_id: "ghidra"`. No MIPS-specific tool catalog or emulator is introduced.
Inspect instructions, caller relationships and data alongside pseudocode. In
particular, delay-slot semantics are supplied by Ghidra, not reconstructed by
REA+'s ELF parser.

## Verification

The source-owned freestanding fixture is `tests/conformance/c/mips.c`. The
optional cross-target lane requires a caller-supplied Clang with MIPS targets,
LLD, GNU `readelf`, Ghidra and its compatible JDK; ordinary host-native checks
do not acquire these tools. `REA_MIPS_CLANG` selects Clang and
`REA_MIPS_READELF` selects GNU readelf (for example `greadelf` on macOS).
These are test-time prerequisites, not REA+ runtime providers.

```bash
GHIDRA_INSTALL_DIR=/absolute/path/to/ghidra npm run verify:ghidra:mips
```

The lane compiles both byte orders and never executes the targets. GNU readelf
independently supplies header/ABI facts and symbol addresses, compared with the
production REA+ target resolver before provider startup. Its version, bounded
command output and selected tool path are retained in the verification report.
The parser deliberately recognizes only this fixture's GNU output, rejecting
missing, ambiguous or unexpected fields rather than substituting defaults.

Existing public MCP operations check Ghidra's **observed** language/compiler
specification and loaded-file hashes. The source-owned `mips-probe.S` supplies
fixed ADDIU and conditional-branch encodings: verification checks bytes, length,
immediate and direct destination, independent of decompiler variable names.
Global and string bytes are checked at independently reported symbol addresses.
ELF load-image results retain observations even though REA+'s independent
load-image comparison currently covers DOS, not ELF; this lane checks those
observations and does not relabel the upstream result as verified.

CLI/MCP discovery and decompilation, direct calls, target/profile/Evidence
identity, snapshot round-trip and final process cleanup remain covered.
For both byte orders, the lane also carves away the section table while retaining
all program-header payloads. It checks the actual Ghidra language, entry-address
decompilation, distinct artifact digest and missing-section limitations through
CLI Evidence and an MCP-produced snapshot. Caller-selected Ghidra heap limits
are passed to these child workflows.
Pseudocode presence is a liveness check, not proof of semantic equivalence.
Instruction decoding and reader agreement likewise do not establish runtime,
delay-slot execution or complete floating-point semantics. Assertion regressions
reject incorrect byte order, constants, destinations and loaded identities.
Parser/profile tests are narrower checks, not substitutes for this real-provider
run. Report the actual lanes run and leave unexecuted verification pending.
