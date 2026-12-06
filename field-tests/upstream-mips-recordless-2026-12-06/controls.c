/* Source-owned inert integer MIPS controls: compiled, never executed.
 * These original compiler objects declare o32. The recordless carriers explicitly
 * omit that ABI header field; carrier ABI interpretation remains a separate claim.
 * Signed addition/negation observations apply only in the defined source domain.
 */
__attribute__((noinline)) int return42(void) { return 42; }
__attribute__((noinline)) int add3(int value) { return value + 3; }
__attribute__((noinline)) int abs_value(int value) { return value < 0 ? -value : value; }
__attribute__((noinline)) int memory_add7(int *value) { int result = *value + 7; *value = result; return result; }
__attribute__((noinline)) int stack_pair(int a, int b, int c, int d, int e, int f) { return e + f; }
