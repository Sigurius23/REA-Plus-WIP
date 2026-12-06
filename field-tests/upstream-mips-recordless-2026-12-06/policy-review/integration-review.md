# Final source review of recordless MIPS dispositions

Read the current implementation on2026-12-06 after the parent addressed the initial review. No JVM or target execution occurred, and no production file was edited by this review. A bounded constructor-only compiled-provider probe described below used inert paths and a fake client factory.

## MIPS policy and identification: resolved

MipsElfMetadata now has optional raw identification facts captured from e_ident bytes7/8 by parseElf. Only the new assumed-o32 branch requires captured EI_OSABI=0 and EI_ABIVERSION=0. Missing/nonzero identification remains refused. The new legacy profile commits both raw values; existing modern hard/soft/explicit-o32 GNU profile parameters retain their prior shape. This resolves the uninspected ABI-version declaration concern without assigning a universal meaning to every nonzero value.

Legacy complete-source admission now also checks GNU inspection.limitations is empty. The existing per-source interpretation, table count and metadata limitation checks remain in force. MIPS-I plus GNU FPXX is specifically refused. Only NOREORDER is qualified in addition to the exact legacy ISA/header shape. No explicit-o32 old-ISA, relocatable, shared, PIC, alternate encoding or partial-coverage lane was added.

## Pinned ELF profile ownership: resolved

The shared ProcessorProfile owner defines all five pinned ELF selection values. ProviderClient requires the derived current header profile when either the current target is a pinned ELF shape or the committed language_selection is one of those values. Thus a legacy commitment cannot bypass comparison by changing the current target to modern hard MIPS or another non-pinned target. Raw header/GNU/identification facts and language/compiler/selection still pass through the same equality check. This resolves the original one-direction legacy commitment concern.

## Confirmed sibling: raw commitment on an ELF target

The current raw guard is still conditional only on target.format=raw-binary. A raw profile uses no language_selection marker, so the new five-value ELF-selection guard does not cover it.

The constructor-boundary counterexample resolves a valid x86_64 raw mapping at base/entry0x1000 with16bytes, then passes that committed profile to createClient with a supported x86_64 ELF target. The client factory is constructed once instead of a refusal client being returned. Both profiles can use x86:LE:64:default with gcc, so language equality alone cannot establish the raw mapping/loader interpretation. The actual probe performs no execute call, starts no native process and reads no target file. Raw admission is obtained from the production admitRawBinary API rather than fabricated invalid metadata.

`probe-raw-replay.mjs` and `raw-replay-probe.json` retain the concrete inputs, observed constructor/native-start counts and module hashes. The probe used the existing compiled runtime. Current source inspection confirmed its raw guard is unchanged and that raw profiles have no language_selection value, so the newly added ELF symmetry does not alter this path. This is a provider-construction counterexample, not a Ghidra session or returned-Evidence reproduction.

Recommendation sent promptly: narrowly apply raw validation when either the current target or committed profile owns the raw interpretation. The parent/unit worker owns any production fix and a regression against current source. No DOL finding is claimed; its similar one-direction condition was observed, but this pass did not establish a same-language supported-target counterexample.

## Scope and remaining verification

The revised legacy policy still needs the coordinator's native public workflow qualification. This review establishes source semantics and the separately bounded raw constructor counterexample only. Initial source pins remain preserved in source-pins.json; disposition-source-pins.json records the later source snapshot read for this review.
