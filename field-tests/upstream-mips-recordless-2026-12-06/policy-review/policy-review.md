# Independent recordless MIPS policy review

This review uses the current local source as integration authority, frozen upstream as reference evidence, and installed Ghidra 12.1.4/LLVM headers as primary source. No JVM, target, tool installation or production edit was performed. Files written by this review are confined to this policy-review directory.

## Policy interpretation

An ELF32 ET_EXEC file with an unspecified e_flags ABI field does not establish o32 or a floating-point convention. Pinning the endian-matched MIPS32/default compiler is a stated analysis assumption, with original ABI/compiler identity and unestablished FPR width kept unknown. GNU FP tag0 or absence cannot become hard-float evidence. Explicit GNU1 and GNU5 facts should remain retained as declarations, with FPXX register-width uncertainty preserved. GNU3 and other incompatible or unqualified values stay refused.

The narrow policy appropriately requires inspected absence of modern records plus complete ABI/GNU declaration-table coverage. An absent section table is different from a declared table outside captured bytes. Typed source recognition must use numeric section/program types, preserve opaque/compressed sources and conflicting values, and retain errors/coverage rather than treating unreadable bytes as absence. Existing local readers already retain these distinctions; do not copy the frozen upstream blanket partial-table refusal into established modern hard-float handling.

The proposed extra-header-bit policy permits only NOREORDER in addition to the selected exact ISA field. It therefore refuses PIC/CPIC, XGOT, ABI2, ABI_ON32, 32BITMODE, FP64, NAN2008, machine/ASE and unknown bits. ELF32 ET_EXEC alone does not establish static linkage, GP/T9 runtime state, available external callees or boot/device behavior.

## Finding 1: MIPS-I plus FPXX is contradictory

GNU's [Supported FP ABIs](https://sourceware.org/binutils/docs/as/MIPS-FP-ABI-Variants.html) specifies minimum MIPS II for FPXX. The [assembler options manual](https://sourceware.org/binutils/docs/as/MIPS-Options.html) separately restricts -mfpxx to MIPS II and above. Therefore MIPS-I/arch0 plus GNU FP5 should be refused even though the frozen upstream generic recordless helper admits the combination. Reported promptly; the parent implemented this cross-refusal and the current source review confirms it.

Recommended accepted GNU sets: MIPS-I accepts absent/0/1; MIPS32r1 and MIPS32r2 accept absent/0/1/5. This is a conservative qualification policy, not proof of all decoded instructions' ISA conformance.

## Finding 2: ELF identification ABI version is another source

The existing local ElfFamilyMetadata and parseElf retain class, byte order, e_type and e_flags, but do not retain EI_OSABI or EI_ABIVERSION. The record readers likewise do not inspect byte8. GNU gold's pinned [do_adjust_elf_header source](https://gnu.googlesource.com/binutils-gdb/+/f31b12c215571ee2348d20cd0cbc065ea631a765/gold/mips.cc) sets EI_ABIVERSION=3 for FP64/FP64A; [the original GNU FPXX design discussion](https://ecos.sourceware.org/ml/libc-alpha/2014-10/msg00056.html) explains that ABI marker. Higher ABI-version values can represent additional linker/runtime requirements, so this is not a universal mapping from every version>=3 exclusively to FP64.

Consequently, a recordless input can carry an additional unqualified ABI-version declaration while the proposed e_flags/GNU tests pass. Recommendation sent to parent: retain the raw identification facts and bound only the new assumed-o32 lane to a qualified ABI version (zero is the smallest initial qualification). Preserve existing modern profiles. This finding was source-derived; no runtime reproduction was claimed.

## Finding 3: validate legacy commitments in both directions

The current provider client validates pinned ELF metadata when the current target satisfies isGhidraHeaderPinnedElfTarget. A committed legacy profile reused with an otherwise admitted modern hard-float target leaves that condition false. Both private-module presence tests also pass because neither target/profile needs a private module. The modern hard target and legacy profile can share the same stock32 language, so language checking alone does not establish correct lane/header attribution.

Recommendation sent to parent: narrowly require legacy profile agreement when either the current target is legacy or the committed language_selection is mips-legacy-elf-assumption-v1. This preserves current modern hard-float admission while refusing a legacy commitment on a different target before startup. Check both legacy ISA/endian swaps and legacy-to-modern-hard/nonlegacy replay. This was an independent source-path review, not a native reproduction.

## Installed convention and frozen-upstream limits

The installed mips.ldefs maps MIPS:LE:32:default and MIPS:BE:32:default to mips32le/mips32be SLA, mips32.pspec and their default compiler specifications. Those cspecs model four a-register argument slots, stack starting at16 and hard-float scalar storage. Selecting that model cannot recover an absent source ABI or establish floating-point semantics. The installed Sleigh source is a superset: it includes instructions beyond MIPS-I and even selected MIPS64 forms. The MIPS-I load-delay discipline is another reason to avoid claiming full hardware behavior from generic32 decoding.

Frozen upstream documents a historical auto-selection issue and allows caller overrides, relocation/shared-image modes and blanket incomplete-declaration refusals. Those are reference observations, not authority to expand the current requested lane. The new lane can pin the stock32 language deterministically without claiming a particular current auto-selection outcome; no new JVM observation was made here.

ABI_ON32 refusal is appropriate, but do not copy the frozen comment claiming a definitive old-n32 meaning: the installed MIPS.opinion calls it obsolete, while LLVM explicitly names ABI2 as N32. The refusal can name ABI_ON32 as an unqualified declaration without assigning stronger semantics.

## Current integration read

The parent current source now routes legacy through the shared header-pinned profile owner, uses a distinct language_selection/support lane/inferred basis, keeps raw header/GNU facts in the commitment, disjoins legacy from explicit-o32 GNU recognition, and leaves modern soft/hard rule branches separate. Full source coverage and GNU compatibility checks precede successful legacy language selection. The MIPS-I/FPXX cross-refusal is present. The two further findings above were sent before native qualification; their final disposition belongs in the later review.
