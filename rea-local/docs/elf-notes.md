# ELF note inspection

`inspect_elf_notes` / CLI `inspect-elf-notes` reads an explicit stable local ELF32
or ELF64 file without running it or opening a disassembler. Both byte orders and
ordinary/section-zero extended table numbering are supported. PT_NOTE and SHT_NOTE
occurrences remain separate, including exact aliases of the same physical bytes.

```bash
rea inspect-elf-notes /absolute/path/program --json
rea inspect-elf-notes /absolute/path/program --max-entries 300 --json
rea inspect-elf-notes /absolute/path/program --evidence-output /new/notes.json --json
```

The report preserves table/entry/descriptor file ranges, complete owner bytes,
descriptor SHA-256 and full descriptor hex up to64bytes. Larger descriptors have
an explicit null preview and retain their full range/hash. GNU build IDs, ABI tags
and gold versions, Android identification, and qualified Linux x86 CORE layouts
have structured interpretations. Unknown descriptors remain opaque; GNU property
bytes do not establish ISA features or runtime hardening. Exact NUL-terminated
owner identity selects the decoder; display text never selects a vendor.

`identification` retains EI_OSABI/EI_ABIVERSION. `core_abi` records the profile and
its basis. Little-endian i386 ELF32 and x86_64 ELF64 layouts are qualified only
with ABI-version0 and OSABI0/3. OSABI3 declares Linux; OSABI0 declares System V
and uses an explicit Linux-layout assumption. Other CORE profiles stay opaque.
Decoded process IDs, mappings and signals are serialized note declarations,
not observations of a currently running process or proof of the original OS.

`max_file_bytes` (default64MiB) admits the entire retained source, `max_entries`
(default128) admits note occurrences including aliases, and `max_decoded_bytes`
(default16MiB) admits expanded representation. Zero entries can check an image
that declares no notes. These caller budgets can be raised; unchanged limits
produce the same refusal. Raising them increases memory/output, not transport
capacity. The source must also fit the Node host's Buffer representation.

Declared note alignment0/1/4 uses4-byte padding and8 uses8. Nonzero short tails,
truncated declarations and malformed framing refuse inspection. Checked zero
tails are padding under this qualified policy; not every external reader accepts
that policy. Compressed note/name sections, other alignment and non-identical
overlapping record interpretations require separate qualification. Ordinary whole
PT_NOTE streams and partitioned SHT_NOTE streams work when their physical record
interpretations match. Aliased hashes and typed scans are computed once while
each returned occurrence is charged to its budget.

No external debug-file search, package catalog lookup, device access or network
is performed. Missing declarations mean observed absence in the completely
examined headers, not proof notes never existed in another container. Source
replacement, native read failures, cancellation and uncertain cleanup remain
typed failures; incomplete reads never become completed note Evidence.
