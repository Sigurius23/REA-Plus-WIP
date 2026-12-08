# ELF EH unwind declarations — started2026-12-07, qualified2026-12-08

`inspect_elf_unwind_ranges` / CLI `inspect-elf-unwind-ranges` completes the EH
unwind slice of OPEN_TASKS item62. The wider upstream integration and offline
Arc investigation remain open. No selected program, library, pointer slot,
application UI or service is executed or contacted.

The new portable workflow inventories `.eh_frame` / `.eh_frame_hdr` under the
explicit `gnu-lsb-eh-frame` profile. It preserves exact operand bytes, relative
bases, width wrapping, CIE1/3 metadata, source record/CFI hashes, header rows and
paged conditional ranges. Exact-start symbol candidates remain annotations;
CFA/LSDA evaluation, `.debug_frame`, ARM EHABI, SFrame, loader validity and actual
runtime unwinding are outside this profile. A complete delivery can contain
partial semantic coverage. The [guide](../rea-local/docs/elf-unwind-ranges.md)
documents all budgets, source selection, stop reasons and unknowns.

## Independent inputs and qualification

Five immutable source receipts contain81 fixture cases:77 independently authored
format carriers and four compiler-produced/object or independently EH-relocated
controls. Three real supplied WHOOP ARM libraries add explicit scope controls:
their `.ARM.exidx` declarations are retained while no EH ranges are invented.

`build_oracles.py` is an independent struct/LEB encoder with59 cases across ELF
class/byte order, extended lengths, pointer encodings, aliases, malformed records,
paging, missing/indirect bases, compression, long names and resource refusals.
It imports no product code and invokes no target. Supplements add directory/load
conflicts, native-width nulls and non-ALLOC sections. The initial dynamic-GOT
carrier declares a one-row PT_DYNAMIC without DT_NULL; it remains a malformed
control. A separately frozen terminated carrier corrects that independent recipe
for the positive case. The first recipe build also hit its own signed header-row
representation overflow in the wrapping-address control; no receipt was written
until that encoder input was corrected.

| Receipt | SHA-256 |
| --- | --- |
| `fixture-oracles.json` | `b44ac6241122e096e9cae91d25855642c2f450de6a1685286b6c7d2121ef5908` |
| `supplement-oracles.json` | `c7941da5a96bf4625e8b8c952128967edcb81a7b4e7ebcf8f1fb20e0344b0223` |
| `producer-oracles.json` | `346feebdc6aaf73c0de5f14681eb7bf11d3ff86a0b119d9c451c58f62dadc6aa` |
| `width-oracles.json` | `d23560a25c3a68488de89d62c3d5f795d77544dbbce69839a16bac435deaa0f5` |
| `nonalloc-oracles.json` | `4edd079b4fbdbdb59ada38c717c74a1892475c96ce0012335e780edf8a28f29b` |

Installed LLVM23.1.6 Clang compiles owned C functions for i386 and x86-64. The
original objects retain unapplied relocation uncertainty. An independent Python
recipe applies only the EH PC32 relocations and source-known symbol/section
addresses to two inert carriers; their exact FDE ranges/names match the compiler's
function symbols and pre-product llvm-dwarfdump observations. These are not full
linker-produced/loadable programs: unrelated code relocations are not applied,
and the functions are never invoked. CFA byte ranges/hashes are checked without
claiming that a CFA program was evaluated.

## Confirmed findings and repairs

Seven full parser probes run126 reachable modules from the frozen November24
upstream tree, transpiled with already-installed TypeScript5.9.3. They do not
fetch upstream HEAD. Exact producing source hashes are retained.

- A reversed header search table is reported complete/agree upstream because
  the comparison sorts the starts. The local reader requires the actual
  nondecreasing search order plus matching counts, starts, distinct FDE records
  and frame identity. Reversed rows remain observed and produce partial/disagree.
