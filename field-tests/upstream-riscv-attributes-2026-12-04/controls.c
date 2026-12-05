/* Inert source-owned ABI controls, never executed by this qualification.
 * No library helpers, host calls, startup or device state is required.
 * Integer overflow is deliberately unsigned and therefore modulo 2^64.
 */
typedef unsigned int u32;
typedef unsigned long long u64;

__attribute__((noinline)) u32 return42(void) { return 42; }

#if __riscv_xlen == 32
__attribute__((noinline)) u64 return_u64_constant(void) {
  return 0x1122334455667788ULL;
}
#endif

__attribute__((noinline)) u64 add_u64(u64 left, u64 right) {
  return left + right;
}

__attribute__((noinline)) u64 memory_add_u64(u64 *pointer, u64 amount) {
  u64 value = *pointer + amount;
  *pointer = value;
  return value;
}

__attribute__((noinline)) u32 stack_pair(u32 r0, u32 r1, u32 r2, u32 r3,
                                      u32 r4, u32 r5, u32 r6, u32 r7,
                                      u32 first_stack, u32 second_stack) {
  return first_stack + second_stack;
}

__attribute__((noinline)) double choose_double(double left, double right,
                                             int choose_left) {
  return choose_left ? left : right;
}

__attribute__((noinline)) double store_double(double value, double *pointer) {
  *pointer = value;
  return value;
}

#if defined(__riscv_flen) && __riscv_flen >= 64
/* Soft-float describes argument/return registers, not the absence of F/D code. */
__attribute__((noinline)) double add_double(double left, double right) {
  return left + right;
}
#endif
