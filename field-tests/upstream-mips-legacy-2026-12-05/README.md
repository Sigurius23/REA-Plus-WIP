# Independent MIPS legacy/GNU-attribute controls

This study's producer and separate byte reader import no REA+ parser, provider,
policy, decoder or bridge code. LLVM23.1.6 runs only as a development compiler,
assembler, readelf and objdump. No generated MIPS code, emulator, Arc process,
physical device or provider is run by these producer scripts. Public REA+
qualification is separate work owned by the main task.

The immutable `fixture-oracles.json` has SHA-256
`ddb9e979451faaa2c9e9920878f5e14cf00c0929ed1d0ea491347fc833f45adb`.
It contains 63 inert ELF32 carriers, 977,913 bytes, with policy expectations of
16 admissions and 47 refusals. Expectations are separate from source facts;
passing this independent reader does not establish those provider outcomes.
The original draft and its digest remain preserved. A later actual provider
finding must refine policy in a separate receipt, not rewrite source oracles.

## Compiler and carrier boundary

The installed LLVM has MIPS targets but no ELF linker. Eight variants compile
`controls.c` for both byte orders: MIPS32r2 hard double, FPXX and soft-float,
and exploratory MIPS32r1 hard double. Each original compiler object contains
non-loadable `.pdr` relocations. The exact compiler assembly is retained, and
only `.ent` / `.end` metadata directives are omitted before reassembly together
with the authored caller section. Final carrier-input objects have zero
relocations. The complete original C `.text` bytes are compared with the
reassembled C `.text` bytes and must be equal. Original and final object bytes,
digests, commands, emitted assembly, removed directive line numbers, symbols,
ABI records, relocations and producer output all remain in the receipt.

The ELF wrapper copies code sections without patching, relocation or instruction
rewriting. They are **not source-linked executables**. `.text` maps at 0x11000,
`.text.call` at 0x12000, and source ABI/RegInfo metadata at 0x13000. Non-loadable
metadata and symbol tables are serialized independently. Symbols are retained
source-oracle names, not recovered names from an unrelated application.
The only executable segment is an inert carrier mapping, not a boot or runtime
compatibility claim. Signed C overflow and original calling-prototype recovery
are not established by source labels or successful compiler output.

`caller.S` uses an assembler-resolved PC-relative BGEZAL/BAL to the local
`.Ladd3` label. The source-owned helper adds 3 to `a0` into `v0`. Independent word
readback checks opcode/rs/rt, signed displacement, target = PC+4+imm*4, return
address PC+8 and the exact NOP delay slot. Its caller saves/restores `ra` in a
24-byte o32 frame; restoring `sp` occupies the JR return delay slot. No absolute
JAL relocation is resolved or patched by the wrapper.

The compiler controls include return42/add3, conditional absolute value,
load/add/store, unsigned64 addition, fifth/sixth stack arguments, double
selection/store and hardware double addition. Soft-float omits double addition
to avoid an unprovided library helper; it is a refusal control, not a newly
qualified calling convention. A full MIPS1 C probe fails in LLVM instruction
selection and is retained in `producer-probes.json`; it supplies no MIPS1
qualification. MIPS32r1 compiler controls remain expected refusals for this
initial MIPS32r2 scope.

## Authored GNU and ABI declarations

LLVM23.1.6 rejects `.gnu_attribute`, as the retained probe demonstrates. GNU
metadata is therefore explicitly authored by the independent serializer; the
study does **not** claim it was emitted by Clang. Source code and header/metadata
declarations remain distinct facts. Recordless controls deliberately omit modern
`.MIPS.abiflags` and its program-header source while retaining unchanged code.
GNU FP tag 4=1 or 5 explicitly supplies the candidate legacy declaration; absent
or zero attributes never imply a compatible calling convention.

The controls retain or deliberately vary:

- Modern ABI records and GNU FP declarations: absent, matching or conflicting.
- Both endian compiler inputs, explicit o32 flags, NOREORDER declaration 0/1,
  unqualified PIC/unknown flags and unchanged source identity.
- GNU FP tag 4 and MSA tag 8, repeated equal/conflicting declarations, separate equal or
  conflicting physical GNU sections, and zero/nonzero MSA.
- Compound Tag_compatibility 32 with integer **and** NTBS values. It cannot be
  interpreted as a plain even-tag integer followed by another attribute.
- Unknown strings/integers, non-UTF8 NTBS bytes, values above JavaScript's safe
  integer and uint64 ranges, a tag outside uint64, non-shortest ULEBs, a large
  NTBS and a long noncanonical zero ULEB.
- An opaque foreign vendor body deliberately invalid as scope framing, an
  unknown scope and future format version. Their payloads are not guessed.
- Real zlib ELF32 `SHF_COMPRESSED` GNU metadata, malformed lengths/tags/values/
  strings/compound compatibility data, misleading section names with the wrong
  type, out-of-file sources and partial table/source coverage.
- Modern ABI `SHF_COMPRESSED` section declarations whose raw bytes happen to
  match a valid 24-byte ABI record: both endian, section-only and program/section
  aliases. Those raw bytes must not be reinterpreted as ordinary ABI flags.
- The previously qualified carved-modern-ABI case: complete program ABI source
  with uncaptured section headers. It remains a positive control; unknown
  uncaptured declarations are not silently converted to absence or tightened
  by the new GNU lane.

`producer-readback.json` records independently decoded tables and source ranges,
exact raw encodings, vendor/scope/tag/value byte offsets, compound compatibility
fields and opaque unknown bodies for each fixture. For compressed GNU data it
separately records source encoding and decompressed source facts; this is
supplemental producer evidence, not proof that REA+ supports compressed metadata.
The readback verifies 693 function slices, 51 GNU sources and 53 parsed attribute
records, plus every original/reassembled C text equality and authored branch.

Primary references are the GNU assembler's
[Object Attributes](https://sourceware.org/binutils/docs/as.html#Object-Attributes)
and [MIPS Attributes](https://sourceware.org/binutils/docs/as.html#MIPS-Attributes).
Their documented semantics inform independently authored controls; no parser
implementation is copied.

## Reproduction and ownership

The original study is frozen. To produce another trial, copy `controls.c`,
`caller.S`, `build_fixtures.py`, `verify_producer.py` and `freeze_oracles.py` into
a new directory, then run its scripts there:

```sh
python3 build_fixtures.py --keep-binaries
python3 verify_producer.py
python3 freeze_oracles.py
python3 verify_producer.py
```

The builder writes a new owned temporary binary directory and a draft receipt.
The freeze script requires a passing independent readback and refuses to replace
an existing frozen receipt. Do not run the builder in this original study:
it would rewrite its preserved draft and command-provenance outputs. A new
trial naturally has a different receipt identity because exact temporary paths
and producer invocations are retained. The final target binary directory remains
outside Git for the main task's public provider checks; it is intentionally
retained, not reported as cleaned up.

`producer-build-attempt01.log` / `producer-attempt01.json` retain the initial
receipt-serialization failure: raw authored ULEB bytes needed an explicit JSON
hex projection. Generated target bytes were unaffected. Failed/provisional
binary directories are named by retained ownership receipts; none was silently
removed or folded into the final qualification corpus.
