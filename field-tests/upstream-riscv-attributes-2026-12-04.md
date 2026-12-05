# RISC-V attributes and private RV32 ILP32 qualification

Study started 2026-12-04; qualification continued 2026-12-05. This extends item
62's bounded RISC-V profile with lossless attribute-source inspection and an
independently tested RV32 soft-float analysis convention. It does not complete
upstream parity, all RISC-V modes or the saved Arc investigation.

## Implementation and source identity

The resolver inspects typed `SHT_RISCV_ATTRIBUTES` and deprecated
`PT_RISCV_ATTRIBUTES` through its owned stable-file descriptor before the final
whole-file stability check. ELF32/ELF64, both byte orders and extended section-zero
numbering are covered independently of provider admission. Sources retain
origin, range, available-prefix digest, raw bytes or explicit source-range
capture, raw ULEB/NTBS encodings, duplicates and conflicts. UInt64 values are
exact decimal strings; larger ULEB encodings remain opaque bytes. Unknown vendors,
scopes and format versions are never guessed. Framing coverage is distinct
from complete ISA interpretation and provider compatibility.

Allocation accounts for source buffers, hex, JSON and decoded records before
retention. The default 10 MiB representation capacity follows the supported
stdio frame capacity, not a format maximum. Exhausted capacity preserves partial
coverage and source ranges/digests; it never establishes absence. An uninspected
header-only result remains distinct from an examined source with no attributes.

The new RV32 LE ET_EXEC flags0/1 lane pins `RISCV:LE:32:REA-ilp32` / `rea-ilp32`.
An owned data-only module copies four exact Ghidra12.1.4 resource extents after
source hash and descriptor/path stability checks. Its generated definitions and
source identities enter the profile commitment. The JVM receives the private
module path as one argument; installed files remain unchanged. No new JAR,
external language download or target execution is involved. Windows and other Ghidra
versions/resources require qualification rather than silent reuse. Native runs
here use macOS; Linux was not separately exercised in this study.
Stock RV32/RV64 double-float language/compiler pins remain unchanged.

## Independent controls and public observations

The immutable [producer receipt](upstream-riscv-attributes-2026-12-04/fixture-oracles.json)
has SHA-256 `974b5131e4ce00490a4a451c201c4c55c8bd9ad5d94f2b682ee9ab0159caed37`:
43 inert ELF carriers, 229,028 bytes and 389 function-slice readbacks. LLVM23.1.6
compiles five C/assembly variants: RV32 ILP32, compressed ILP32, F/D ISA with
ILP32 ABI, RV32 ILP32D and RV64 LP64D. Carriers wrap relocation-free compiler
objects; they are not source-linked executables. Metadata controls cover wide
values, optional/mandatory unknown tags, opaque foreign vendors/scopes, duplicate
and aliased section/program sources, conflicts, incomplete tables and malformed
lengths/strings/ULEBs. No target, emulator, board or device runs.

The final public MCP plan is `matrix-attempt04.plan.json`, using frozen runtime
`rea-local/.cache/upstream-riscv-attributes-runtime-2026-12-05-attempt02`
(1,976 files; parent `7898fcba92816e2caf3043a693eab5ab5a620d38`). It completes
186 calls: 160 successes, 26 expected refusals and 124 Evidence records across
17 admitted fixtures. The SDK's converted advertised schemas, named contracts,
text/structured correspondence and Evidence parsing are checked on actual replies.
The independent verifier compares raw attribute bytes/values/offsets and table
coverage, all instruction addresses/widths/function extents, authored direct-call
targets, complete text bytes/file offsets, profile bindings and 23 source-scoped
pseudocode controls. All 43 source files retain their original digests.

The public snapshot contains 23 Evidence records and **one actual primitive
cache entry** (zero workflow entries). Its explicit observed-document query
replays successfully with the snapshot marker, preserving complete raw and
normalized results, subject, operation, locations and profile identity. This is
not a packed-Program checkpoint or a claim that every omitted-document query is
cached. The final MCP owned-process lineage is verified empty.

`softfloat-proof/attempt05` independently observes compiler storage using separate
ProgramDB contexts for private and stock models. The private model places doubles
and int64 in integer pairs `a0/a1`, `a2/a3`, and an argument after eight integer
arguments at `Stack[0x0]:8`; stock floating arguments use `fa0/fa1`. Its prototype
name is `__stdcall`. This proves the selected model's measured layouts, not full
original ABI recovery or automatic prototype inference.

The real CLI check completes 38 calls: 12 complete Evidence records equal MCP
byte-for-byte as JSON, and all 26 typed refusals retain every shared error field
and complete raw attribute diagnostics. The CLI owned-process lineage is verified
empty. The final corpus and all historical source files remain unchanged.

