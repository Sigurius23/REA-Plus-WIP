/* Inert source-owned controls; this study never executes these functions.
 * LLVM must resolve every same-section local branch and call. A nonempty
 * relocation section makes the independent ELF wrapper refuse the object.
 * Registers and LR saves are source declarations, not recovered ABI facts.
 */
.text
.balign 4

.globl return42
.type return42,@function
return42:
    li 3, 42
    blr
.size return42, .-return42

.globl add_double
.type add_double,@function
add_double:
    fadd 1, 1, 2
    blr
.size add_double, .-add_double

.globl memory_add7
.type memory_add7,@function
memory_add7:
    lwz 4, 0(3)
    addi 4, 4, 7
    stw 4, 0(3)
    mr 3, 4
    blr
.size memory_add7, .-memory_add7

.globl abs_value
.type abs_value,@function
abs_value:
    cmpwi 3, 0
branch_site:
    bge .Labs_nonnegative
    neg 3, 3
abs_nonnegative:
.Labs_nonnegative:
    blr
.size abs_value, .-abs_value

.globl call_add3
.type call_add3,@function
call_add3:
    mflr 0
    stwu 1, -16(1)
    stw 0, 12(1)
call_site:
    bl .Ladd3
call_return:
    lwz 0, 12(1)
    addi 1, 1, 16
    mtlr 0
    blr
.size call_add3, .-call_add3

.globl add3
.type add3,@function
add3:
.Ladd3:
    addi 3, 3, 3
    blr
.size add3, .-add3

.globl store_double
.type store_double,@function
store_double:
    lfd 2, 0(3)
    fadd 1, 2, 1
    stfd 1, 0(3)
    blr
.size store_double, .-store_double
