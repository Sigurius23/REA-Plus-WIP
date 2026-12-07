/* Original oracle: compile only. No linking, loading or execution. */
int debuglink_oracle(int value) { return value * 3 + 7; }
__asm__(".pushsection .note.gnu.build-id,\"a\",@note\n"
        ".balign 4\n.long 4\n.long 20\n.long 3\n.asciz \"GNU\"\n"
        ".byte 1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20\n"
        ".balign 4\n.popsection\n");
