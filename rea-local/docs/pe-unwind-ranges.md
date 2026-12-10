# PE exception range declarations

`inspect_pe_unwind_ranges` / CLI `inspect-pe-unwind-ranges` reads one explicit PE
file without an engine or target execution. For x64 PE32+, it decodes every
whole 12-byte RUNTIME_FUNCTION in exception directory 3 and version 1/2 UNWIND_INFO
framing. RVAs remain separate from the complete unsigned 64-bit image base.
Source offsets identify the directory slot, each table row, raw unwind header
and parent descriptor. Section names are display values; `section_index` retains
the original unique owner's identity.

```sh
rea inspect-pe-unwind-ranges ./program.exe --kind chained --limit 64 --json
```

All rows contribute to counts before `kind`, `offset` and `limit` select a page.
Zero limit returns counts only. There is no 4096-row page ceiling; explicit
`max_output_bytes` bounds expanded returned-entry JSON before retention.

A primary entry has primary unwind metadata; its range may still have issues.
Chained descriptors retain the exact parent triple and equivalent-entry count.
An exact source table-record location selects that row. Embedded descriptors
select the lowest original index among exactly equivalent rows; no unique
runtime ownership is inferred. Memoized three-color walks report cycles only
when a source node repeats. A long acyclic path has no arbitrary depth ceiling.

Unsorted starts, adjacent intersections, empty ranges, unreadable/unaligned
unwind data, unknown versions/flags, incompatible flags, missing/mismatched
parents and trailing bytes remain explicit. Unknown versions preserve raw header
bytes; code-count and named flag interpretations remain unavailable. Unsupported
machine directories retain their declarations with null/unavailable decoded
counts. They are not reported as absent or empty. Leaf functions and other
unwind formats can exist without an x64 exception-table entry.

This is metadata framing and relationship recovery. Unwind codes are counted,
not evaluated; frame restoration, handler semantics, dynamic function tables,
actual Windows loading and runtime unwinding remain unqualified. The core layouts
and chain-flag constraints follow Microsoft's
[x64 exception reference](https://learn.microsoft.com/en-us/cpp/build/exception-handling-x64?view=msvc-170).

RVA lookups require one unique declared header/section owner with initialized
source bytes for the whole span. Overlaps, zero-fill and cross-owner spans are
not silently combined. PE header framing is shared with the overlay inspector;
each consumer retains its own admission of referenced ranges.

Resource controls are independent:

- `max_file_bytes`: complete source identity admission, default 64 MiB. Hashing
  streams; safe container coordinates can exceed 4 GiB.
- `max_read_bytes`: actual cumulative positional parser reads, default 64 MiB;
  the whole-source hash pass is separate. A cache window can read beyond one
  requested descriptor, and those bytes count.
- `max_entries`: all declared whole entries, default 2,097,152.
- `max_table_bytes`: typed entry, radix-order and chain-workspace buffer payload,
  default 128 MiB. Required payload is 77 bytes per entry plus 1,024 histogram bytes
  for a nonempty table, admitted before allocation. PE header/index metadata is
  separately bounded by the COFF uint16 section count.
- `max_output_bytes`: returned entry JSON payload, default 16 MiB. Bounded header,
  source, page and limitation metadata are separate.

Smaller pages do not reduce scanning, linking or typed table state. Unchanged
limits reproduce a refusal. A smaller page can reduce only returned-entry
output. Counts-only calls still need the complete admitted scan.

Complete source identity, final descriptor/path validation and failed-close
ownership use REA+'s shared streamed reader. Failures after a complete source
hash retain source-only partial Evidence, unless a complete validated report
preceded failed cleanup. Ordinary Evidence retrieval/export preserves the
records; CLI `--evidence-output` writes a new complete portable bundle.
