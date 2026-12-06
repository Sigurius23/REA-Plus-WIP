/* Source-owned standard MIPS direct BAL and delay-slot control.
 * This complete section is carried at 0x12000. The assembler resolves the local
 * PC-relative target; the producer never applies a relocation or patches code.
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
