# PowerPC baseline integration, verified 2026-12-04

Item 62's bounded PowerPC32 big-endian ELF slice is implemented and qualified.
Work began on December 3 and continued December 4. It selectively integrates
the previously audited upstream revision
`f7849cad3fe3bffb207b4dc30f34394978c20297`; it does not claim all current
upstream additions, DOL loading or the saved Arc investigation are complete.

Source parent: `8d8ab4a6033e49840155c3e24271e323f0883d9b`.
Frozen product runtime:
`rea-local/.cache/upstream-powerpc-runtime-2026-12-04`.
[The manifest](upstream-powerpc-2026-12-03/runtime-manifest.json) commits
1,967 runtime files and 17 initial source commitments. The repository package
verifier was repaired after native capture; its current source hash is bound
separately by the six failure controls and final source snapshot. The immutable
runtime's original development-verifier copy remains unchanged. Provider
projects, target binaries, compiler outputs, caches and builds stay outside Git.

## Behavior and fixes

The domain recognizes EM_PPC20 separately from admission and preserves ELF
class, byte order, type and flags. The baseline admits only **ELF32 BE ET_EXEC
with flags zero**, pinning `PowerPC:BE:32:default` / compiler `default`.
ELF64, EM_PPC64=21, LE, embedded/relocation/other flags and shared images are
not admitted. Generic PE, Mach-O and raw CPU profiles do not acquire PowerPC
support. Other adapters and unqualified project/checkpoint/extension/Windows
modes refuse this lane. All caller language overrides are refused, including
matching values.

Shared ELF pinning composition has one effective-language owner for PowerPC
and RISC-V. Source metadata, selection tag, loader, admitted lane and unknown
declarations are checked before client creation. Launcher and authenticated
handshake enforce the exact effective language/compiler. Existing RISC-V
profile values remain unchanged. A diagnostic regression during this refactor
was corrected: configuration errors name the public Raw/RISC-V/PowerPC families
rather than an internal implementation term.

Installed Ghidra12.1.4's opinion leaves the PowerPC32 variant unspecified.
The exact pin resolves that ambiguity; no independent unpinned import was run,
so this study does not claim the loader actually selected e500. Stock decoder
and compiler conventions do not identify the original processor or ABI.
See the [user guide](../rea-local/docs/ghidra-powerpc.md) and
[independent producer notes](upstream-powerpc-2026-12-03/README.md).

The initial package gate also exposed a confirmed verifier defect: a thrown
stage skipped `completeVerifierRun`, so no final lineage observation was
reported. The driver now attempts cleanup and audit after failures, records
the workspace location if removal fails, preserves the original thrown value,
and aggregates additional cleanup/audit errors without discarding the primary
cause. Failure reports contain no success claims. Six fault-injected controls
evaluate the actual driver with recording ports, including an undefined primary
throw and simultaneous failures. They do not claim native provider coverage.

## Verification

- **524 source tests pass / one Windows-only skip across 30 files.** They cover
  new metadata/profile/admission rules and existing RISC-V, MIPS/PSP, raw/DOS,
  Evidence/snapshots, advertised schemas and lifecycle ownership. The initial
  attempt stopped before tests at a build-cache log write with ENOSPC; its log
  is retained. The qualified repeat completed all tests.
- **75 real PowerPC MCP calls: 62 successes / 13 expected refusals.** All
  advertised SDK-converted schemas, named contracts, text/structured equality
  and complete Evidence are checked. Independent verification checks 51
  Evidence records: 14 function pseudocodes, 15 instruction lists including
  replay, 16 selected decodes, two text reads, two file offsets and two
  load-image observation sets. Each positive has 27 exact LLVM instruction
  words, with separately checked call/branch destinations, return flow,
  floating operands and integer/floating memory operations.
- **22 CLI checks pass:** ten complete CLI/MCP Evidence pairs and twelve
  typed refusals. All twelve producer fixtures are read back unchanged.
- **25 snapshot Evidence records roundtrip exactly.** Wrong-source reuse is
  refused; provider and workflow cache entry counts are zero, so this control
  does not claim a cached provider-result hit.
- **Eight complete historical RISC-V Evidence records match** across all four
  previously qualified profiles. The first 16-call regression plan mistakenly
  retained the previous snapshot output path on its final close; existing-file
  refusal protected that capture. A corrected three-call final lifecycle passed.
  All successful observations and the failed plan/reply remain intact; the
  original snapshot hash is unchanged.
- **Arc's complete Evidence is identical**, including its profile/checkpoint
  and ID `ev_bef098e58cf47f87bbd3b97f6528de0b3e39676988ea47f3209505e3b8217d37`:
  2,518 instructions / 10,072 bytes. No Arc/helper was launched.
- Build, final typecheck/lint, documentation, formatting, discovery of all
  **1,016 test files**, six verifier fault controls and the installed package
  gate pass. The package exposes **209 tools / six prompts**. Six recorded
  native verifier lineages are verified empty, including the corrected
  lifecycle repeat and successful serial package gate. The initial pre-fix
  failed package lineage was not recorded and is not retroactively claimed.
  The immediate prior RISC-V study/runtime and all native Java bridge sources
  are authenticated; older historical study suites were not rerun.

Exact receipts: [semantic checks](upstream-powerpc-2026-12-03/semantic-verification.json),
[RISC-V comparison](upstream-powerpc-2026-12-03/riscv-regression-verification.json),
[Arc comparison](upstream-powerpc-2026-12-03/arc-verification.json),
[verifier fault controls](upstream-powerpc-2026-12-03/package-failure-controls.json)
and [joined results](upstream-powerpc-2026-12-03/verification.json).
Plans, raw replies, CLI outputs, failed attempts, gate logs and source/producer
receipts are retained beside them.

## Storage, producers and remaining boundaries

Repeated ENOSPC interrupted work. APFS copy-on-write cloning of 458 exact
duplicate historical catalog copies retained every path/content hash and
recovered about 2.8 GB. [The receipt](upstream-powerpc-2026-12-03/catalog-clone-receipt.json)
records every replacement and the observed free-space change. Storage later
fell again. The initial package gate failed with a Hopper launch error while
the volume reported about 117 MiB available; the exact launch cause was not
established. After native runs closed, the serial package repeat passed.
No historical capture data was removed to obtain this result.

LLVM23.1.6 produced relocation-free BE32 instructions and an actual LE32
control. No installed ELF linker was available. The two positive fixed-address
ELFs independently wrap assembler objects at different bases; they are
**not source-linked executable conformance**. Alternate-header/flag/shared
negatives test metadata admission, while ET_REL is an actual compiler object.
Only macOS Ghidra12.1.4 was exercised; no target code was executed.

The recorded caller decompiles as void, although its leaf is separately inferred
as integer and the source epilogue leaves R3 unchanged. Assembly symbols do not
declare an original C prototype. Raw provider text equals normalized output;
no REA+ projection bug was established. Call target, bytes and LR/stack behavior
are qualified; complete caller parameter/R3 return typing remains unresolved.
See [the exact boundary receipt](upstream-powerpc-2026-12-03/signature-inference-boundary.json).

Original ABI, `.gnu.attributes`, full ISA/p-code coverage, small-data anchors,
FPSCR/rounding/exception state, linkage and actual hardware remain unknown.
Generic ELF load-image verification truthfully remains unsupported; the verifier
checks only these source-owned observations. DOL section/BSS loading is next.
Paired-single/Gekko, e500/SPE, advanced RISC-V/MIPS and full Arc persistence/
features remain separate open work.
