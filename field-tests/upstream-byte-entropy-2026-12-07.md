# Byte-entropy integration and Arc qualification — 2026-12-07

Item62 now includes `inspect_byte_entropy` and CLI `inspect-byte-entropy`.
The frozen upstream reference's numerical/window semantics are integrated into
the existing local Evidence, regular-file ownership, retention and CLI/MCP flows.
No external tool, target execution, extraction, account, profile or service is
needed. Distribution measurements are derived evidence; encryption, compression,
file format and actual app behavior are not inferred from them.

The complete stable file supplies SHA-256 and file entropy, even for an empty or
short offset/length window. Reporting blocks start at the selected offset.
Reads are bounded to64KiB, short physical reads are filled, final blocks preserve
their real lengths and an EOF probe rejects growth/unreported bytes. Rounded
four-decimal Shannon values classify adjacent high>=7.2 / low<=1.0 runs.
Intermediate blocks break runs. Source path spelling and explicit selectors
remain retained; caller-selected symlinks are followed and descriptor/path
stability is verified before completed Evidence is published.

The upstream fixed32768-row cap becomes caller `max_blocks` / CLI `--max-blocks`
with the same default. This is a retained-memory/output budget, not a byte-format
maximum. It is checked before reading/allocating the block series. A refusal
names the knobs to change and makes unchanged-limit failure explicit. Increasing
it does not increase MCP transport capacity or reduce full-file work. Numeric
block-size enum values survive advertised JSON Schema conversion; a refinement
alone would not describe that input boundary to clients.

Summary retains the entire parent, returning file/window statistics, counts and
the ten longest runs (length descending, offset ascending). Top-ten selection
holds at most11 references instead of copying/sorting the whole series. Existing
retained and portable inline views work; unsupported facets are explicit errors.
CLI summary requires a new Evidence bundle output and preserves the same full
parent. Full series are available through existing bundle get/export workflows.
See [the user guide](../rea-local/docs/byte-entropy.md).

## Independent source and public checks

The frozen main receipt SHA256 is
`c3e0fed8d0f372cc1a6150f575d2479e9a6a820814321f8851d0fbee190e1931`.
Nine inert byte files supply18 cases (15 accepts/three refusals). A64-digit Decimal
count-log producer and separate floating probability-sum reader independently
verify33863 selected block ranges, all hashes and analytic0/1/4/8-bit controls.
Nonaligned windows cross physical reads; short tails, zero windows/EOF, Unicode
paths, whole-file versus window statistics and rounding-sensitive thresholds
are explicit. The same8388864-byte file refuses32769 rows under the default
budget and admits them when the caller raises max_blocks to32769. The original
receipt is unchanged; source scripts and independent readback remain retained.

The actual SDK validates named contracts, advertised input/output schemas,
text/structured parity and parsed Evidence.28 calls complete:19 successes and
nine expected schema/path/view/range/budget refusals. Independent public checks
compare all15 full numerical reports and33863 block rows. The large case starts
with summary, then verifies its whole replay and full32769-row retained parent
by the observed Evidence ID. Whole get/export bundles match with17 records.
Inline threshold summary matches its independently checked full parent.

CLI19calls preserve15 whole parent Evidence records, all three complete shared
typed errors, and one whole inline-summary Evidence record with a portable
parent equal to MCP. All original byte files remain unchanged.50 focused tests
across four files pass, including14 actual filesystem boundary cases and existing
view/devicetree/layout consumers.

## Problems found and fixed

Before publication, independent review found a late-cancellation gap after final
stat/close awaits and after successful cleanup retry. The operation completion
owner now checks cancellation, retains qualified completed Evidence as partial
observation and preserves even a non-Error cancellation reason. Native EIO from
an admitted descriptor becomes an output failure instead of invalid input.
Only known path/nonregular errnos get the latter classification. Persistent
close failures retain the exact descriptor owner, completed observation or
primary error and cleanup diagnostics; later work cannot open another source
past unresolved ownership. Permission, replacement, cancellation, short reads,
transient/sticky cleanup and native I/O have deterministic boundary coverage.
These are prepublication integration findings, not claims about an older release.

Initial build errors exposed two assumptions copied from the upstream shape:
optional undefined input values are not local JsonValue parameters, and local
resource kinds use `memory`, not `capacity`. Both were corrected. The unused-code
gate later removed one unused TypeScript-only exported type. Every1986 shipping
runtime file remains byte-identical to the frozen qualification; the exact
source-only follow-up is separately recorded in shipping-runtime-verification.
The original runtime manifest is preserved. One Arc verifier attempt contained
a transcribed digest missing characters; it correctly refused and is retained
beside the corrected complete verification. No source or target bytes were fixed.

## Arc and final delivery

Five offline Arc calls inspect the saved binary before opening Ghidra, read the
existing reducer, export Evidence and close. Independent source readback verifies
all80498448bytes,19653 block rows and47 runs; whole-file entropy is6.732bits/byte.
All top-ten rows match independent ranking of the complete run series. This does
not identify those regions' encoding or explain additional Arc features.
The exact whole reducer Evidence remains unchanged:
`ev_4d4eff0f1c07bb83a4506957bba7c9de748d5e8a7ccf7d12c476e9cf940eed00`,
2518 instructions /10072bytes. Arc is never launched.

The supplemental source receipt SHA is
`dc8035b68157bc7c77832b4385cdc0c4a26a013d034b31cf50f99e9f76d1a4c8`.
Two additional real MCP calls independently verify115 analytic0/8-bit blocks,
24 alternating runs and the top-ten ordering, including equal maxima and a tie
across the cutoff. The complete115-row parent is retained by observed ID.
Main plus supplement total30 MCP calls,16 full numerical reports/33978 rows
across ten sources. The original main receipt is unchanged.

Build, fast, docs, format, unused-code, architecture and test-discovery checks
pass. The installed-package gate passes:210 tools/six prompts, complete owned
workspace cleanup and empty verified lineage. Source parent is
`86c65c2ee2e3cbbbebd170b6a8c11bbc3c0415fb`; frozen runtime is
`rea-local/.cache/upstream-byte-entropy-runtime-2026-12-07-attempt01`.
The snapshot manifest seals changed sources/docs and full UTF-8 captures;
binary fixtures, provider projects and caches remain local. The three intentional
DMG/Rize exclusions and earlier study seals are unchanged.
Native MCP/CLI/Arc lineages are verified empty. The optional full check:pr gate
was not run. Broader native diagnostics, other upstream additions and Arc
persistence/features remain open; the missing GNU MIPS toolchain still prevents
shared-image source-built qualification.
