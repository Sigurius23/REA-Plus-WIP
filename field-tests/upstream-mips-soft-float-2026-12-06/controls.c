/* Source-owned inert MIPS controls: compiled for observation, never executed.
 * No floating arithmetic is used, so soft-float emits no runtime helper calls.
 * Source types are author knowledge. Untyped decompiler inference cannot prove
 * the original float/double signatures or the complete calling convention.
 */
typedef unsigned long long u64;
__attribute__((noinline)) int return42(void) { return 42; }
__attribute__((noinline)) int add3(int value) { return value + 3; }
__attribute__((noinline)) float identity_float(float value) { return value; }
__attribute__((noinline)) double identity_double(double value) { return value; }
__attribute__((noinline)) float choose_float(float left, float right, int which) { return which ? left : right; }
__attribute__((noinline)) float store_float(float *target, float value) { *target = value; return value; }
__attribute__((noinline)) double choose_double(double left, double right, int which) { return which ? left : right; }
__attribute__((noinline)) double store_double(double *target, double value) { *target = value; return value; }
__attribute__((noinline)) u64 add_u64(u64 left, u64 right) { return left + right; }
__attribute__((noinline)) int stack_pair(int a, int b, int c, int d, int e, int f) { return e + f; }
__attribute__((noinline)) double double_after_one_int(int tag, double value) { return value; }
__attribute__((noinline)) double double_after_three_ints(int a, int b, int c, double value) { return value; }
