/* Source-built static analysis controls. Never execute these targets. */
struct rea_session { int count; unsigned mask; };
typedef int (*rea_callback)(int value);
__attribute__((noinline)) int rea_add(int value) { return value + 7; }
__attribute__((noinline)) double rea_scale(double value, int count) {
    return value * count;
}
__attribute__((noinline)) struct rea_session *rea_touch(struct rea_session *session, unsigned mask) {
    session->mask = mask;
    return session;
}
__attribute__((noinline)) int rea_apply(rea_callback callback, int value) { return callback(value); }
