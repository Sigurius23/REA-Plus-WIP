/* Owned inert controls. Compiled and statically analyzed, never executed.
 * Signed arithmetic excludes C overflow. Floating-point source types are an
 * oracle, not recovered prototypes or proof of hardware/runtime behavior. */
__attribute__((noinline)) int return42(void) { return 42; }
__attribute__((noinline)) int add3(int value) { return value + 3; }
__attribute__((noinline)) int abs_value(int value) { return value < 0 ? -value : value; }
__attribute__((noinline)) int memory_add7(int *value) { int result = *value + 7; *value = result; return result; }
__attribute__((noinline)) int stack_pair(int a, int b, int c, int d, int e, int f) { return e + f; }
__attribute__((noinline)) double add_double(double a, double b) { return a + b; }
/* LLVM23.1.6's MIPS-I backend fails instruction selection for this store.
 * Its conditional also emits ldc1, rejected by the MIPS-I assembler. Preserve
 * both failures and qualify those controls only on MIPS32. */
#ifndef _MIPS_ARCH_MIPS1
__attribute__((noinline)) double choose_double(int select, double a, double b) { return select ? a : b; }
__attribute__((noinline)) void store_double(double *target, double value) { *target = value; }
#endif
