/* Independently authored inert MIPS ET_REL producer. Compile only; never run.
 * Undefined symbols deliberately remain undefined. No source linking occurs.
 * The assembly controls express standard instruction/relocation patterns, not
 * guessed loader addresses. File bytes and future loaded memory are distinct.
 */
extern int external_step(int value);
extern int external_input;
extern float powf(float base, float exponent);

struct two_words { int first; int second; };
struct two_words rel_shared_values = { 17, 29 };
unsigned char rel_carry_padding[0x8000] = { 1 };
int rel_carry_value = 41;
int rel_multi_hi_value = 53;
int rel_bss[4];
static volatile int rel_local_bias = 7;
static const char rel_local_label[] = "independent-rel-object";

__attribute__((noinline)) int rel_leaf(int value)
{
    return value * 5 + rel_shared_values.first + rel_shared_values.second;
}

__attribute__((noinline)) int rel_far(int value)
{
    return value + rel_carry_value + rel_local_bias + rel_local_label[value & 7];
}

int (*const rel_callbacks[])(int) = { rel_leaf, rel_far, external_step };
int *rel_external_pointer = &external_input;

__attribute__((noinline)) unsigned int rel_pow_bits(int value)
{
    float result = powf(1.5f, 2.5f);
    unsigned int bits;
    /* Character-copy bitcast is legal C and does not violate aliasing rules. */
    __builtin_memcpy(&bits, &result, sizeof bits);
    return bits ^ (unsigned int)value;
}

extern int *rel_multi_hi(void);
extern int rel_shared_lo(void);
extern unsigned char *rel_carry_probe(void);
/* Two HI16 sites precede one LO16 for a target used nowhere else. */
__asm__(".text\n"
        ".set push\n.set noreorder\n"
        ".globl rel_multi_hi\n.type rel_multi_hi,@function\n"
        "rel_multi_hi:\n"
        "lui $2,%hi(rel_multi_hi_value)\n"
        "lui $3,%hi(rel_multi_hi_value)\n"
        "addiu $2,$2,%lo(rel_multi_hi_value)\n"
        "jr $31\n"
        "or $3,$2,$0\n"
        ".size rel_multi_hi,.-rel_multi_hi\n"
        ".globl rel_shared_lo\n.type rel_shared_lo,@function\n"
        "rel_shared_lo:\n"
        "lui $8,%hi(rel_shared_values)\n"
        "lw $2,%lo(rel_shared_values)($8)\n"
        "lw $3,%lo(rel_shared_values+4)($8)\n"
        "jr $31\n"
        "addu $2,$2,$3\n"
        ".size rel_shared_lo,.-rel_shared_lo\n"
        ".globl rel_carry_probe\n.type rel_carry_probe,@function\n"
        "rel_carry_probe:\n"
        "lui $2,%hi(rel_carry_padding+0x8000)\n"
        "addiu $2,$2,%lo(rel_carry_padding+0x8000)\n"
        "jr $31\nnop\n"
        ".size rel_carry_probe,.-rel_carry_probe\n.set pop\n");

__attribute__((noinline)) int rel_entry(int value)
{
    rel_bss[value & 3] = value;
    return rel_leaf(value) + rel_far(value) + external_step(value) +
           external_input + rel_callbacks[value & 1](value) +
           (int)rel_pow_bits(value) + rel_shared_lo();
}
