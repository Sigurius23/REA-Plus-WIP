# MIPS GNU policy review and compression regressions

Read-only review recorded 2026-12-05. Production changes and public provider
qualification belong to the parent study. This directory owns only its review
notes and inert declaration-reader proofs.

## Selected initial boundary

The new recordless lane requires ELF32 LE/BE, ET_EXEC, explicit o32 and MIPS32r2,
inspected absence of modern ABI flags, complete relevant declaration coverage,
and explicit GNU floating ABI 1 or 5. The parent initially qualifies only header
NOREORDER 0/1 alongside ISA/o32. PIC, CPIC, XGOT and OPTIONS_FIRST remain separate
load-qualification work even though installed source names them. No unspecified
ABI is silently changed to o32. Preserve the existing modern-record carved-ELF
partial-section exception rather than copying upstream's blanket limitations
refusal. MIPS32r1, soft-float, relocatable/shared and compressed instruction modes
remain separate until their own controls qualify them.

The [GNU attribute reference](https://sourceware.org/binutils/docs/as/GNU-Object-Attributes.html)
distinguishes FP1's standard double FPU convention from FP5, which permits either
FPR width with 32-bit GPRs. The selected 32-bit generic analysis convention must not
invent a CPR1-size declaration for FP5. GNU tag 8 describes MSA. Ordinary GNU values
are odd-string/even-integer, with tag 32's integer-plus-NTBS exception. Compatibility
flag 0 is portable; nonzero flags need a known arrangement. The namespace bit is
not a RISC-V mandatory-tag rule. Unknown tags/vendors/scopes/versions stay source
facts and receive a typed qualification refusal. No missing declaration supplies
a default floating ABI. No verbatim web excerpts are reproduced here.

`source-audit.json` pins the installed Ghidra12.1.4 source archives and language
resources. Its entry paths and line references establish:

- `MIPS.opinion:97–103` already supplies a 32-bit default opinion for explicit-o32
  r1/r2. A new lane's pin provides deterministic interpretation; it does not
  prove these files had upstream's unspecified-ABI 64-bit selection problem.
- `mips.ldefs:3–15,43–55` binds `MIPS:{BE|LE}:32:default` to the corresponding
  endian compiler resource and `default` compiler ID.
- `mips32{be,le}.cspec` describes the `__stdcall` analysis model, floating argument
  registers and return storage. Source text does not replace native compiler
  layout or fixture verification.
- `Base-src.zip!/ghidra/app/util/opinion/ElfLoader.java:101–132` queries machine
  and header flags, then filters class/endian. GNU compatibility is separate.
- Header ABI2 (`0x20`) denotes n32. ABI_ON32 (`0x40`) is obsolete/unqualified;
  do not call it proof of n32. The parent refuses both in this initial lane.

## Two confirmed producing-boundary defects

Existing readers ignored `SHF_COMPRESSED` in section headers. Raw ordinary
payloads in a section declaring compression were reported as decoded facts.
The counterexamples deliberately contain **invalid encoded declarations** with
ordinary payload bytes; they do not establish zlib decompression support.

1. MIPS section-only ABI flags and a PT/SHT physical alias were accepted as
   version 0/MIPS32r2/GPR32/CPR132/FP1 even when the SHT source declared compression.
   Keeping an independently valid PT fact is allowed; it cannot make the encoded
   SHT source absent or compatible.
2. The RISC-V sibling similarly reported complete decoded attributes with no
   issues. Its LE profile admitted the target. BE was already outside the native
   provider lane, but its parser showed the same incorrect interpretation.

`fixtures.json` contains exact ELF bytes, coordinates and independent digests for
20 small in-memory cases (3,296 bytes total). Both byte orders cover section-only,
PT/SHT alias and ordinary counterparts for each family. A PT-only control sets
`p_flags=0x800`: **section `sh_flags` has compression semantics; program `p_flags`
does not inherit them**. These controls reject a repair that mistakes the two.
The fixture serializer imports no REA+ module.

The `before.json` capture uses the frozen prior runtime
`rea-local/.cache/upstream-riscv-attributes-runtime-2026-12-05-attempt02`, shipped
by checkpoint `f89cfb6eb8f6c92bd3448b5a3efe07d07754b35a`.
All 20 parsers accepted their carriers. All 8 compressed SHT cases were decoded
incorrectly; 6 also passed provider admission (RISC-V BE was already refused).
The original byte receipt and before capture are retained unchanged.

## Reproduction and repaired-build verification

Run from the repository root with the qualified Node runtime:

```sh
node field-tests/upstream-mips-legacy-2026-12-05/policy-review/reproduce.mjs \
  /absolute/path/to/frozen-or-current-rea-runtime before \
  /absolute/new/before-readback.json

node field-tests/upstream-mips-legacy-2026-12-05/policy-review/reproduce.mjs \
  /absolute/path/to/rebuilt-rea-runtime after \
  /absolute/new/after-readback.json
```

The script refuses to overwrite a capture. `before` asserts the observed original
failure. `after` requires ordinary declaration decoding to remain intact and
encoded SHT sources to stay unqualified; RISC-V encoded source ranges/digests
must remain present with no invented decoded vendors. An encoded MIPS refusal
must identify compression/encoding, including when a PT alias exists. The script
records provider reasons but does not invoke Ghidra or a native provider.

These are in-memory FileHandle `read`/`stat` ports. They establish the producing
interpretation defect and its repair; they do not test physical descriptor
cleanup, cancellation, final whole-file stability or native load behavior.
No filesystem target fixture, native provider, emulator or target code runs.
The parent must qualify public CLI/MCP workflows separately. A repaired-build
capture is pending until the parent freezes or rebuilds that runtime.
