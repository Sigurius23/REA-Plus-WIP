	.section	.mdebug.abi32,"",@progbits
	.nan	legacy
	.module	softfloat
	.text
	.file	"pair-significance.c"
	.globl	low_word_u64                    # -- Begin function low_word_u64
	.p2align	2
	.type	low_word_u64,@function
	.set	nomicromips
	.set	nomips16
	.ent	low_word_u64
low_word_u64:                           # @low_word_u64
	.frame	$sp,0,$ra
	.mask 	0x00000000,0
	.fmask	0x00000000,0
	.set	noreorder
	.set	nomacro
	.set	noat
# %bb.0:
	jr	$ra
	move	$2, $5
	.set	at
	.set	macro
	.set	reorder
	.end	low_word_u64
$func_end0:
	.size	low_word_u64, $func_end0-low_word_u64
                                        # -- End function
	.globl	high_word_u64                   # -- Begin function high_word_u64
	.p2align	2
	.type	high_word_u64,@function
	.set	nomicromips
	.set	nomips16
	.ent	high_word_u64
high_word_u64:                          # @high_word_u64
	.frame	$sp,0,$ra
	.mask 	0x00000000,0
	.fmask	0x00000000,0
	.set	noreorder
	.set	nomacro
	.set	noat
# %bb.0:
	jr	$ra
	move	$2, $4
	.set	at
	.set	macro
	.set	reorder
	.end	high_word_u64
$func_end1:
	.size	high_word_u64, $func_end1-high_word_u64
                                        # -- End function
	.globl	low_word_double                 # -- Begin function low_word_double
	.p2align	2
	.type	low_word_double,@function
	.set	nomicromips
	.set	nomips16
	.ent	low_word_double
low_word_double:                        # @low_word_double
	.frame	$sp,0,$ra
	.mask 	0x00000000,0
	.fmask	0x00000000,0
	.set	noreorder
	.set	nomacro
	.set	noat
# %bb.0:
	jr	$ra
	move	$2, $5
	.set	at
	.set	macro
	.set	reorder
	.end	low_word_double
$func_end2:
	.size	low_word_double, $func_end2-low_word_double
                                        # -- End function
	.globl	high_word_double                # -- Begin function high_word_double
	.p2align	2
	.type	high_word_double,@function
	.set	nomicromips
	.set	nomips16
	.ent	high_word_double
high_word_double:                       # @high_word_double
	.frame	$sp,0,$ra
	.mask 	0x00000000,0
	.fmask	0x00000000,0
	.set	noreorder
	.set	nomacro
	.set	noat
# %bb.0:
	jr	$ra
	move	$2, $4
	.set	at
	.set	macro
	.set	reorder
	.end	high_word_double
$func_end3:
	.size	high_word_double, $func_end3-high_word_double
                                        # -- End function
	.globl	return_u64_constant             # -- Begin function return_u64_constant
	.p2align	2
	.type	return_u64_constant,@function
	.set	nomicromips
	.set	nomips16
	.ent	return_u64_constant
return_u64_constant:                    # @return_u64_constant
	.frame	$sp,0,$ra
	.mask 	0x00000000,0
	.fmask	0x00000000,0
	.set	noreorder
	.set	nomacro
	.set	noat
# %bb.0:
	lui	$1, 4386
	ori	$2, $1, 13124
	lui	$1, 21862
	jr	$ra
	ori	$3, $1, 30600
	.set	at
	.set	macro
	.set	reorder
	.end	return_u64_constant
$func_end4:
	.size	return_u64_constant, $func_end4-return_u64_constant
                                        # -- End function
	.globl	return_double_constant          # -- Begin function return_double_constant
	.p2align	2
	.type	return_double_constant,@function
	.set	nomicromips
	.set	nomips16
	.ent	return_double_constant
return_double_constant:                 # @return_double_constant
	.frame	$sp,0,$ra
	.mask 	0x00000000,0
	.fmask	0x00000000,0
	.set	noreorder
	.set	nomacro
	.set	noat
# %bb.0:
	lui	$1, 4386
	ori	$2, $1, 13124
	lui	$1, 21862
	jr	$ra
	ori	$3, $1, 30600
	.set	at
	.set	macro
	.set	reorder
	.end	return_double_constant
$func_end5:
	.size	return_double_constant, $func_end5-return_double_constant
                                        # -- End function
	.ident	"Homebrew clang version 23.1.6"
	.section	".note.GNU-stack","",@progbits
	.addrsig
	.text
