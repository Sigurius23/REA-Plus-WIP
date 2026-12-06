typedef unsigned int u32;
typedef unsigned long long u64;
_Static_assert(sizeof(u32)==4 && sizeof(u64)==8 && sizeof(float)==4 && sizeof(double)==8,"ABI widths");
u32 low_word_u64(u64 value) { return (u32)value; }
u32 high_word_u64(u64 value) { return (u32)(value >> 32); }
u32 low_word_double(double value) { union { double d; u64 u; } bits = {.d=value}; return (u32)bits.u; }
u32 high_word_double(double value) { union { double d; u64 u; } bits = {.d=value}; return (u32)(bits.u >> 32); }
u64 return_u64_constant(void) { return 0x1122334455667788ULL; }
double return_double_constant(void) { union { double d; u64 u; } bits = {.u=0x1122334455667788ULL}; return bits.d; }
