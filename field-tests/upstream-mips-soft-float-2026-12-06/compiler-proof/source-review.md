# MIPS32r2 o32 soft-float independent compiler review

The private convention is appropriate for the qualified scalar o32 soft-float lane: float uses v0/a0/a1; double and int64 use v0-v1 and aligned a0-a1/a2-a3 pairs. The local proof supplies explicit formal types. It establishes storage-model behavior, not recovery of a stripped function's original signature, target execution, boot behavior, external-call correctness, or complete floating-point conformance.

## Independent evidence

`source-audit.json` pins the exact installed Ghidra 12.1.4 decoder, processor, DWARF mapping, compiler resources and frozen bridge. `audit-source.py` reconstructs each private compiler using the production byte recipe and separately derives the intended XML by removing the three float storage entries and five float-only rules. Its comparison passed for both byte orders. All remaining XML semantics match stock, including generic joins, 8-byte type alignment, stack offset 16, hidden aggregate returns, processEntry, preserved/clobbered registers and the big-endian struct/union reverse-justification rules. The independent generated compiler files are retained beside this report.

`pair-significance.c` is compiled with the installed Clang 23.1.6 for MIPS32r2/o32/soft-float in both byte orders. The compile captures include exact argv, compiler/source/output hashes and version. `verify-pair-significance.py` asserts the assembly text for low/high 32-bit extraction and constant returns; it neither runs nor emulates MIPS code. For both unsigned64 and double bit patterns, LE has the low half in a0/v0 and high half in a1/v1; BE has the high half in a0/v0 and low half in a1/v1. The constant 0x1122334455667788 independently distinguishes the halves. Results are in `pair-significance-verification.json`.

`ReaMipsSoftFloatProof.java` constructs four independently owned ProgramDB objects: private and stock for each byte order. No storage is calculated with a compiler belonging to another program's language. Every program is released in a finally clause. The inert raw carrier only launches headless; analysis is disabled and the temporary project is read-only/deleted. The runner checks regular and variadic scalar layouts and records ordered API varnodes and memory byte offsets. A void return is serialized explicitly and never mistaken for missing/unassigned storage. The executed result is retained under `attempt01/report.json` and `observed.json`; the executed proof section below records its scope and assignments.

## Frozen postanalysis bridge review

The frozen `ReaGhidraMipsSoftFloat.java` derives a program extension from the default o32 convention and changes only functions and FunctionDefinition data types whose current formal return or argument is an AbstractFloatDataType (unwrapping typedefs). It also disables preexisting custom storage for matching functions. It skips thunks because their target carries the signature. These are source observations.

That leaves important limitations:

- A function whose recovered return is undefined4/undefined8 or whose floating argument was omitted never satisfies usesFloat. An untyped function pointer has the same gap. The convention correction cannot recover missing formal types or counts.
- Running after analysis cannot establish that earlier argument/return inference, callers, call-site overrides or propagated types were corrected. The bridge does not reanalyze callers or update call-site overrides. Selecting the private default before analysis removes the hard-float default at the producing boundary; prototype recovery remains a separate uncertainty.
- Its removal algorithm deletes only float pentries and rules containing consume storage=float. Stock 12.1.4 also has a float-only variadic rule that consumes storage=general. The frozen bridge keeps that rule; the private module removes it so the generic aligned join handles wide optional arguments.
- The bridge's self-check calls getStorageLocations with a DataType array. Installed PrototypeModel.java constructs PrototypePieces with firstVarArgSlot=-1, so that check cannot test the variadic rule. Its integer-register check proves only absence of FPR storage, not correct paired registers, skipped slots or stack offsets.
- Aggregate values containing floats use o32 aggregate rules, so preserving stock struct/union handling matters; recursively treating every nested float as a scalar floating ABI parameter would be incorrect. Pointers to float data likewise use pointer/integer storage.

`PrototypePieces.firstVarArgSlot` plus assignParameterStorage is the installed API used by this proof to exercise optional arguments. Source review alone does not assert a frozen-bridge runtime failure; the independent private/stock layouts are retained as observations.

## Admission interpretation

