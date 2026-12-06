# GNU-backed MIPS declarations and encoded ELF source qualification

2026-12-05, item 62 partial and confirmed defect 76. This block adds typed GNU
MIPS attribute evidence and a bounded recordless hard-float lane, while fixing
compressed-section interpretation in the existing MIPS and RISC-V readers.
It does not complete the remaining upstream integration or Arc investigation.

## Implementation

`SHT_GNU_ATTRIBUTES` sources retain exact flags, offsets, byte encodings,
available-prefix digests, unknowns, duplicates and measured table/source/capacity
coverage. Shared domain framing and application file traversal now own the
common ELF attribute format; RISC-V and GNU retain separate tag/value semantics.
GNU `Tag_compatibility` is compound ULEB plus NTBS. GNU comprehension is not
inferred from RISC-V's mandatory-tag rule. Values within uint64 have exact
decimal strings; larger encodings remain raw bytes. Foreign vendors, scopes and
formats stay opaque. Allocation accounts for buffers, hex, decoded records and
serialization before retention; the default 10 MiB capacity is a receive-frame
resource boundary, not a format maximum.

The new Ghidra lane requires ELF32 LE/BE ET_EXEC, explicit o32/MIPS32r2,
NOREORDER set or clear, completely examined declaration tables, an inspected
absence of modern ABI flags, and explicit GNU FP1 or FP5. The endian-matched
`MIPS:{LE|BE}:32:default` / `default` pin is an analysis convention, committed
and checked with raw declarations and `mips_abi_basis`. GNU FPXX does not declare
actual FPR width; the chosen paired-register model does not assert hardware
state. Caller language overrides, extensions, selected projects and packed-
Program checkpoints remain outside this new lane. Result snapshots are separate.
Existing modern-record carved-MIPS admission and its partial-table limitations
remain supported. Missing/any GNU FP values do not supply a default ABI.

The upstream unspecified-ABI inferred-o32 fallback is deliberately not copied
into this explicit-declaration lane. MIPS1/r1, soft-float, PIC/CPIC/XGOT,
relocatable/shared/MIPS16 images, other ABI/register modes, ISA extensions,
vector ABI and complete original prototype recovery remain separate work.
GNU/modern declaration differences and opaque compatibility arrangements are
retained and refused where the combination is unqualified.

## Confirmed compression defect 76

The existing fixed MIPS ABI reader ignored section `SHF_COMPRESSED`, so an
encoded declaration whose physical bytes looked like a valid 24-byte ABI record
could establish decoded facts. A valid PT alias did not repair that declaration.
The RISC-V attribute reader had the same producing defect. Independent frozen-
runtime controls reproduce eight compressed-SHT cases; six were provider-admitted
(the RISC-V BE cases were already refused for byte order). Twelve ordinary/PT-
flag controls distinguish section compression from unrelated `p_flags`.

The common source owner now retains physical encoded bytes, flags, ranges and
hashes with unavailable interpretation; it invents no vendors or attributes.
The fixed modern MIPS reader explicitly refuses with section/header/payload
coordinates, including when a PT record exists. It never silently skips the
encoded source or interprets its bytes as a plain ABI record. Qualified
decompression remains outside this block. Carved partial tables are not subject
to a blanket new refusal.

The [independent review](upstream-mips-legacy-2026-12-05/policy-review/README.md)
pins installed source archive hashes and line references. Its before/after
20-case reader proof passes, with a separate real-descriptor boundary suite.
The public encoding plan completes 29 MCP calls over 20 inert metadata fixtures:
nine admissions and 11 refusals, including the existing RISC-V byte-order
boundary. Encoded RISC source facts survive the actual public refusal envelope.
This admission plan makes no deep-code or execution claim.

## Independent controls and public qualification

The immutable [receipt](upstream-mips-legacy-2026-12-05/fixture-oracles.json)
SHA-256 is `ddb9e979451faaa2c9e9920878f5e14cf00c0929ed1d0ea491347fc833f45adb`:
63 carriers / 977,913 bytes, 16 admissions / 47 refusals, 693 independent function-
slice readbacks and 51 GNU source ranges. LLVM23.1.6 compiles both byte orders of
r2 hard/FPXX/soft and r1 hard controls. The assembler lacks `.gnu_attribute`, so
GNU metadata are explicitly authored by an independent serializer. Carriers
wrap relocation-free objects; they are not source-linked executables. Original
compiler assembly and object bytes remain in the receipt. Removing `.ent/.end`
metadata before reassembly eliminates `.pdr` relocations while preserving every
C `.text` byte exactly. The authored local BGEZAL/BAL call is independently
checked for target, PC+8 return, NOP delay slot and frame-restore delay slot.
No target, emulator, device or application is executed.

