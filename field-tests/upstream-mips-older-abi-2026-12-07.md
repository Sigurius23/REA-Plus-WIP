# Older explicit-o32 MIPS executable qualification — 2026-12-07

This continues item62 after the modern-record relocatable-object checkpoint.
It adds a bounded modern-record ELF32 LE/BE ET_EXEC interpretation for MIPS-I
and MIPS32r1. Original o32 and ISA declarations remain explicit source facts,
separate from the existing recordless inferred-o32 convention. MIPS-I admits
double precision; MIPS32r1 admits double and FPXX. Older soft-float remains open.

The provider pins stock endian-matched MIPS32/default and commits the distinct
`mips-older-elf-declarations-v1` selection, original identification/header/ABI/GNU
facts, `elf32-exec-older-explicit-o32-hard-v1` lane and
`explicit-o32-older-abi-flags-v1` basis. Full examined declaration coverage and
OSABI/ABIVERSION0/0 are required. Only NOREORDER is allowed beyond selected
ISA/o32 bits. Overrides, extensions, existing projects, packed-Program checkpoints,
Windows, PIC/CPIC, shared images and other ISA/ABI modes remain unqualified.
The existing symmetric retained-profile guard owns this selection too.
No Java bridge change or installed Ghidra mutation occurs.

The generic decoder supports an ISA superset. Successful decoding does not prove
complete ISA, load-delay or hardware conformance. Original compiler identity,
complete prototypes, actual FPXX register width, runtime GP/T9, external bindings,
linkage and device behavior remain unknown. No target code or Arc app/helper runs.

## Independent source corpus

`upstream-mips-older-abi-2026-12-07/fixture-oracles.json` SHA256:
`d44e8b06a2ab7fc14cb9ebcd9851864b0407003d5282bd7e1e04b6008748f539`.
Thirty inputs: nine accepts,21 refusals; six compiler baselines cover both byte
orders for MIPS-I FP32, MIPS32r1 FP32 and MIPS32r1 FPXX. Compatible authored GNU
FPXX and NOREORDER-clear variants supplement the baselines. Refusals cover flags,
identification, ELF type, record version/ISA/register/FP conflicts, GNU conflict
and partial declarations.

Clang23.1.6 compiles owned integer, memory, stack, double and branch/call controls.
The sealed recordless study's carrier writer is reused with its SHA recorded;
original compiler .text and modern ABI bytes are preserved. Only .ent/.end
metadata directives are omitted before reassembly to suppress nonallocated .pdr
relocations. All code remains byte-identical. Authored carriers are relocation-free
ET_EXEC images, **not source-linked executables**. GNU and negative declarations
are explicitly authored. The independent prior byte-reader implementation is
loaded by definition only, with source identity retained. It verifies all30 files,
six producer variants and292 function slices, modern aliases, GNU payloads and
direct branch/delay-slot bytes. No production parser establishes these oracles.

Four unsuccessful producer attempts are retained. LLVM's MIPS-I backend crashes
on the double store; a first source guard used the wrong predefined macro and
preserves the repeated failure. The conditional-double case emits LDC1 that the
MIPS-I assembler rejects. Those two controls are explicitly compiled only for
MIPS32; MIPS-I retains the unchanged double-add control. The fourth failure was
the harness requiring llvm-readelf success on a deliberately truncated input;
that negative now retains the tool error. These are compiler/harness findings,
not REA+ projection defects, and no instructions are repaired or reclassified.

## Public verification

Frozen runtime: `rea-local/.cache/upstream-mips-older-abi-runtime-2026-12-07-attempt01`,
1982 files; source parent `5addd9c3f2203cf51f1a6406f5fe090b2f5c0e45`.
The actual SDK validates named input/output contracts, advertised2020 schemas,
text/structured parity and parsed Evidence.245 MCP calls complete:224 successful,
21 expected refusals,204 Evidence records. Independent readback verifies complete
function byte ranges, instruction addresses, source/profile identity and scoped
pseudocode checks. All six ADD.D controls retain independently decoded JR-ra /
ADD.D-f0,f12,f14 delay-slot words. Loader observations preserve original/modified
file hashes; independent ELF mapping status remains unsupported. Untyped original
prototypes and full semantic equivalence are not claimed.

The snapshot holds35 Evidence records, one actual primitive-cache entry and no
workflow entries. Explicit observed-document replay preserves all shared payload
fields and records its snapshot origin. All30 disk inputs retain original hashes.
The native MCP lineage is verified empty.

244 tests across14 files pass, including missing in-memory inspection/identity,
profile replay onto a supported unpinned modern receiver, changed ABI commitments,
configuration refusals and existing processor/ELF boundaries. The first combined
test invocation correctly refused compiled boundary tests under test:local; the
retained repeat uses test:focused. Build and fast checks pass.

CLI parity passes33 calls:12 whole Evidence pairs including IDs and all21
complete shared-error pairs. Final CLI cleanup is verified empty.98 historical
regression calls preserve62 whole Evidence records and one complete DOL refusal:
modern/recordless/GNU/soft/relocatable MIPS, RISC-V, PowerPC, DOL, raw and Arc.
Arc keeps all2518 instructions/10072bytes and exact Evidence ID
`ev_4d4eff0f1c07bb83a4506957bba7c9de748d5e8a7ccf7d12c476e9cf940eed00`.
Every selected source is independently rehashed and all native lineages are empty.
1982 shipping runtime files equal the frozen bytes. Docs, format, unused-code,
architecture and test-discovery gates pass. The installed-package gate passes:
209 tools/six prompts, full owned-workspace cleanup and verified empty native
lineage. All17 selected historical source hashes are unchanged. The optional
full check:pr gate was not run; the relevant source/provider/package checks above
were completed. The snapshot manifest seals changed sources/docs and full UTF-8
captures; local binaries, caches and provider projects are excluded. Existing
historical receipts and the three intentional DMG/Rize exclusions stay unchanged.

## Shared-image prerequisite and remaining work

The frozen upstream MIPS16 shared verifier requires GNU MIPS assembler/linker.
No GNU MIPS cross-as/ld or LLVM LLD was found in the installed Homebrew/local
tool locations. Nothing was installed or downloaded. Upstream's bounded local
REL32 behavior, mode-tag handling and per-address ISA_MODE still need independent
source-built shared-image qualification. Retyping an object/carrier as ET_DYN
would not establish that build or loader behavior. Shared support stays refused.
Continue with another offline inspector/workflow slice or revisit that lane when
the bring-your-own cross toolchain is available. The broader upstream roadmap,
Arc persistence/features and Client unknown revision3 remain open.
