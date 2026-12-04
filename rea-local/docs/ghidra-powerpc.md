# PowerPC ELF analysis with Ghidra

REA+ recognizes the `EM_PPC` ELF family independently of provider support.
The initial Ghidra lane admits **ELF32, big endian, ET_EXEC, e_flags 0**.
ELF64, `EM_PPC64`, little endian, embedded modes, relocation flags, shared
images and other flag bits require separate qualification.

```sh
rea instructions /absolute/program.elf 0x11000 --provider ghidra --json
```

MCP uses `open_binary` with the executable's `path` and `provider_id: "ghidra"`,
followed by ordinary instruction, pseudocode, reference and byte tools.
The ELF header owns the architecture facts; no raw mapping is requested.

The profile pins `PowerPC:BE:32:default` and compiler specification `default`.
Ghidra 12.1.4 describes that decoder as PowerPC32 big endian with Altivec/G2.
Its ELF opinion leaves the processor variant unspecified, so REA+ applies the
pin explicitly and checks the authenticated session's actual language and
compiler specification. Caller language overrides, including matching values,
are refused. Existing-project, checkpoint, NativeAOT extension and Windows P0
modes remain outside this initial lane. Other adapters refuse unqualified
PowerPC imports.

The compiler specification is an analysis convention, **not recovered producer
identity**. Its stock model uses r1 for the stack, r3 for ordinary integer
results and f1 for floating results. A zero ELF flags field does not identify
the original floating-point, SysV, EABI or embedded calling convention.
`.gnu.attributes` and other ISA/ABI declarations remain uninspected.

Evidence retains the physical source digest, architecture, four raw ELF
header facts, exact language/compiler pin, admitted lane and explicit unknowns.
`powerpc_isa_attributes` and `powerpc_linkage` are `not-inspected`;
`powerpc_abi` is `analysis-convention-not-producer-identity`.
Generic decoding does not establish complete instruction or p-code semantics.
Paired-single/Gekko, e500/SPE and other processor variants require separate
qualification.

ET_EXEC alone does not establish static linkage: admission does not inspect
`PT_INTERP` or dynamic dependencies. ELF load-image inspection retains useful
observations with an unsupported verification status. Small-data anchors,
runtime values, devices, external calls and boot behavior remain unknown.
No target code is executed. Explicit [DOL section/BSS loading](ghidra-dol.md)
uses a separate caller-selected profile; this ELF profile does not admit DOL
or console disc images.
