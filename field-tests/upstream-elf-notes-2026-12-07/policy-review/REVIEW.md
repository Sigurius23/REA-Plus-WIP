# ELF note interpretation review — 2026-12-07

The frozen upstream parser, local shared failure mapper and qualified source
interpretations were reviewed independently of the new parser/fixture writers.
No target program or kernel/core producer was executed. `upstream-pins.json`
records the exact local source identities.

## Findings to fix rather than copy

### GNU owner identity

The upstream parser forms `owner` by truncating at the first NUL, or using all
bytes if no terminator exists. It then dispatches structured GNU/CORE/Android
interpretation from that display string. Consequently `GNU` without its source
terminator, `GNU\0EVIL\0`, and `GNU\0\0` receive the same GNU interpretation as
the canonical four bytes `GNU\0`.

`gnu-owner-tool-observations.json` records actual LLVM23.1.6 `llvm-readelf -n`
output for independently authored ELF64 PT_NOTE controls. Only `GNU\0` is
recognized as NT_GNU_BUILD_ID; the other three are reported as unknown note types
with their noncanonical owner content. This proves an observed tool/producer
interpretation discrepancy, rather than a universal promise about every ELF
consumer. The new reader should preserve full `owner_bytes_hex` and use an exact
qualified vendor byte identity for structured interpretation. Display text must
not select the interpretation. The independent corpus writer was notified before
its seal.

### CORE PRPSINFO depends on the ABI, not just ELF class

The upstream PRPSINFO decoder selects a124-byte or136-byte layout from ELF32/64
alone, while its Linux CORE guard admits any machine under OSABI0/3 and ABI
version0. That class-only rule does not establish UID/GID widths.

Linux's [elfcore declaration](https://raw.githubusercontent.com/torvalds/linux/v6.12/include/linux/elfcore.h)
orders four initial character fields, native unsigned-long flags, kernel UID/GID
fields, four process IDs, and fixed16/80-byte name/argument arrays.
The [generic kernel types](https://raw.githubusercontent.com/torvalds/linux/v6.12/include/uapi/asm-generic/posix_types.h)
use unsigned-int UID/GID unless an architecture overrides them. Both
[x86_32](https://raw.githubusercontent.com/torvalds/linux/v6.12/arch/x86/include/uapi/asm/posix_types_32.h)
and [ARM](https://raw.githubusercontent.com/torvalds/linux/v6.12/arch/arm/include/uapi/asm/posix_types.h)
override these as unsigned short. The retrieved
[MIPS declaration](https://raw.githubusercontent.com/torvalds/linux/master/arch/mips/include/uapi/asm/posix_types.h)
includes the generic types without a UID/GID override; this last URL is a moving
reference, explicitly recorded as such. `primary-source-review.json` records
source scope and an unavailable tagged-URL attempt.

The independently compiled `prpsinfo-layout.c` model is intentionally smaller
than a copied kernel header and has no system-header or linker dependency.
Clang23.1.6's record-layout output pins these positions:

| Model | UID/GID offsets and widths | PID group offset | Name/args offsets | Total bytes |
| --- | --- | ---: | --- | ---: |
| MIPS32 generic IDs |8/12,32bit|16|32/48|128|
| x86_32 short IDs |8/10,16bit|12|28/44|124|
| x86_64 generic IDs |16/20,32bit|24|40/56|136|

`prpsinfo-layout-proof.json` retains compiler version, arguments, full layout
output and model-source hash. `prpsinfo-contradiction.json` retains a complete
128-byte authored descriptor and contrasts the model's fields with the old
upstream offset arithmetic. This is source/type-layout and byte-model evidence,
not a claim that a real MIPS Linux core was produced or recovered. The local
parser worker elected to qualify only x86_32/x86_64 CORE profiles; other machine,
class, OSABI and ABI-version cases remain opaque with raw provenance.

MIPS's [siginfo declaration](https://raw.githubusercontent.com/torvalds/linux/v6.12/arch/mips/include/uapi/asm/siginfo.h)
swaps code/errno order. Upstream already special-cases that ordering; it is not
reported as a new defect. Restricting local CORE scope also avoids implying
coverage from this one corrected MIPS detail.

### Shared native read errors must remain output/host failures

`mapper-before.json` imports the already frozen byte-entropy runtime and records
that both direct native EIO and nested cleanup-wrapped EIO become invalid input.
A broad `formatErrors: [ArtifactReaderFailure]` additionally calls the wrapped
I/O failure an unsupported byte format. Its compiled mapper SHA is retained;
the probe injects error objects only and makes no native-I/O execution claim.

The bounded local repair changes only `ArtifactInspection.ts` and extends its
existing colocated tests. Explicit reader I/O/unavailable failures and known
native read/descriptor/resource errno values become AnalysisOutputError. Native
permission, integrity and cancellation remain their typed categories. Known
path/nonregular admission errno values remain input failures. Broad format
classes can prefix only actual format failures. Generic plain Error fallback
remains unchanged. Primary cause, cleanup and completed partial Evidence are
preserved. Existing caller-field attribution for path failures stays covered.

All21 source tests pass in `mapper-tests.log`. The real byte-entropy boundary
suite from the preceding study separately proved native EIO read/close behavior;
it is not substituted for the shared mapper's before/after source-algebra probe.
After the root rebuilds, run:

```text
node field-tests/upstream-elf-notes-2026-12-07/policy-review/mapper-probe.mjs <built-runtime-root> field-tests/upstream-elf-notes-2026-12-07/policy-review/mapper-after.json
```

Compare the six named records against `mapper-before.json`; only the two EIO
records should change category. This pending compiled follow-up is explicit.

## Reviewed boundaries and qualifications

- PT_NOTE and SHT_NOTE occurrences must stay separate even for identical source
  ranges. Hash work can cache the exact source span; output/entry budgets must
  still charge each retained occurrence.
- Physical note padding follows a qualified4/8 alignment convention. The
  descriptor offset is aligned relative to its12-byte note header, rather than
  separately rounding namesz. Declared alignment and effective padding should
  remain distinct source/interpretation facts when the representation permits.
- Compressed SHT_NOTE cannot become ordinary note bytes or disappear merely
  because a valid PT_NOTE alias exists. A separately qualified decoder or an
  explicit refusal is required. Program flags must not be mistaken for section
  compression flags.
- Compressed or missing section names do not prove absent typed SHT_NOTE
  declarations. If names remain unavailable, their limitation must remain
  visible; a complete note-table inventory is a different scope.
- Upstream Android identification decodes the API-only four-byte form or a
  known132-byte prefix with two64-byte printable, NUL-terminated slots. It
  accepts descriptor extensions after that prefix. No contradiction was proved
  for the prefix values, but undeclared extension semantics should remain
  explicitly unknown; the complete descriptor range/hash must survive.
- Representation charge must precede owner hex, build-ID hex, CORE row arrays
  and text expansion. The caller's decoded budget must govern the charged
  work truthfully. Raw source bytes, retained output and repeated hash/scan work
  are different costs. Avoid a hidden file-length-derived allowance whose
  remediation pretends that raising an unrelated knob resolves it.
- CORE NT_FILE and AUXV loops can have many nested records under a single
  top-level note. Entry count alone is insufficient; row/text budgets must be
  checked before allocation, and cancellation checkpoints should cover large
  walks. A parsed note is not proof of actual process mappings or runtime state.

These reviewed boundaries are recommendations unless a specific source/tool
contradiction or before/after probe is named above. They are not blanket claims
of standard conformance, Linux origin, or original application recovery.
