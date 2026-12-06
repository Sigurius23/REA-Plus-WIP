/* Source-owned inert MIPS controls. This file is compiled, never executed. */
typedef unsigned long long u64;
__attribute__((noinline)) int return42(void) { return 42; }
__attribute__((noinline)) int add3(int value) { return value + 3; }
__attribute__((noinline)) int abs_value(int value) { return value < 0 ? -value : value; }
__attribute__((noinline)) int memory_add7(int *value) { int result = *value + 7; *value = result; return result; }
__attribute__((noinline)) u64 add_u64(u64 left, u64 right) { return left + right; }
__attribute__((noinline)) int stack_pair(int a, int b, int c, int d, int e, int f) { return e + f; }
__attribute__((noinline)) double choose_double(double left, double right, int which) { return which ? left : right; }
__attribute__((noinline)) double store_double(double *target, double value) { *target = value; return value; }
#if !defined(__mips_soft_float)
__attribute__((noinline)) double add_double(double left, double right) { return left + right; }
#endif
