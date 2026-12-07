# Independent ELF-note corpus

Frozen receipt SHA256:
`4a459e78a68ac74c118fa64c137ba119bb834a2efc47f3464062e083354e2579`.
Fifty inputs:31 provisional accepts/19 refusals under the agreed bounded profile.
The source facts and policy expectations are distinct. No product/upstream
module supplies these byte oracles, and no generated target is executed.

`build_oracles.py` uses struct-based serialization/readback. A separate
direct-offset reader uses `int.from_bytes`, walks source declarations, validates
all hashes, source pins, exact payload ranges and note occurrences, and derives
typed source fields. Its readback verifies1131 source-entry occurrences across
all files, including negative controls with still-readable sources, and222
repeated physical alias occurrences. These counts do not claim that every
negative carrier is a supported ELF. Four original Clang objects provide a real
producer in ELF32/ELF64, each little/big endian. Their note section bytes are
original compiler output, not linked, reassembled or patched instructions.

The receipt retains complete input hex and paths, LLVM23.1.6 commands/version/
output, every source header, declared versus extended table counts and exact
note/owner/descriptor offsets and hashes. The reader adds `typed_fields`,
`expected_provenance` and `table_names` per fixture. A generic descriptor preview
is expected only through64 bytes; canonical GNU build IDs still retain their
full typed hex, including the129-byte control. Physical PT/SHT aliases stay
separate source occurrences and count separately toward max_entries.

Coverage includes GNU build-id, ABI tag, gold version and raw property bytes;
Android modern/legacy identity and malformed fixed-slot content; zero/unknown/
non-ASCII owners; and noncanonical GNU display prefixes (missing terminator,
embedded nonzero suffix, or an extra zero inside namesz). Only exact vendor NTBS
bytes establish typed vendor interpretation. The owner display and complete
owner byte string remain distinct facts.

Linux CORE payloads are explicitly authored data, not historical process-state
observations. Qualified typed controls use little-endian i386 ELF32 or x86_64
ELF64. OSABI3 supplies the declared-linux basis; matching SYSV/unspecified0
requires the explicit assumed-linux-sysv basis. Alien OSABI/version, MIPS,
ELF32/machine62 and big-endian/machine62 controls preserve opaque CORE payloads.
Malformed known CORE descriptors are structurally complete notes; their typed
fields stay unavailable. Source NT_FILE addresses above JavaScript's safe integer
range remain exact hexadecimal strings. Latin-1 filename/path display is paired
with the original descriptor/path bytes.

Structural controls cover PT-only/SHT-only/alias/absent declarations, extended
counts/name index in SHT_NULL section zero, note alignment0/1/4/8, unknown
alignment refusal, note/header/table truncation and length overruns, compressed
note/name declarations, source/entry/decoded representation budgets and zero
entry budget on both absence and presence. Three hundred entries are admitted
by a raised caller budget rather than an inaccessible fixed256-entry ceiling.

LLVM's raw output is preserved independently of policy. The complete note plus
seven zero table-tail bytes is an explicit accepted padding-policy control;
LLVMreadelf warns that it overflows its container. The malformed CORE NT_FILE
control also carries an expected note-payload warning. Neither warning is
relabelled as full LLVM format conformance or a production parser result.

Earlier draft generations are retained for audit. The final source receipt
and its three pinned producer/reader/assembly files must not be rewritten.
`materialize_oracles.py` writes exact frozen bytes at new owned temporary paths
and emits a separate path-remap receipt when original inputs disappear; it never
overwrites the frozen receipt. New path identity must remain explicit in future
CLI/MCP Evidence comparisons.
