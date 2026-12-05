/* Appended unchanged after Clang's -S output, then assembled as one object.
 * The local JAL is resolved by the assembler; no linker/relocator is used.
 * These names are authored oracle labels, not original application symbols.
 */
.text
.balign 4
.globl call_add3
.type call_add3,@function
call_add3:
    addi sp, sp, -16
#if __riscv_xlen == 64
    sd ra, 8(sp)
#else
    sw ra, 12(sp)
#endif
oracle_call_site:
    jal ra, .Loracle_add3
oracle_call_return:
#if __riscv_xlen == 64
    ld ra, 8(sp)
#else
    lw ra, 12(sp)
#endif
    addi sp, sp, 16
    jalr zero, 0(ra)
.size call_add3, .-call_add3
.globl add3
.type add3,@function
add3:
.Loracle_add3:
    addi a0, a0, 3
    jalr zero, 0(ra)
.size add3, .-add3