Frozen runtime: `rea-local/.cache/upstream-mips-legacy-runtime-2026-12-05-attempt01`,
1,980 files, parent `f89cfb6eb8f6c92bd3448b5a3efe07d07754b35a`.
`matrix-attempt02.plan.json` completes 312 real MCP calls: 264 successes,
230 Evidence records and 48 expected refusals (47 input-admission refusals plus
one observed missing-function query). The SDK's converted advertised schemas,
named contracts, text/structured correspondence and Evidence parsing are checked
on actual responses. Independent comparisons cover source identities, all GNU
encodings/offsets including compound values, ABI/profile bindings, instruction
addresses/lengths/extents, direct branch targets, loaded source identity,
original code bytes/file offsets and 48 source-scoped pseudocode controls.
The branchless absolute-value expression is checked as a sign-mask arithmetic
form; C INT_MIN and other source undefined behavior are not runtime claims.

The real CLI completes 60 calls: 12 whole Evidence pairs equal MCP, plus all 48
complete shared error/diagnostic pairs. The public snapshot contains 29 Evidence,
one actual primitive-cache entry and zero workflow entries. Explicit observed-
document replay preserves the complete result, profile, subject and operation
with the snapshot marker. All final native qualification lineages are empty.

The first matrix incorrectly assumed an admitted stripped entry would be a
recovered procedure. Ghidra imports its source bytes and Listing instructions
but reports an empty function inventory and `procedure:null`; its segment
observation also reports executable=false. Independent ELF load-image attestation
remains unsupported. The revised plan preserves that missing-function refusal
and checks exact `jr ra` / constant42 delay-slot instruction facts without
inventing or adding a CFG. The exploratory six-call probe and first failed
matrix remain retained with verified empty cleanup lineages.

Automatic return/type inference remains incomplete: 28 captured pseudocode
observations infer void, and some stack/undefined8 parameters remain untyped.
Original provider text equals normalized text, and all machine instructions
remain available. This is not established as an REA+ projection defect or
complete original ABI/prototype recovery.

## Regression and release checks

The previous ordinary RISC-V reader remains byte-identical across 43 immutable
controls at two capacities: 86 whole Result JSON comparisons including property
order, charges, errors and limitations. Temporary originals were removed during
space recovery, so exact source bytes are rematerialized from immutable hex and
verified by SHA. Public regressions use new owned paths; old path identity and
whole historical Evidence IDs are not claimed. Source hashes and all comparison
boundaries remain explicit in `historical-fixture-materialization.json`.

220 focused tests pass across 17 files. Type/lint, docs, knip, architecture guards
(1,657 source files) and discovery (all 1,030 test files exactly once) pass. Initial
configuration-message wording lost the old RISC-V/PowerPC labels; their original
messages are restored and the new MIPS wording is scoped separately. Six package-
verifier recording-port controls preserve primary errors, cleanup and audits;
they are distinct from an installed-package run. The shipping runtime matches
all 1,980 frozen files. Full `check:pr` was not run.

The historical public regression compares 124 RISC-V Evidence records plus 26
refusals, 28 PowerPC Evidence records, 15 DOL Evidence records plus its unchanged
BSS refusal, and one complete Arc reducer observation. All complete raw and
normalized results match. Other fixture Evidence fields match after only the
explicit rematerialized subject path and dependent Evidence ID; RISC-V profiles,
limitation text and resource charges are unchanged. Arc retains all 2,518
instructions with its original saved source path. Its measured checkpoint source
changes hit-to-cold after cache removal, with only dependent profile/Evidence
digests changing; base profile/key/bridge and all other fields match.

The installed-package gate passes: 209 tools, six prompts, complete disposable
workspace cleanup and an empty verified owned lineage. Its full report is
`package-gate.json`. The final snapshot manifest seals UTF-8 code, documentation
and retained captures; compiled targets, private databases, runtime caches and
unrelated local research files remain outside Git.

Primary references: [GNU Object Attributes](https://sourceware.org/binutils/docs/as/GNU-Object-Attributes.html),
[MIPS FP ABI variants](https://sourceware.org/binutils/docs/as/MIPS-FP-ABI-Variants.html),
and installed Ghidra12.1.4 source archives recorded in the source audit. The
implementation and byte oracles are independent; source labels are fixture
labels, not recovered application identities.
