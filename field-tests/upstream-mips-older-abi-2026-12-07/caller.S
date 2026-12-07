/* Fixed-address source-owned standard MIPS delay-slot control.
 * This independent section is mapped at 0x12000 by the inert ELF carrier.
 * The local BGEZAL/BAL targets add3_asm with an assembler-resolved PC-relative
 * displacement; no relocation is patched.
 */
.set noreorder
.set noat
.section .text.call,"ax",@progbits
.p2align 2
.globl call_add3
.type call_add3,@function
.ent call_add3
call_add3:
  addiu $sp,$sp,-24
  sw $ra,20($sp)
  bgezal $zero,.Ladd3
  nop
  lw $ra,20($sp)
  nop                         /* MIPS-I load delay before consuming ra. */
  jr $ra
  addiu $sp,$sp,24
.end call_add3
.size call_add3,.-call_add3
.p2align 5
.globl add3_asm
.type add3_asm,@function
.ent add3_asm
add3_asm:
.Ladd3:
  addiu $v0,$a0,3
  jr $ra
  nop
.end add3_asm
.size add3_asm,.-add3_asm
