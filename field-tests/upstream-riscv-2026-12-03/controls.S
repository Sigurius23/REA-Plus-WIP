/* Inert source-owned controls. These functions are never executed by this study.
 * -mabi explicitly declares ilp32d/lp64d; no startup, libc or OS dependency.
 * The preprocessor selects the caller's XLEN-sized stack save/restore.
 * LLVM must fully resolve the same-section local branches/call: relocations
 * cause the independent wrapper to refuse the object.
 */
.option norelax
#ifdef REA_RVC_CONTROL
.option rvc
#else
.option norvc
#endif
.text
.balign 4

.globl return42
.type return42,@function
return42:
    addi a0, zero, 42
    jalr zero, 0(ra)
.size return42, .-return42

.globl add_double
.type add_double,@function
add_double:
    fadd.d fa0, fa0, fa1
    jalr zero, 0(ra)
.size add_double, .-add_double

.globl memory_add7
.type memory_add7,@function
memory_add7:
    lw a1, 0(a0)
    addi a1, a1, 7
    sw a1, 0(a0)
    addi a0, a1, 0
    jalr zero, 0(ra)
.size memory_add7, .-memory_add7

.globl abs_value
.type abs_value,@function
abs_value:
    bge a0, zero, abs_nonnegative
    sub a0, zero, a0
abs_nonnegative:
    jalr zero, 0(ra)
.size abs_value, .-abs_value

.globl call_add3
.type call_add3,@function
call_add3:
    addi sp, sp, -16
#if __riscv_xlen == 64
    sd ra, 8(sp)
#else
    sw ra, 12(sp)
#endif
call_site:
    jal ra, .Ladd3
call_return:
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
.Ladd3:
    addi a0, a0, 3
    jalr zero, 0(ra)
.size add3, .-add3

.globl store_double
.type store_double,@function
store_double:
    fld fa0, 0(a0)
    fadd.d fa0, fa0, fa1
    fsd fa0, 0(a0)
    jalr zero, 0(ra)
.size store_double, .-store_double
