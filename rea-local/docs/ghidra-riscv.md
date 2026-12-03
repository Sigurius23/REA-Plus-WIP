# RISC-V ELF analysis with Ghidra

REA+ recognizes RISC-V ELF32 and ELF64 headers independently of provider
support. Its initial Ghidra profile admits little-endian `ET_EXEC` images
declaring the double-float ABI (`e_flags` `0x4` or `0x5`, with or without
compressed instructions). Other byte orders, load types, float ABIs, embedded
register modes, TSO and additional flag bits require separate qualification.

Open the executable normally:

```sh
rea instructions /absolute/program.elf 0x11000 --provider ghidra --json
```

MCP uses `open_binary` with the executable's `path` and `provider_id: "ghidra"`,
then the ordinary instruction, pseudocode, reference and byte tools. No raw
mapping or architecture declaration is needed: the ELF header owns those facts.

The profile pins `RISCV:LE:32:default` or `RISCV:LE:64:default` and compiler
specification `gcc`. Stock Ghidra 12.1.4's floating compiler specifications
model double-float argument and return registers. This selects an analysis
convention; it does not identify the original compiler. The effective pin is
committed separately from caller configuration and checked in the authenticated
session handshake. `REA_GHIDRA_LANGUAGE_ID` overrides are refused, including
matching values. Checkpoint, existing-project, extension and Windows P0 modes
remain outside this initial profile. Other REA+ adapters refuse RISC-V until
their own profiles are qualified.

Evidence preserves the source digest, architecture, ELF class, byte order,
type, flags, admitted lane and language/compiler pin. It records
`riscv_isa_attributes` and `riscv_linkage` as `not-inspected`. The
[RISC-V ELF specification](https://riscv-non-isa.github.io/riscv-elf-psabi-doc/#_file_header)
defines the header declarations; those flags do not describe the complete ISA.
The generic Ghidra decoder is a superset, and some decoded instructions lack
implemented p-code. An instruction name or successful decompilation does not
establish complete instruction semantics.

`ET_EXEC` alone does not establish static linkage: this profile does not inspect
`PT_INTERP` or dynamic dependencies for admission. ELF load-image inspection
retains observations with an unsupported verification status; the independent
raw/DOS mapping attestations do not qualify arbitrary ELF mappings. No target
code, board, boot environment, external calls or physical device is executed.

RV32 soft-float calling conventions and `.riscv.attributes` interpretation are
separate follow-ups. They must not be inferred from this double-float profile.