GNU FP tag 4 value 3 identifies soft-float; value 0 does not supply that ABI. [GNU's supported FP ABI manual](https://sourceware.org/binutils/docs/as/MIPS-FP-ABI-Variants.html) establishes the GPR transport semantics. [LLVM's versioned MIPS call lowering](https://raw.githubusercontent.com/llvm/llvm-project/llvmorg-20.1.8/llvm/lib/Target/Mips/MipsISelLowering.cpp) confirms paired o32 arguments, odd-slot skipping, variadic GPR allocation and alignment-driven stack placement.

For an available modern flags record, requiring the qualified tuple version0/MIPS32r2/GPR32/CPR1-none/CPR2-none/FP3 with no extensions or unknown flags is supported by the [LLVM ABI flags producer](https://llvm.org/docs/doxygen/MipsABIFlagsSection_8h_source.html) and its [assembler test](https://reviews.llvm.org/D9073?id=23906). CPR1=0 is this lane's bounded producer qualification; these sources do not prove every possible producer's nonzero CPR1/FP3 tuple is structurally invalid. For a recordless GNU3 lane, CPR1 remains unknown rather than being fabricated as zero. Primary URLs, versions, retrieval limits and findings are recorded in `primary-sources.json`.

A complete declaration search can be required specifically for new soft-float admission. Nothing in the calling convention requires globally tightening the established hard-float lane's accepted captured partial section tables; retain its existing explicit coverage limitations. Recognized compressed/opaque, missing, unavailable or conflicting declarations must remain distinguishable from an observed absence.

## Reproduction

Run `python3 compile-pair-significance.py`, `python3 verify-pair-significance.py`, and `python3 audit-source.py` from this directory or by their absolute paths. The first is assembly-only; the other two inspect existing bytes/text.

After the coordinator builds the production runtime, run `node run.mjs attemptNN` with the pinned Node toolchain and an unused attempt name. It imports the production module resolver/snapshotter from rea-local/dist, materializes modules only under an owned private runtime, and uses the existing owned-command supervisor. Native process identity inspection requires the coordinator's authorized native-tool slot. No root build/test/artifact command is run by this proof. A successful report requires all assertions, private-runtime cleanup, and a final verifier lineage observation. Examine report.json and process.json for actual scope and cleanup status; a process failure is never promoted to conformance.

## Executed Ghidra proof: attempt01

The formal production-boundary run passed on its first attempt with Ghidra 12.1.4 and JDK27, a 768M maximum heap, four separate owned ProgramDB contexts and both private module identities. The observed assignments below hold for LE and BE:

| Supplied formal type/case | Observed private storage |
| --- | --- |
| float return; two float inputs | v0; a0, a1 |
| double or int64 return; two wide inputs | v0+v1; a0+a1, a2+a3 |
| double/int64 after one integer | a2+a3, skipping a1 |
| double/int64 after three integers | Stack[0x10]:8 |
| fifth integer | Stack[0x10]:4 |
| double after five integers | Stack[0x18]:8 |
| optional double after one fixed integer | a2+a3 |
| optional double after three fixed integers | Stack[0x10]:8 |
| fixed float followed by optional double | a0 then a2+a3 |

The integer-only and 3-byte aggregate cases exactly match each endian's stock convention. Stock ordinary scalar float/double returns and leading inputs use f0/f12/f14 or the paired FPR aliases. Stock optional double after one fixed integer uses Stack[0x10]:8 despite the available aligned a2/a3 pair. Stock fixed float plus optional double uses f12 followed by Stack[0x10]:8. These are direct model observations. The source-derived reason the frozen bridge can retain the wide-variadic gap is that it keeps the same float-only consume-general rule; this run did not execute the frozen bridge itself.

The LE API renders wide storage as v1:4,v0:4 and a1:4,a0:4, while BE renders v0:4,v1:4 and a0:4,a1:4. Raw ordered varnodes and memory byte offsets are retained. The independent Clang proof supplies bit significance: LE lower numbered registers hold low halves; BE lower numbered registers hold high halves.

`attempt01/report.json` records status passed, target_executed=false, prototype_recovery=false, installed_files_modified=false and private_runtime_cleanup=complete. Run ID: 56098815-9feb-4d8e-9a8d-dc5d745478cf. The final native process lineage was verified with descendants=[] at 2026-12-06T02:34:01.858Z. Invocation, full command output, Ghidra/script logs and observed storage are retained under attempt01.
