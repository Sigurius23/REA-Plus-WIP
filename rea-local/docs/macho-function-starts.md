# Mach-O function starts and data in code

`inspect_macho_function_starts` reads serialized `LC_FUNCTION_STARTS` and
`LC_DATA_IN_CODE` declarations from a stable, explicitly supplied file. It uses
no disassembler, does no implicit file lookup and never executes the image.

```sh
rea inspect-macho-function-starts ./program --limit 0 --max-file-bytes 134217728 --json
rea inspect-macho-function-starts ./universal --architecture arm64 --kind starts --json
rea inspect-macho-function-starts ./universal --slice-index 1 --offset 64 --limit 64 --json
```

MCP takes an absolute `path`; CLI resolves a relative path on the invoking host.
A universal file requires `architecture` or its original `slice_index`. CPU
families can occur more than once, so ambiguous family selection requires an
index. If both selectors are supplied, both must match. Thin images do not take
universal selectors. The selected original index, container range, raw CPU
identifiers and alignment are retained. Table/header identity, source bounds and
nonoverlapping slice extents are checked. Unknown CPU families can still have
explicitly selected metadata; no ISA or ABI compatibility is inferred.

The complete source is hashed through one regular-file descriptor. Parsing
borrows that descriptor and reads bounded windows. Final descriptor/path state
must match admission before an inventory is published. Symlinks and special
files are refused; permission failures retain native attribution. A parse or
budget failure after hashing retains only source-hash facts. Failed descriptor
cleanup keeps its owner and blocks another read until cleanup succeeds. A full
report survives failed cleanup only after its schema, identity, selection and
source ranges were validated.

## Interpreting the declarations

The function-start stream contains unsigned 64-bit ULEB128 deltas, terminated by
zero; subsequent padding must be zero. Addresses here use the first `__TEXT`
segment's VM base, matching LLVM's dumper. A missing, conflicting or different
Mach-header base makes coverage partial. On ARM32, the delta accumulator retains
the Thumb tag, while `vmaddr` clears bit0 and `thumb` preserves it. A wrapped,
nonincreasing code address or start outside executable segments is retained with
issues and stops further start decoding. Invalid starts cannot become owners.
See [LLVM's dumper](https://github.com/llvm/llvm-project/blob/main/llvm/tools/llvm-objdump/MachODump.cpp)
and [Apple's delta validation](https://github.com/apple-oss-distributions/dyld/blob/main/mach_o/FunctionStarts.cpp).

Each start retains its original index, exact code address, section name and
encoded delta's container byte range/value. Section lookup chooses the smallest
containing declared section, breaking ties by declaration order. Names use a
byte-preserving Latin1 projection of the fixed-width fields; original text
encoding is not asserted.

Data-in-code entries retain the raw32-bit offset, 16-bit length and kind, source
range and mapped VM address or null. Their offset is relative to the mapped
Mach-header address; an object file (`MH_OBJECT`) uses base0. SG_HIGHVM is honored
when identifying that mapped header. Known kind names are `DICE_KIND_DATA`,
`JUMP_TABLE8`, `JUMP_TABLE16`, `JUMP_TABLE32` and `ABS_JUMP_TABLE32`; unknown values
stay numeric alongside `raw_kind`. See [Apple's layout](https://github.com/apple-oss-distributions/xnu/blob/main/EXTERNAL_HEADERS/mach-o/loader.h)
and [linker encoding](https://github.com/apple-oss-distributions/ld64/blob/main/src/ld/LinkEdit.hpp).

`owner` is the greatest **valid decoded preceding start**, with its index. This
is a candidate relationship. It does not prove a containing function, extent,
reachability or runtime ownership; missing starts and disputed bases can change
that interpretation. A missing data command does not prove the bytes are code.

Each command preserves its declared slice-relative offset/size, derived container
coordinate and available in-slice source range. Declared ranges outside the slice
remain partial; another slice's bytes are never borrowed. The first repeated
command is selected for decoding; later commands contribute issue counters.
Nonstandard command sizes, duplicate segments, misplaced/truncated tables,
malformed integers, missing terminators, nonzero padding, unsorted data offsets,
zero lengths, unmapped entries and section crossings retain partial coverage.
An object can legitimately have no `__LINKEDIT` segment.

`coverage.total_starts` means decoded starts, including a retained invalid last
start. After a stopped decode it is a known prefix count, not a complete function
count. `starts_bytes_examined` and `data_bytes_examined` describe semantic table
coverage; `parser_read_bytes` measures actual positional reads including bounded
lookahead. The source hashing pass is separate. Neither an empty page nor a null
next offset proves a partial table's unread suffix is empty.

## Paging and budgets

`kind` selects `all`, `starts` or `data`. `offset` and `limit` apply independently
to each selected table. Every admitted entry is checked and counted, but only
page rows are retained. `limit: 0` returns counts and coverage. Nonempty pages
return their respective next offsets. Requests beyond the decoded count return
empty pages. Source identity is rechecked on every request; pages from changed
sources must not be combined.

All resource controls are explicit:

| Parameter              |   Default | Admission                                 |
| ---------------------- | --------: | ----------------------------------------- |
| `max_file_bytes`       |    64 MiB | Complete source identity pass             |
| `max_read_bytes`       |    64 MiB | Cumulative positional parser reads        |
| `max_structure_bytes`  |    16 MiB | Declared FAT/load-command table size      |
| `max_metadata_entries` |    65,536 | FAT, command, segment and section records |
| `max_entries`          | 2,097,152 | Starts plus complete data-in-code entries |
| `max_output_bytes`     |    16 MiB | Retained rows and final serialized report |

CLI spells those parameters with hyphens. Raise a named parameter or select a
smaller source/metadata table when its admission fails. A smaller returned page
can also resolve `max_output_bytes`; every admitted declaration is still scanned.
Unchanged limits reproduce the refusal.
The reported next-step requirement can be a lower bound while a complete total
remains unknown. Larger limits increase work or memory, and do not increase MCP
transport capacity. Parse windows are at most64 KiB, independent of declared
payload length. Limits are resource policies, not executable-format limits.

Container/source positions use exact JavaScript-safe integers; virtual addresses
and decoded deltas remain hexadecimal strings. The 32-bit link-edit fields do
**not** restrict FAT64 container coordinates or their arithmetic to4 GiB. Returned
page length has JavaScript's array-index representation bound. Actual filesystem,
heap and transport limits remain separate.

CLI and MCP share the same service and named contracts. Complete Evidence is
returned inline and can be retrieved/exported through the bundle tools. CLI
`--evidence-output` writes a new portable complete bundle. The schema/source
fence runs before a successful or retained cleanup-partial inventory is created.
