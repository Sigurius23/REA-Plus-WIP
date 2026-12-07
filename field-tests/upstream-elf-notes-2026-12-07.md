# ELF note declarations and shared-reader qualification — 2026-12-07

`inspect_elf_notes` and CLI `inspect-elf-notes` add static, explicit-file ELF note
inspection without an engine or target execution. ELF32/64, both byte orders,
ordinary/extended numbering and exact PT/SHT aliases preserve source identity.
GNU build ID/ABI/gold and Android identification are qualified by exact owner
bytes; Linux i386/x86_64 CORE fields also require a recorded ABI profile.
System V uses an explicit Linux-layout assumption. Other CORE layouts stay opaque.
Caller budgets admit source, occurrences and decoded representation before expansion.

The independently frozen50-source oracle receipt has SHA256
`4a459e78a68ac74c118fa64c137ba119bb834a2efc47f3464062e083354e2579`.
It includes four original Clang objects and inert byte carriers, never linked or
executed. Final public qualification records56 MCP calls:31 source-complete
reports verifying621 occurrence rows,19 source refusals, three advertised-schema
refusals, one relative-path refusal and get/export. All31 retained records match
whole get/export bundles. CLI qualification records51 calls,31 whole Evidence
pairs,19 whole typed-error pairs and one portable complete-parent export.

The initial independent comparison flagged eight12-byte siginfo prefix occurrences.
These are upstream-style expectations, retained unchanged in the frozen oracle.
Linux siginfo_t is128 bytes ([declaration](https://github.com/torvalds/linux/blob/master/include/uapi/asm-generic/siginfo.h));
the parser deliberately leaves short descriptors opaque. The verifier qualifies
that one explicit difference; `oracle-qualification-differences.json` retains it.
`siginfo128-oracle.json` independently authors a complete positive descriptor;
public MCP returns the three signed prefix fields11/-7/4660. No other oracle
field comparison is relaxed. Noncanonical vendor owners, ABI ambiguity and
malformed descriptor shapes preserve raw hashes/ranges and limitations.

The policy review independently reproduces upstream display-owner truncation
and incorrect class-only32-bit PRPSINFO offsets. The new local parser avoids
both; this does not assert an earlier local note capability existed.

Shared producing repairs address native/wrapped EIO classification, completed
inline Evidence lost at late cancellation, exact abort cause, and file-bound
stream destruction conflicting with explicit descriptor ownership. Before/after
constructor-free probes establish mapping/completion differences; eight real
filesystem tests separately exercise actual read/abort/close behavior. The
50 focused tests pass, plus eight devicetree/PE regressions including a public
acceptance workflow. Initial failures and subsequent qualified runs are retained.

The saved Arc regression reads the same2518 instructions /10072 bytes and
whole reducer Evidence remains
`ev_4d4eff0f1c07bb83a4506957bba7c9de748d5e8a7ccf7d12c476e9cf940eed00`.
Arc, its helpers, UI, accounts and services were never launched or accessed.
This is a regression control, not new completion of its broader investigation.

Runtime attempt01 covered the full source corpus, supplemental siginfo, Arc and
installed-package gate (211 tools/six prompts). The only shipping follow-up
changes canonical-owner comparison from a NUL template string to explicit byte
equality, avoiding a composite-key guard false positive. Attempt02 repeats the
entire main MCP/CLI qualification. Original manifests/captures remain separate.
Type/lint, docs, unused-code, architecture, formatting and test-discovery gates
are recorded with the source snapshot. Debug links, dependency/unwind inspection
and broader upstream/Arc work remain open. No missing tool was installed.
