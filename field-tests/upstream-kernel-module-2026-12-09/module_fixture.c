/* Inert representation fixture, not a Linux-built or loadable kernel module. */
__attribute__((section(".modinfo"), used, aligned(1)))
static const char metadata[] = "license=GPL\0depends=alpha,beta\0alias=first\0alias=second\0vermagic=fixture only\0";
struct classic_version { unsigned long crc; char name[64 - sizeof(unsigned long)]; };
__attribute__((section("__versions"), used))
static const struct classic_version versions[] = {
  { 0x12345678UL, "module_layout" }, { 0x89abcdefUL, "fixture_symbol" }
};
__attribute__((section(".gnu.linkonce.this_module"), used))
static const char opaque_module[16] = { 1, 2, 3 };
__attribute__((section("__ksymtab_fixture"), used))
static const char opaque_export[12] = { 4, 5, 6 };
__attribute__((section(".init.text"), noinline)) int fixture_init(int x) { return x + 7; }
__attribute__((section(".exit.text"), noinline)) int fixture_exit(int x) { return x - 3; }
