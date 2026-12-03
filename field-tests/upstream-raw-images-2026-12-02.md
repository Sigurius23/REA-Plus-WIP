# Explicit raw CPU imports

Completed 2026-12-03, selectively adapting audited upstream REA commit
`f7849cad3fe3bffb207b4dc30f34394978c20297`. Source work started December 2;
disk exhaustion stopped writes and native checks until space was available.
Item 62 and the broader Arc investigation remain partially open.

## Result

`open_binary` accepts `format: "raw-binary"` with required architecture,
`load_address` and independent `entry_point`. File offset zero maps at the load
address, and the entry must be an aligned instruction inside that complete
mapping. Both source spellings and canonical addresses, file size and SHA-256
bind the target, analysis profile, Evidence, session reuse and snapshots.
The upstream model used one address for both roles; REA+ preserves them separately.

| Caller profile | Ghidra language | Fixed interpretation |
| --- | --- | --- |
| x86 | `x86:LE:32:default` | Little-endian, generic GCC analysis convention |
| x86_64 | `x86:LE:64:default` | Little-endian, generic GCC analysis convention |
| arm | `ARM:LE:32:v7` | Little-endian A32, measured `TMode=0` |
| arm64 | `AARCH64:LE:64:v8A` | Little-endian |
| 6502 | `6502:LE:16:default` | Little-endian, 16-bit address space |
| m68k | `68000:BE:32:default` | Big-endian **68040 superset** |

These are explicit analysis conventions. They do not identify a board, original
compiler, runtime ABI or boot configuration. Other providers refuse this explicit
mapping. Checkpoint, existing-project, extension, language-override and Windows
raw modes remain outside this qualified slice. This field run exercised macOS
with Ghidra 12.1.4; no new Linux runtime qualification is claimed.

The preparation bridge verifies one complete initialized source mapping before
creating the selected entry. The Program image base remains separate from the
loaded block base. Independent load-image Evidence compares the private captured
file's streaming hash/size with original and modified FileBytes, memory mappings,
entry coordinates, fixed language/compiler convention and measured ARM mode.
Additional language-defined uninitialized memory is preserved; initialized bytes
without source provenance are a mismatch. Mismatches retain their observations.

## Problems found and repaired

- The existing bridge assumed every Raw Binary import was DOS COM. Preparation
  markers now distinguish real-mode COM from the new raw mapping. A real,
  LLVM-assembled four-byte COM control verifies the existing path still works.
- Generic execution-subject construction dropped raw identity even though the
  profile and snapshot target preserved it. Cached reconstruction had the same
  omission. One domain-owned copier now preserves format-specific identity at
  both boundaries. The [initial defect receipt](upstream-raw-images-2026-12-02/provenance-defect.json)
  shows the actual missing fields, and a regression records and looks up an
  actual cached execution before creating its Evidence.
- Snapshot identity hashing streams through an owned descriptor. Failed cleanup
  retains that same owner and preserves primary failure/cancellation alongside
  cleanup uncertainty. Real descriptor-close retry is covered by boundary tests.
- Expanded tests exposed a stale fake-Ghidra handshake missing the already-shipped
  `search_bytes` capability. The fixture now matches the current protocol.
- Field verifiers were corrected for existing lifecycle `{result: ...}` envelopes
  and the SDK's text-only input-validation errors. The recorder accepts that
  response only when AJV independently rejects the request and its exact named
  tool prefix, content shape and error status match. No JSON error code is invented.

The suspected MIPS declaration-coverage issue was reviewed against its existing
guide, profile, Evidence propagation and real-verifier assertions. Carved inputs
with known ABI facts and explicitly unavailable section declarations are an
intentional qualified lane. No tightening or MIPS behavior change was applied.

## Qualification

The [verification record](upstream-raw-images-2026-12-02/verification.json)
binds 1,964 final runtime files and 53 source commitments to source parent
`cd24da74dcdcfc68311221b1f0420adbde3ae85e`. The initial frozen runtime and all
failed/intermediate attempts remain separate from the final captures.

- 311 tests pass across 19 files; one Windows-only launcher check is skipped.
- Ten independent inert raw fixtures include four LLVM 23.1.6 assembler/extractor/
  disassembler profiles and two manual 6502/m68k recipes. Manual external producers
  are explicitly skipped. Receipts preserve exact bytes, hashes and source ranges.
- 154 real stdio MCP calls pass: 138 successes and 16 refusals, including three
  advertised-schema refusals. Ninety-seven complete Evidence records authenticate.
  Cases include distinct base/entry, relocation, alternative entry, spelling
  identity, same-binding reuse, unaligned data base with aligned entry, high-address
  bounds, misleading header bytes, snapshot binding and mismatch preservation.
- 36 CLI checks pass, including 22 complete CLI/MCP Evidence matches and 14
  adapter-specific refusals. Fixture bytes remain unchanged.
- 67 complete historical firmware Evidence records match exactly; 39 historical
  snapshots authenticate original captures and original versions of living files.
- A separate four-call real Ghidra COM regression verifies exact source
  `b82a00c3`, its import checks and its two decoded instructions.
- Type/lint, documentation, formatting, discovery and the installed package gate
  pass. All 1,010 test files are discovered once. The package retains 209 tools
  and six prompts. Six final verifier lineages are verified empty after shutdown.

The public saved-snapshot control contains nine Evidence records and zero provider
cache/workflow entries. It proves exact binding and saved Evidence, not a provider
cache hit. The application regression separately exercises an actual cache lookup.

Arc's complete reducer observation remains identical: 2,518 instructions /
10,072 instruction bytes. The changed bridge checksum and checkpoint generation
correctly change dependent profile/Evidence digests. Every other complete Evidence
field matches. The [comparison](upstream-raw-images-2026-12-02/arc-verification.json)
retains those differences. Arc and its helpers were not launched, and no account,
profile, service or recorded URL was used.

## Boundaries and next work

No fixture or target was executed. Static import/decoding does not establish a
function's runtime return value, initialized stack, interrupts, reset vectors,
MMIO, device presence, board behavior or boot success. Thumb/Cortex-M,
alternate-endian variants and processor-specific extensions remain unqualified.
The manual controls reference [WDC's opcode matrix](https://www.westerndesigncenter.com/documentation/w65c02s.pdf)
and the [M68000 family manual](https://www.nxp.com/docs/en/reference-manual/M68000PRM.pdf);
they do not establish physical-device conformance.

Continue with RISC-V and PowerPC executable metadata/language profiles, then DOL,
while keeping expanded MIPS, soft-float and relocation lanes independently
qualified. Full Arc persistence/features and Client unknown revision 3 remain open.
