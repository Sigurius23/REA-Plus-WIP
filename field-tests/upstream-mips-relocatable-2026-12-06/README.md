# MIPS ET_REL field qualification

See [the qualification report](../upstream-mips-relocatable-2026-12-06.md).
`fixture-oracles.json` is immutable source evidence. Compiler objects remain in
its owned temporary directory; Git contains source and textual evidence only.
`qualify.mjs` records actual public SDK calls with addresses derived from observed
mappings. `verify_mcp.py` independently checks relocation formulas, full modified
FileBytes hashes and source identity; engine status alone is insufficient.

Reproduce source facts with the already-installed LLVM tools:

```sh
python3 build_fixtures.py --keep-binaries
python3 verify_producer.py
```

A newly generated draft needs exact-digest review before freezing. Never replace
an existing frozen receipt or previous output directory. Runtime/source freezes,
plans, complete replies, final comparisons and cleanup lineages are retained.
Original draft/reader naming corrections are preserved as earlier attempts.

No object, external function or app is executed. Ghidra/JDK are operator supplied;
no tooling is installed or upgraded. Original disk bytes and private relocated
memory remain separate observations. Runtime placement, external definitions,
full original prototypes/ISA and broader Arc behavior remain unverified.