Historical regressions preserve eight complete RISC-V raw/normalized observations,
28 whole PowerPC Evidence records and 15 whole DOL Evidence records. RISC-V changes
only its newly measured attribute inspection, the exact corresponding limitation
replacement and dependent profile/Evidence digests. Arc retains all 2,518 raw and
normalized reducer instructions. Its only changes are the measured checkpoint
source from cold to hit and dependent digests; the packed source hash is verified
on disk. Bridge, checkpoint key/base profile, other Evidence fields and target
identity remain unchanged. Arc was analyzed as a saved file, never launched.
All final native regression lineages are verified empty.

236 selected source/boundary tests pass across 18 files, with one Windows-only
skip. Type/lint, docs, touched-source format, knip, architecture guards (1,653
source files) and discovery (all 1,027 test files exactly once) pass. Six
package-verifier recording-port controls preserve primary failures, cleanup
ownership and audit failures; they are distinct from the installed-package gate.
The current shipping runtime matches all 1,976 frozen runtime files byte-for-byte.
The broad `check:pr` suite was not run; relevant checks are named explicitly.

The installed-package gate passes: 209 tools, six prompts, complete workspace
cleanup and a verified empty owned lineage. Its full report is `package-gate.json`.
The final `snapshot-manifest.json` seals UTF-8 source changes, documentation and
all retained captures; compiled targets, private databases, frozen runtime caches
and unrelated local research files are excluded from Git.

## Confirmed problems and fixes

- Foreign vendor bytes were initially parsed using RISC-V scope framing. The
  owning parser now leaves their bodies wholly opaque with exact source ranges.
  A foreign body deliberately invalid as scope framing verifies this distinction.
- A writable private `.sla` made Ghidra consider missing private Sleigh sources
  stale and attempt compilation. The pinned decoder is created mode0400, which
  selects the installed engine's compiled-resource loading path. Source identity
  remains verified; no installed resource is changed.
- `mcp-matrix-attempt02` reached a partial section table for which Ghidra12.1.4
  threw `ArithmeticException: / by zero` in `ElfSymbolTable` before bridge
  startup, despite process exit0. The private RV32 lane now requires fully
  examined ELF header tables and returns a typed refusal with the captured
  metadata. Both partial-table controls are refused; unchanged retries cannot
  repair this loader case. Generic parsing and prior stock double-float/MIPS
  admission are not tightened. The original source oracle is unchanged; the
  separate `provider-policy-expectations.json` records this measured refinement
  from 19/24 initial policy expectations to 17/26 qualified expectations.

Earlier proof attempts retain failures caused by unavailable private Sleigh
sources, a void-storage recorder null assumption and comparing compiler storage
against the wrong Program context. Attempt01 lost its detailed subprocess log
before cleanup; later attempts retain it. MCP attempt01 used a guessed document
basename and was correctly refused; later plans select `list_documents` output.
Attempt03 and the initial broad boundary suite lacked sandbox socket/process
permissions; qualified runs use the required local execution access. Their
failed/unavailable lineage captures are retained and are not represented as
verified empty. Independent verifier corrections distinguish canonical framing
width from an absent table's zero `e_*entsize`, unknown-scope opaque data from an
empty decoded list, and malformed captures from successfully parsed layouts.
None changes or rewrites the immutable source receipt.

## Explicit residuals

Automatic return-type inference yields `void` in 19 captured pseudocode
observations across integer/double controls, sometimes dropping pure arithmetic
for wide-integer returns. Original
provider text equals normalized text, and complete machine instructions remain
available; no REA+ projection defect is established. Source labels and provided
prototype layouts do not establish recovered original application types. Narrow
arguments, aggregates, variadics and complete original ABI recovery are unqualified.

Versioned architecture strings support selected XLEN/base/ABI conflict checks;
complete extension versions, ordering/dependencies, mapping-symbol overrides and
p-code coverage remain unknown. RV64 soft-float, single/quad float, alternate
endianness, relocatable/shared images, embedded/TSO modes and hardware behavior
remain separate work. `ET_EXEC` does not establish static linkage;
`PT_INTERP`/dynamic dependencies remain uninspected for admission. ELF load-image
observations retain an unsupported verification status instead of inheriting raw
or DOS mapping attestations. No claim of full application or Arc recovery follows.

Primary references: [RISC-V ELF psABI](https://riscv-non-isa.github.io/riscv-elf-psabi-doc/)
and the locally installed Ghidra12.1.4 source archives for module discovery,
Sleigh loading and compiler storage. The production implementation is independent.
