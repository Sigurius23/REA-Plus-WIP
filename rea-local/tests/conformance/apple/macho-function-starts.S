// Source-built linker declarations, statically read and never executed.
.section __TEXT,__text,regular,pure_instructions
.p2align 2
.globl _rea_macho_entry
_rea_macho_entry:
#if defined(__arm64__)
    b Lafter_data
#else
    jmp Lafter_data
#endif
.data_region jt32
    .long 1, 2
.end_data_region
Lafter_data:
    ret
.p2align 2
.globl _rea_macho_second
_rea_macho_second:
    nop
    ret
.subsections_via_symbols
