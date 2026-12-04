# Explicit DOL section/BSS qualification — 2026-12-04

The bounded DOL integration is complete and independently qualified through
local Ghidra 12.1.4, both public adapters and the installed-package gate. The
overall upstream integration and Arc investigation remain open.

## Result and boundary

`open_binary` accepts explicit `format: "gamecube-dol"`; the CLI uses
`--target-format gamecube-dol`. There is no magic or filename detection. The
complete 256-byte header, including unused declarations and reserved bytes,
is preserved. The header owns seven text/eleven data slot coordinates and the
entry. Optional matching caller entry spelling and omission remain distinct
in target, profile, Evidence and snapshot identity.

The initial lane uses stock `PowerPC:BE:32:default` / compiler `default`, cached
MEM1 `0x80000000..0x81800000`, disjoint file/load ranges and aligned text/entry.
Whole-file size is bounded by the initial 32-bit BinaryLoader extent. These are
qualified static-import restrictions, not a universal DOL bootloader grammar.
The private pre-script verifies its bounded canonical plan against the actual
imported header before replacing the initial whole-file mapping. It maps only
declared sections; BSS minus initialized data becomes exact uninitialized gaps.
Text r-x and data/BSS rw- permissions are analysis conventions, not hardware
protection declarations. No zero-filled runtime BSS or target execution is claimed.

Independent attestation streams whole-file, header and section hashes from the
owned immutable snapshot in one bounded-memory pass. Nonmonotonic source-slot
order is retained. It compares all section mappings, permissions, source offsets,
exact BSS gaps and header entry, retaining measured mismatch evidence.
Legacy observations may omit permission fields; DOL verification requires them.
The profile advances general mapping observations from v2 to permissions-v3;
ARM's existing TMode variant advances to permissions-v4. Historical Evidence
remains readable. New identities deliberately record the changed observation policy.

Existing projects, packed checkpoints, language overrides (including matching
ones), NativeAOT extensions, Windows imports and other providers remain outside
DOL qualification. Optional source seeds are separate caller commitments.

## Independent evidence

The [producer](upstream-dol-2026-12-04/README.md) imports no production parser,
admission, loader or attestor. It wraps previously independently assembled LLVM
PowerPC instructions in independently serialized/read-back DOL carriers. It
retains complete hex and source hashes; executable binaries stay in an owned
temporary directory. No source-linked DOL, console boot or hardware run is claimed.
The receipt SHA-256 is
`a13d48b8cdb34b2a4e4d7c7fbe05e0bb45133fac70f6e7e40d892a5fa38060ae`.

Final frozen-runtime runs:

| Qualification                                                                    | Observed result                                                                                           |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Ten positive layouts and 22 negative controls                                    | 242 MCP calls: 212 successful / 30 expected refusals; 192 Evidence records                                |
| Entry aliases, no automatic detection, provider refusals and snapshot round-trip | 17 calls: nine successful / eight refusals; three Evidence records                                        |
| Separately seeded all-slot layout                                                | 29 successful calls; 13 source functions / 26 instruction and pseudocode records plus load-image Evidence |
| Total DOL runs above                                                             | 288 calls; 222 Evidence records; 38 expected refusals                                                     |
| Public CLI/MCP                                                                   | 32 calls: ten complete Evidence pairs equal; 22 typed refusals equal                                      |
| Source/boundary checks                                                           | 221 passed / one Windows-only skip across 20 files                                                        |
| Historical processor observations                                                | Eight RISC-V and 28 PowerPC complete raw/normalized observations preserved                                |
| Offline Arc reducer                                                              | Complete raw/normalized 2,518-instruction observation preserved                                           |

Layouts cover every physical slot, all twelve BSS gaps, fully covered/clipped
BSS, zero-size BSS with retained garbage address, unaligned data, nonmonotonic
file offsets, header-looking unused bytes, tail entry and both MEM1 boundaries.
Every used section's exact bytes and first/last original file offsets were
checked; unbacked BSS offsets were refused. All 32 source files retain their
original whole-file hashes. Named contracts and actual SDK-converted schemas
validated the public calls. Every completed final native run had a verified
empty owned process lineage.

The public snapshot retains 15 Evidence records with complete DOL identity;
its provider/workflow cache entry counts are zero, so this is evidence
round-tripping rather than a public cache-hit claim. A separate application
boundary test records and replays a real cache entry and rejects entry alias
or omission changes despite the same physical digest.

The [historical comparison](upstream-dol-2026-12-04/regression-verification.json)
compares complete Evidence after removing only named provenance differences:
the permission policy and dependent profile/Evidence digests; Arc additionally
has the measured bridge digest, dependent checkpoint key/base digest and
captured checkpoint source. Whole historical Evidence equality is not claimed.

## Findings and corrections

The new serialized binding initially used TypeScript interfaces/readonly arrays
that did not satisfy the shared JSON evidence type. JSON-compatible aliases and
owned schema parsing fix the representation at its source. Other adapters now
refuse explicit DOL before the broader PowerPC ELF diagnostic. The new Java
pre-script is included in both package files and packed-bridge verification.

Adding complete DOL identity increases nested Evidence schema size. The existing
compact advertisement correctly reduces additional tools within its fixed
provider budget; canonical validation remains strict. Two obsolete assertions
that pinned the old reduction set/nested presentation were corrected by removing
the redundant exact-name inventory and retaining explicit shallow-type checks.
The expanded SDK/schema, malformed-input and canonical server validation checks pass.
An unused pre-existing `RawOnlyArchitecture` alias detected by knip was removed;
all 1,972 emitted runtime/package files still match the tested frozen runtime.

A development MCP plan used `provider` rather than `provider_id` and was rejected
by the advertised schema before import. An inherited RISC-V close step attempted
to write an existing historical snapshot and was correctly refused without
overwriting it. Fresh-output reruns pass; original failed captures and their
empty cleanup lineages remain recorded. Neither was a product failure.

Generic PowerPC typing remains an explicit boundary: DOL has no symbol table
or original C prototypes. The caller and double-store routine can decompile as
void despite preserved R3/F1 instruction behavior. The [prototype boundary receipt](upstream-dol-2026-12-04/prototype-boundary.json)
checks that raw provider text equals normalized text; no REA+ projection defect is established. Source-oracle labels
are not recovered original names. Original ABI, small-data anchors, Gekko/paired
single, e500/SPE, Wii MEM2, uncached aliases, device I/O and boot/runtime semantics
remain unqualified.

## Reproduction and release checks

Final runtime:
`rea-local/.cache/upstream-dol-runtime-2026-12-04-attempt02`, based on source
parent `4376841b8268fd9748ad72d1c80a04f39c9f02f5`.
The [manifest](upstream-dol-2026-12-04/runtime-manifest.json) commits all files;
the [shipping comparison](upstream-dol-2026-12-04/shipping-runtime-comparison.json)
checks the current emitted runtime byte-for-byte. Earlier attempts remain
separate. No compiled target, provider database, runtime cache or binary fixture
is committed.

Build, type/lint, generated documentation, formatting, architecture guards,
unused-code analysis and test discovery pass. Discovery finds all 1,023 tests
exactly once; the complete check:pr suite was not run. The installed-package gate passes: 209 tools, six prompts, complete workspace
cleanup and a verified empty owned process lineage. Packed-bridge verification
includes the DOL pre-script.

The final plans, independent verifier, complete text/structured replies,
raw/normalized Evidence, CLI results, snapshots and process-lineage receipts
are retained under `upstream-dol-2026-12-04/`. The final snapshot manifest seals
this report, source changes and UTF-8 qualification artifacts before staging.
