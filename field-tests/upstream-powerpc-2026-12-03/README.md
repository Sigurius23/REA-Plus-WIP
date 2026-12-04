# Independent PowerPC32 ELF controls

This study began on 2026-12-03 and continued on 2026-12-04. Its source-owned
controls are inert: no target function or executable is run. `controls.S`
declares integer return42, double addition, integer load/add/store, conditional
negation, a direct call with an LR save in a16-byte frame, add3, and double
load/add/store. LLVM23.1.6 assembles BE32 and LE32 objects for `-mcpu=603e`.
Register choices are authored fixture conventions, not recovered compiler/ABI
facts about an arbitrary ELF input.

No installed ELF linker was available in the prior inventory. The executable
carriers are **not source-linked**. `build_fixtures.py` independently serializes
minimal ELF headers, symbols, section records and one RX PT_LOAD around the
relocation-free objects. It refuses nonempty relocation records and copies
the LLVM code exactly. Text starts at file offset0x1000. Two positive controls
place the same BE32 text at0x11000 and0x201000, testing fixed header mappings
without changing the original instructions or calling convention.

`fixture-oracles.json` retains complete ELF hex, SHA-256, LLVM invocations and
readelf/objdump output, exact function/source slices, and independently decoded
call/conditional-branch displacements. The BE return42 recipe is
`3860002a4e800020`; the double-add recipe is `fc21102a4e800020`. LE text is
independently assembled and serialized rather than produced by flipping one
byte-order flag. The twelve fixtures comprise two positives and ten negatives:
actual LLVM ET_REL, LE32 ET_EXEC, synthetic ELF64/EM_PPC and ELF64/EM_PPC64,
ET_DYN, embedded, relocation, relocation-library and two reserved flag controls.
The synthetic controls test metadata admission; they do not establish another
ISA, ABI, linker, shared-object or operating-system conformance lane.

Installed Ghidra12.1.4 primary definitions bind `PowerPC:BE:32:default` to the
PowerPC32 BE Altivec/G2 decoder and default compiler spec `ppc_32.cspec`.
Its internal default prototype is named `__stdcall`, with r1 as stack pointer,
r3-r10 integer inputs, f1-f8 floating inputs, and f1/r3/r4 outputs. The compiler
specification is an analysis convention, not original producer identity.
`PowerPC.opinion` leaves the variant unspecified for EM_PPC20 size32. This
proves variant ambiguity in the opinion, not actual unpinned e500 selection.
The receipt commits the installed XML/source file identities.

Reproduce the producer with already-installed tools:

```sh
python3 field-tests/upstream-powerpc-2026-12-03/build_fixtures.py --keep-binaries
```

Binary outputs are written only into one fresh owned temporary directory;
source and UTF-8 receipts stay here. Without `--keep-binaries` that temporary
directory is removed at producer exit. Reproduction overwrites the producer
receipt, so preserve its captured digest when making a separate verification
plan. The full hex supports restoration of missing fixture files without
changing their identities.

`.gnu.attributes`, original ABI selection, complete ISA/p-code semantics,
small-data anchors, paired-single/Gekko, e500/SPE, dynamic linkage and actual
hardware/runtime behavior remain outside the bounded baseline. ET_EXEC alone
does not prove static linkage. Generic ELF load-image verification remains
unsupported; only these source-owned fixture observations are checked.
Floating-point rounding modes, FPSCR state and exception behavior are not
observed by the static addition controls.

## Recorded static verification, 2026-12-04

`verify_semantics.py` independently checked the completed75-call real Ghidra
MCP run:62 successes and13 expected refusals. All51 Evidence records pass the
exact source/header/profile commitments and explicit uncertainty checks. They
cover14 function pseudocodes,15 instruction lists including replay,16 selected
instruction decodes, two text byte reads, two file offsets and two load-image
observation sets. All27 instruction words per positive fixture match LLVM's
BE bytes and addresses. Direct-call/branch destinations and return flow match
the source; FADD operand registers are independently decoded from opcode fields.
Each positive includes separate integer load/store and float load/store controls.

Ten metadata negatives and both Hopper/radare2 admission refusals preserve
their typed failures. EM_PPC64=21 is rejected at target recognition, rather
than incorrectly attributed to the32-bit family's provider profile. All25
saved Evidence records roundtrip exactly and replay is identical. Provider
and workflow cache entry counts are zero, so this is not a cache-hit claim.
The recorded verifier lineage is verified empty after close.

The first semantic verification passed with no production discrepancies or
verifier mismatches. Saving the verifier had earlier been blocked by disk
exhaustion; no producer or native run was repeated for that write failure.
See `semantic-verification.json`, the retained public replies and complete
source/LLVM receipts. Success establishes these static fixture observations,
not execution results, original ABI identification or generic ELF load-image
attestation. The latter remains truthfully unsupported.

## Interprocedural signature boundary

Both recorded callers decompile as `void call_add3(void) { add3(); return; }`,
while the separately queried callee decompiles as `int add3(int param_1)` and
returns `param_1 + 3`. The authored assembly leaves the callee's R3 value
unchanged through the caller's LWZ/ADDI/MTLR/BLR epilogue. It contains function
symbols and sizes but no C prototype or debug type declaration. Qualification
therefore establishes the exact source bytes, direct call target and LR/stack
save/restore; it does not prove complete interprocedural R3 return typing or an
original C signature from the caller pseudocode.

The saved raw provider string and normalized pseudocode are identical. The
bridge returns Ghidra's `DecompiledFunction.getC()` text; its separate Swift
runtime signature adjustment is guarded to Mach-O AppleSilicon/Swift, excluding
this ELF PowerPC input. These facts do not establish an REA+ projection bug.
Stock decompiler prototype inference is a plausible explanation, but no
standalone stock-versus-REA comparison was run, so the exact cause remains
unresolved. No oracle or semantic check was weakened: caller qualification
requires its actual call and the independent byte/control-flow observations.
`signature-inference-boundary.json` binds this boundary to both saved results
and the unchanged authored source.
