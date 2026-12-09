// Linked and statically inspected; never executed.
.section __TEXT,__text,regular,pure_instructions
.p2align 2
.globl _rea_search_entry
_rea_search_entry:
#if defined(__arm64__)
    mov x0, #0x1234
    movk x0, #0xffff, lsl #16
    add x0, x0, #0x12
    ldr w1, [x0, #0x20]
    mrs x2, TPIDR_EL0
    bl _rea_search_callee
    ret
#else
    movabsq $0xfedcba9876543210, %rax
    movl $0xffffffff, %ecx
    addq $0x12, %rax
    movl 0x1234(%rax), %edx
    cpuid
    callq _rea_search_callee
    retq
#endif
.globl _rea_search_callee
_rea_search_callee:
#if defined(__arm64__)
    eor w0, w0, w0
    ret
#else
    xorl %eax, %eax
    retq
#endif
.section __DATA,__data
.globl _rea_search_data
_rea_search_data:
    .quad 0xd65f03c0d2800540
.zerofill __DATA,__bss,_rea_search_bss,16,4
.subsections_via_symbols