- Wide ELF32 pointer operands can become zero before base addition/indirection.
  The [GCC encoded-pointer consumer](https://gnu.googlesource.com/gcc/+/refs/tags/releases/gcc-13.3.0/libgcc/unwind-pe.h)
  uses a [pointer-mode accumulator](https://gnu.googlesource.com/gcc/+/refs/tags/releases/gcc-13.3.0/libgcc/unwind-generic.h).
  Three independent controls reproduce spurious ranges or indirect entries in
  both upstream and the local draft. Corrected conversion-before-null handling
  preserves the stored operands, omits the spurious ranges and records one null
  initial entry in each control. Exact wide CIE alignment/register strings are
  separately supported; the upstream's explicit conservative refusal is not
  called a bug.
- A local draft treated non-ALLOC `sh_addr` as an address conflict or missing
  base despite an admitted PT_LOAD mapping. One normalized table-view owner now
  obtains that usable address from file mapping while retaining raw section
  declarations and physical header aliases. Two controls change from false
  partial/disagreement to complete/agree.

OPEN_TASKS item84 records these distinctions. They concern the saved upstream
baseline and this unpublished integration draft; a local unwind tool did not
exist before this block. Source-range validation now has one shared inline-report
owner used by dependency and unwind services. Acquisition, qualified source-only
partials, producer identity/schema fencing, exact abort cause and sticky cleanup
ownership are verified through the real file boundary.

## Final public checks

Final runtime:
`rea-local/.cache/upstream-elf-unwind-runtime-2026-12-07-attempt02`
(2019 files). Attempt01 and its95-call MCP capture remain separately named.
Attempt02 changes only the unwind parser's table-view normalization; the complete
public matrix is repeated. Runtime/source hashes are bound by
`shipping-runtime-verification.json` and the sealed snapshot.

- `mcp-final/`:97 real MCP calls,215 advertised tools.75 report deliveries,
  nine typed fixture refusals, six public malformed/relative-path cases, five
  whole prior-reader regressions and complete get/export delivery.
- `mcp-independent-verification.json`:2516 source spans,728 pointer fields,
  263 record rows,57 returned CIEs and106 returned ranges verified from source
  bytes/recipes.81 retained Evidence records survive whole get/export equality.
- `cli-final/verification.json`:90 real CLI calls,75 whole CLI/MCP Evidence
  pairs, nine whole typed-error pairs, portable parent equality and five whole
  prior-reader regressions. SDK-invalid arguments and CLI relative-path
  resolution have distinct adapter boundaries.
- `tests-shipping.log`:34 passing tests: eight unwind filesystem checks,
  21 prior file-boundary checks and five shared completion checks. They exercise
  actual reads/descriptors, injected native EIO/permission, exact null abort,
  failed-close ownership, source-only refusals, malformed/foreign producer data
  and service rejection of out-of-file spans.
- Typecheck/lint, formatting, docs, architecture and test-discovery gates pass.
  Duplication is2.58% against the2.6% gate. `package-final.log` verifies the
  installed package,215 tools/six prompts and clean owned process lineage.

Parser budgets independently admit source bytes, CIE/FDE attempts, total records,
symbol slots, header rows, dynamic rows and expanded representation. Failures
name the responsible caller knob; unchanged limits reproduce resource refusals.
After a stable read, parse/admission failures retain only a separate
`rea.elf-unwind-source-read` observation with inventory unavailable. Acquisition
failures do not invent a completed source. A source-read proof is not an empty
unwind inventory. Paging scans all admitted records first and returns only the
selected ranges and their referenced CIEs; artifact hashes must agree across
separate page reads. Larger budgets do not raise transport capacity.

## Saved Arc and continuation

Final `mcp-arc/` makes five static calls on the existing SHA-bound Arc arm64
binary with the saved Ghidra seed/checkpoint. Whole reducer Evidence remains
`ev_4d4eff0f1c07bb83a4506957bba7c9de748d5e8a7ccf7d12c476e9cf940eed00`
(2518 instructions,10072 bytes). Entropy Evidence stays identical too. Arc,
helpers, UI and services were not launched. Both Arc and installed-package
verifiers leave no owned descendants.

Continue item62's remaining native diagnostics and audited groups, then the saved
offline Arc persistence/feature investigation. The scope calculator is complete.
Runtime choices and broad Arc feature completeness remain open. Inert bytes and
explicit original WHOOP members can be verified/restored with `restore_oracles.py`.
