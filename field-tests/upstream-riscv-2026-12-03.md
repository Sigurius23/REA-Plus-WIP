# RISC-V baseline ELF integration, 2026-12-03

Item 62's RV32/RV64 little-endian double-float executable slice is implemented
and qualified. This continues the selective integration of upstream REA at
audited revision `f7849cad3fe3bffb207b4dc30f34394978c20297`; it does not claim
all current upstream changes or the saved Arc investigation are complete.

The source parent is `7d6b43e0783a68fe77d3eb931732764b261f09b1`.
The frozen runtime is
`rea-local/.cache/upstream-riscv-runtime-2026-12-03`, committed by
[its manifest](upstream-riscv-2026-12-03/runtime-manifest.json): 1,966 runtime
files and 18 initial source commitments. Additional documentation and final
study files are committed by the final snapshot manifest. Runtime builds,
compiler outputs and target binaries stay outside Git.

## Resulting behavior

ELF machine 243 is recognized independently of provider admission. The domain
retains ELF class, byte order, type and flags; RISC-V cannot be fabricated as a
generic Mach-O, PE or one of the separately qualified raw CPU profiles.
The Ghidra baseline accepts only RV32/RV64 little-endian ET_EXEC with flags
`0x4` or `0x5`. Soft/single/quad-float, RVE, TSO, other flag bits, big endian,
relocatable and shared images are refused before import.

The profile pins `RISCV:LE:{32|64}:default` and compiler specification `gcc`,
separately from caller language configuration. Profile metadata, support lane,
ISA/linkage unknowns and language/compiler pins are revalidated before client
creation. The launcher applies the effective pin and the authenticated
handshake checks it. Matching as well as conflicting caller overrides are
refused. Checkpoints, existing projects, NativeAOT extension mode and Windows
P0 are outside this initial profile. Hopper, both IDA adapters and radare2
remain closed to unqualified RISC-V imports.

Processor admission now has a shared dispatcher, with Allegrex interpreted
before generic MIPS by its existing owner. The former PSP-named generic routing
export is removed and its consumers updated. Existing MIPS metadata and
qualified partial-declaration behavior are preserved. No Java bridge change
was needed for stock double-float compiler specifications.

See the [user guide](../rea-local/docs/ghidra-riscv.md) and
[independent producer notes](upstream-riscv-2026-12-03/README.md).

## Qualification

- **481 tests pass / one Windows-only skip across 27 selected files.** The
  first run had 450 passes, 31 failures and one skip: local socket/process
  boundaries lacked sandbox authority. Both affected files were rerun with
  that authority; all 46 tests passed. The original log is retained. The
  selection covers header parsing, MIPS/PSP/raw/DOS preservation, fixed
  language pins, profile tampering/configuration drift, provider refusals,
  Evidence/snapshots and lifecycle ownership.
- **139 real public MCP calls: 118 successes and 21 expected refusals.** All
  advertised SDK-converted input/output schemas, named contracts, text versus
  structured projections and complete Evidence are checked. The independent
  verifier checks 101 Evidence records: 28 function pseudocodes, 29 instruction
  lists including replay, 32 selected instruction decodes, four text byte
  reads, four file offsets and four load-image observations. Eighteen metadata
  refusals, two provider refusals and a wrong-source snapshot refusal are
  explicit.
- **14 complete CLI/MCP Evidence pairs and 20 CLI refusals pass.** The first
  CLI run completed all 14 positive pairs, then the verifier incorrectly used
  a nonexistent `open` CLI command for its first negative. It was corrected to
  the documented direct load-image command, and only the 20 negative cases
  were rerun. The earlier failed attempt and its outputs remain intact; 34
  qualified comparisons do not conceal that extra failed verifier invocation.
- **25 snapshot Evidence records roundtrip exactly.** The source/profile
  binding survives reopen; a different physical source is refused without
  replacing the active session. Provider and workflow cache entry counts are
  zero, so this public control does not claim a cached provider-result hit.
- **Arc's complete Evidence is identical.** All 2,518 instructions / 10,072
  bytes, metadata, limitations, profile, checkpoint and Evidence ID match the
  preceding raw-image qualification:
  `ev_bef098e58cf47f87bbd3b97f6528de0b3e39676988ea47f3209505e3b8217d37`.
  Arc was inspected statically from the saved input, without launching it.
- Build, final typecheck/lint, documentation, formatting, discovery of all
  **1,013 test files**, and the installed package gate pass. The package
  exposes **209 tools / six prompts**. Five recorded verifier lineages are
  verified empty. The immediate prior raw qualification is authenticated;
  its 1,964 runtime files and all ten native Java bridge sources are unchanged.
  Earlier historical study suites were not rerun.

[Semantic checks](upstream-riscv-2026-12-03/semantic-verification.json),
[Arc comparison](upstream-riscv-2026-12-03/arc-verification.json),
[history checks](upstream-riscv-2026-12-03/history-verification.json) and
[joined final results](upstream-riscv-2026-12-03/verification.json) retain the
exact counts and provenance. Raw MCP replies, CLI outputs, failed attempts,
gate logs, plans, verification scripts and source/producer receipts are beside
them.

## Producers, storage and remaining limits

LLVM23.1.6 independently assembled four RV32/RV64 double-float controls with
and without compressed instructions. No installed ELF linker was available.
The executable carriers are independently serialized wrappers around
relocation-free objects, preserving code, attributes and rebased symbols;
they are **not source-linked executable conformance**. The seven functions
cover integer return/addition, double addition, integer and double memory
operations, conditional negation and direct calls. Source slices, complete
ELF hex, readelf/objdump output and all 22 fixture readbacks are retained.
Alternate-ABI/shared/BE negatives are candidly metadata controls; the ET_REL
controls are actual LLVM objects. No fixture was executed.

Disk exhaustion interrupted the first continuation even after the already
authorized npm-cache cleanup and disposable build-cache cleanup. A later
read-only inventory found 291 exact duplicate catalog copies across three
old test caches. Replacing those copies with checked APFS copy-on-write clones
retained every path, byte and content hash and recovered about 1.7 GB, allowing
verification to finish. The [clone receipt](upstream-riscv-2026-12-03/cache-clone-receipt.json)
records each source/destination and the observed free-space change.

Only macOS Ghidra12.1.4 was exercised here. ISA attributes and dynamic linkage
remain `not-inspected`; ET_EXEC does not establish static linkage. Generic
decoder mnemonics do not establish complete p-code coverage. ELF load-image
verification truthfully remains unsupported; the verifier checks these owned
fixtures' observed mappings and source slices without broadening that claim.
Runtime values, rounding modes, external calls, actual boards and boot behavior
remain unknown. RISC-V ISA/soft-float, PowerPC/DOL, expanded MIPS and full Arc
persistence/features remain open independent work.
