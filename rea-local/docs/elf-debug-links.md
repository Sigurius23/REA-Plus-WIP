# ELF separate debug-file declarations

`inspect_elf_debug_link` / CLI `inspect-elf-debug-link` reads a stable, explicitly
selected ELF32/64 file without an engine. Both byte orders and ordinary/extended
header numbering are supported. Add `candidate_path` / `--candidate-path` to
compare one explicitly selected file. Target-derived filenames and lookup paths
are never opened; there is no filesystem search, debuginfod request or execution.

```bash
rea inspect-elf-debug-link /absolute/program --json
rea inspect-elf-debug-link /absolute/program --candidate-path /absolute/program.debug --json
rea inspect-elf-debug-link /absolute/program --evidence-output /new/debug-links.json --json
```

The report preserves named `.gnu_debuglink`, `.gnu_debugaltlink` and
`.gnu_debugdata` declarations with original section indices, declared offsets,
physical ranges and stored SHA-256. Names retain exact bytes and Latin1 text;
that projection does not establish their original encoding. Duplicate, NOBITS,
compressed and out-of-file declarations retain explicit malformed/unsupported
states. Incomplete section names cannot establish absence or unique linkage.

The [GDB format](https://sourceware.org/gdb/current/onlinedocs/gdb.html/Separate-Debug-Files.html)
places the four-byte debuglink CRC after the terminated name and section-relative
alignment padding, in the ELF's byte order. Padding values are not required to
be zero. This reader qualifies a CRC only when it ends the section; trailing
bytes make the facet malformed. Altlink instead stores its build ID immediately
after the NUL, with no alignment padding. Only the six-byte XZ magic is checked
for debugdata; no stream validation, decompression or symbol recovery is implied.

GNU build IDs use the existing qualified note parser. Exact owner bytes select
GNU; PT/SHT aliases stay distinct sources and duplicate identical IDs select one
value. Conflicts and empty or unqualified declarations select none. Unknown note
interpretation is not absence. No fixed4096-byte filename or256-byte build-ID
ceiling is claimed as a format limit. Short IDs remain declarations without a
claim that every external debugger accepts them.

Lookup strings include conventional build-ID, same-directory, `.debug` and global
GNU directory paths, plus a qualified alt build-ID string. These are untrusted
derivations, not observations that files exist or the current debugger's search
configuration. Path-looking names suppress directory-derived strings.

An explicit candidate receives a full SHA-256 and GNU CRC32, even when it is not
ELF. Candidate `.debug_info` / `.symtab` states report named declarations, not
valid DWARF/symbol contents or compatibility. Source and candidate reads are
individually stable, sequential captures; no atomic two-file snapshot is claimed.
Only the source's ordinary GNU build ID and valid debuglink CRC are compared;
the altlink ID is a separate declaration.

- `matches`: both checks are comparable and match.
- `partial_match`: one check matches and the other is unavailable.
- `does_not_match`: at least one comparable check differs.
- `cannot_verify`: neither check is comparable.

These checks establish consistency with declarations, not authenticity, semantic
equivalence or usable debug information. Missing candidate files, read failures,
source changes and read-budget refusals return typed failures with completed
image-only partial Evidence. Its `incomplete` candidate phase is not success.

`max_file_bytes` and `max_candidate_file_bytes` independently bound fully retained
reads (each default64MiB), subject to the Node Buffer representation. There is no
large-candidate prefix fallback. `max_entries` (default128) admits note occurrences
per file, including aliases; zero can inspect an image with no notes.
`max_decoded_bytes` (default16MiB) is shared across image/candidate names, note
interpretations, report rows and derived strings. Admission occurs before
expansion; the reused note parser also charges unrelated qualified note fields.
Candidate note-budget failures can leave its build-ID unknown while its complete
CRC/SHA remain available. A whole output/admission failure keeps the completed
image report with the typed error. Unchanged limits reproduce the refusal;
raising them does not raise MCP transport capacity. Complete CLI/MCP Evidence
and portable exports preserve caller parameters and all qualifications.
