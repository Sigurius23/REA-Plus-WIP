# RISC-V ELF analysis with Ghidra

REA+ recognizes RISC-V ELF32 and ELF64 independently of provider support. The
bounded Ghidra profile admits little-endian `ET_EXEC` images declaring the
double-float ABI (`e_flags` `0x4` or `0x5`) and RV32 soft-float ILP32 images
(`0x0` or `0x1`). Other byte orders, load types, float ABIs, embedded-register
modes, TSO and additional flag bits require separate qualification.

Open the executable normally:

```sh
rea instructions /absolute/program.elf 0x11000 --provider ghidra --json
```

MCP uses `open_binary` with the executable's `path` and `provider_id: "ghidra"`,
then the ordinary instruction, pseudocode, reference and byte tools. No raw
mapping or architecture declaration is needed: the ELF owns those declarations.

Double-float images pin `RISCV:LE:32:default` or `RISCV:LE:64:default` with
compiler specification `gcc`. RV32 soft-float uses `RISCV:LE:32:REA-ilp32` /
`rea-ilp32`, an owned private data-only module assembled from byte-pinned stock
Ghidra 12.1.4 decoder, processor and integer compiler resources. Installed files
are never modified. The private decoder is read-only to prevent Ghidra from
attempting to rebuild it from unavailable private Sleigh sources. No third-party
extension, downloaded language or additional JAR is installed.

These select tested analysis conventions, not original compiler identities.
Independent controls qualify integer-pair arguments and returns, stack overflow
arguments, and soft-float ABI functions containing F/D instructions. Soft-float
ABI does not imply absence of floating-point instructions or hardware. Automatic
prototype inference can still infer `void` for wide returns and omit pure
arithmetic from pseudocode; complete instructions and original provider text
remain available. Narrow arguments, aggregates, variadics and complete original
ABI recovery are unqualified.

The language/compiler pin and private module source identities are committed in
the profile and checked at startup. `REA_GHIDRA_LANGUAGE_ID` overrides are
refused, including matching values. Checkpoint, existing-project, extension and
Windows P0 modes remain outside this profile. Ordinary Evidence snapshot and
primitive-cache replay are separate from packed-Program checkpoints. Other
REA+ adapters refuse RISC-V until their own profiles are qualified.

Typed `SHT_RISCV_ATTRIBUTES` and deprecated `PT_RISCV_ATTRIBUTES` sources are
inspected in both ELF classes and byte orders before provider admission. Evidence
preserves table coverage, each source origin and range, raw bytes or a streamed
source digest, original tag/value encodings, unknowns, duplicates and conflicts.
Integers are exact decimal strings when within uint64; larger encodings remain
opaque bytes. Foreign vendors and unsupported scopes/formats are not guessed.
The retained representation budget follows the stdio frame capacity; it is not
an ELF format maximum. Exhausted capacity or unavailable source/table bytes
produce explicit partial coverage, never proof that attributes are absent.
Header-only observations retain `riscv_isa_attributes: "not-inspected"`.

Sections declaring `SHF_COMPRESSED` retain physical bytes, flags, ranges and
hashes as opaque source facts. They require separately qualified decompression
before decoded attribute compatibility can be established. Program `p_flags`
are separate from section flags.

Known conflicting declarations and unknown mandatory attributes refuse deep
analysis with their source facts retained. The private RV32 lane also requires
fully examined ELF header tables: a partial-table control exposed a Ghidra
12.1.4 loader crash. REA+ returns a typed refusal before that import; repeating
the unchanged input cannot repair it. This restriction does not tighten the
previous stock double-float import lane or generic ELF parsing.

Architecture strings are inspected for explicit XLEN, base and selected ABI
conflicts; this is not complete ISA-version, ordering or dependency validation.
Mapping-symbol ISA overrides and full instruction/p-code coverage remain
unqualified. Unknown optional declarations remain visible. The generic decoder
is a superset, and some decoded instructions lack implemented p-code. An
instruction name or successful decompilation does not establish full semantics.
See the [RISC-V ELF psABI specification](https://riscv-non-isa.github.io/riscv-elf-psabi-doc/)
for the source declaration format.

`riscv_linkage` remains `not-inspected`: `ET_EXEC` does not establish static
linkage, and this lane does not inspect `PT_INTERP` or dynamic dependencies for
admission. ELF load-image inspection retains observations with an unsupported
verification status; independent raw/DOS mapping attestations do not qualify
arbitrary ELF mappings. No target code, board, boot environment, external calls
or physical device is executed.
