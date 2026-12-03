# Independent RISC-V baseline controls, 2026-12-03

This study supplies independent inert controls for the REA+ RISC-V baseline.
It covers ELF32/ELF64, little endian, ET_EXEC, double-float ABI, with and
without the RVC flag. It does not execute target code or establish complete
RISC-V, board, operating-system or runtime behavior.

`controls.S` owns seven short functions: integer return42, double addition,
integer load/add/store, conditional negation, a direct call with an XLEN-sized
saved return address, integer add3, and double load/add/store. LLVM23.1.6
assembles each RV32/RV64 variant with explicit `-march` and `-mabi`. Relaxation
is disabled; a nonempty relocation section makes the producer fail.

No installed ELF linker was found in the Homebrew Cellar, Xcode/Command Line
Tools, or local Rust toolchains. The ELF executables are **not source-linked**.
`build_fixtures.py` independently serializes minimal ET_EXEC carriers from the
relocation-free objects. It copies `.text` and `.riscv.attributes` exactly,
rebases text symbols, and supplies one read/execute PT_LOAD with base0x10000.
Text starts at file offset0x1000/address0x11000. This establishes explicit
fixture structure, rather than compiler/linker executable conformance.

`fixture-oracles.json` retains full ELF hex, SHA-256, exact function ranges and
bytes, independently decoded call/branch destinations, source line ranges,
object attributes, compiler invocations, and LLVM readelf/objdump output.
An independent ELF section reader is cross-checked against llvm-objcopy.
The non-RVC return42 bytes are `1305a00267800000`; the double-add bytes are
`5375b50267800000`. RVC variants retain those initial32-bit operations and
use `8280` for the return. The RV32 RVC caller uses C.JAL; RV64 uses JAL.
Double addition uses the dynamic rounding-mode instruction field. No runtime
rounding mode, register value, effective address or returned value is observed.

The22 fixtures comprise four positives and eighteen rejection controls:

| Declaration | RV32 | RV64 | Producer scope |
| --- | --- | --- | --- |
| LE/double/ET_EXEC | yes | yes | LLVM object plus independent ELF wrapper |
| LE/double/RVC/ET_EXEC | yes | yes | LLVM object plus independent ELF wrapper |
| BE | reject | reject | Valid BE-serialized ELF metadata carrier; LE text retained, attributes omitted; no BE code-conformance claim |
| Soft/single/quad-float | reject | reject | Synthetic e_flags controls; no alternate-ABI compiler claim |
| RVE/TSO/reserved flag | reject | reject | Synthetic e_flags controls; no reduced-register or memory-model execution claim |
| ET_REL | reject | reject | Actual LLVM-produced relocation-free objects |
| ET_DYN | reject | reject | Synthetic e_type control; no shared-linker conformance claim |

The BE carrier serializes all multibyte ELF headers, section records and symbols
in BE order; it is not produced by flipping EI_DATA on an otherwise LE header.
Synthetic flags/types test admission policy only. The wrapper does not resolve
imports, add relocations, or claim static linkage from ET_EXEC.

Installed Ghidra12.1.4 primary definitions independently support the selected
language/compiler pins. `riscv.ldefs` maps `RISCV:LE:32:default` and
`RISCV:LE:64:default` to `riscv.ilp32d.sla`/`riscv.lp64d.sla`, respectively,
and the `gcc` compiler specs to `riscv32-fp.cspec`/`riscv64-fp.cspec`. Both
default compiler prototypes (internally named `__stdcall`) use fa0–fa7 for
floating inputs of4–8 bytes, and fa0–fa1 for floating outputs of4–8 bytes.
Their SLEIGH sources set FLEN8 bytes and XLEN4/8 bytes. Receipt file identities
bind these observations to installed definitions; they are not decompiler
behavior results. Installed LLVM's `include/llvm/BinaryFormat/ELF.h`, lines
712–719, independently names RVC=1, float-mask=6, soft=0, single=2, double=4,
quad=6, RVE=8 and TSO=16.

Reproduce the producer with the already-installed tools:

```sh
python3 field-tests/upstream-riscv-2026-12-03/build_fixtures.py --keep-binaries
```

The producer writes source/text/hex receipts here and binaries only in a fresh
owned temporary directory. Omit `--keep-binaries` to remove that run's temporary
directory on exit. Reproduction overwrites this producer receipt, so preserve
its recorded digest with any separate analysis plan. Full hex allows later
materialization without reassembling or installing software. No binaries,
provider databases, runtime builds or downloaded tools belong in this study.

`verify_semantics.py` independently checks separately recorded public MCP
results against these LLVM and byte facts. Its scope is static import, selected
instructions, decompiler observations, profile identity and Evidence snapshot
roundtripping. ELF load-image inspection currently reports unsupported generic
verification; fixture-specific observed mapping checks do not widen that claim.
No successful REA+ result is claimed by the producer itself. Provider evidence,
when recorded, must retain unknown complete ISA/extension and linkage facts.

## Recorded public MCP result

The separately recorded `mcp-riscv.plan.json` completed139 public calls.
`verify_semantics.py` independently checked101 Evidence records against the
retained LLVM and exact-byte oracles; `semantic-verification.json` reports a
pass. The run covered all28 function pseudocode results,29 instruction lists
(including snapshot replay),32 selected instruction decodes, four text-byte
reads and file-offset lookups, and four load-image observations. Exact source
hashes were checked for every initialized mapping, preserving the namespaces
of nonloaded ELF section overlays. All22 binary readbacks matched full hex
and hashes. All1,966 frozen runtime files and18 source commitments matched.

All eighteen metadata/type controls were refused with the selected Ghidra
provider's architecture-specific reason; incidental missing configuration for
other providers could not satisfy the check. Hopper and radare2 refusal
controls also passed. A mismatched-source snapshot was refused, while the
RV64/RVC snapshot retained all25 original canonical Evidence records exactly;
the replay instruction Evidence equaled the original. No target code ran.
The provider still truthfully reports generic ELF load-image verification as
unsupported; only these fixture-specific measured mappings are checked here.

Recheck existing results without invoking any provider or target:

```sh
python3 field-tests/upstream-riscv-2026-12-03/verify_semantics.py --report /tmp/riscv-semantic-recheck.json
```

The initial verifier report remains as a record of harness corrections: its
RAM-only mapping parser encountered ELF overlay namespaces, and its refusal
reader expected an optional plan field that this plan omitted. The corrected
verifier checks all overlay source slices and independently requires the typed
refusal code, category, selected-provider rejection and metadata-specific
reason. No production change or weaker semantic expectation was needed.
