# ELF dependency declarations

`inspect_elf_dependencies` / CLI `inspect-elf-dependencies` reads one explicit,
stable local ELF32/ELF64 ET_EXEC or ET_DYN file. Both byte orders and extended
header numbering are supported. It needs no disassembler or external tool.

```bash
rea inspect-elf-dependencies /absolute/program --json
rea inspect-elf-dependencies /absolute/library.so --max-symbols 300000 --json
rea inspect-elf-dependencies /absolute/program --evidence-output /new/dependencies.json --json
```

The report preserves the order and duplicates of DT_NEEDED, SONAME, auxiliary,
filter and audit names, interpreter declarations and original RPATH/RUNPATH
strings. Search paths keep empty components and token spelling, including
`$ORIGIN` versus `${ORIGIN}`. They are declarations, not paths expanded or
searched on this host. Names keep exact bytes and a reversible Latin1 text
projection; Latin1 is not a claim about their original encoding. Unknown strings
retain offsets, source ranges when available and reasons. Unknown dynamic tags
and full-width flag words remain exact hexadecimal values; signed dynamic tags
also retain their signed decimal spelling.

[The ELF dynamic format](https://gabi.xinuos.com/elf/08-dynamic.html) selects
load-time tables through DT entries. This inspector follows PT_DYNAMIC through
its first complete DT_NULL; the terminator's value is retained and ignored.
SHT-only symbol/string/version sections remain raw section declarations and never
supply missing DT pointers. Matching sections can bound reads. Disagreeing
addresses, bounds or symbol counts produce explicit issues. Virtual mapping uses
exact integers, rejects conflicting PT_LOAD and zero-filled overlaps, and does
not decode SHF_COMPRESSED bytes as ordinary tables. Relevant raw section
addresses, offsets, sizes, flags, links and entry widths are retained even when
unselected. A table `location` is its admitted read window, not a claim that every
byte in the window belongs to a validated table. Individual decoded records
carry exact spans.

The [GNU version layout](https://sourceware.org/gnu-gabi/program-loading-and-dynamic-linking.txt)
qualifies format1 requirement and definition chains, parent names, weak flags,
raw and masked version indices. Undefined dynamic symbols retain binding, type,
visibility, value, size and source location. Import versions distinguish
unversioned, resolved, unknown and ambiguous results. DT_SYMTAB_SHNDX can provide
an explicit extended section index; a missing index table does not establish
that a symbol is defined or that no import exists. Conflicting requirement
indices stay unresolved. Malformed chains retain already read records and mark
coverage partial.

Symbol counts come from matching sections, DT_SYMTABSZ, SysV hash or a qualified
GNU hash bound. Disagreement inspects the common admitted prefix and marks
coverage partial. All symbols, including defined ones, count against the scan
budget. The version-index table's extent is checked against that selected
symbol prefix, including slots for defined symbols. GNU hash bounds are derived
under the normal contiguous bucket-chain layout; hash/name correctness is not
independently proven. Numeric namespace maxima compare decimal components
without unsafe-number conversion. They summarize recorded requirements and do
not establish ABI compatibility, library availability or a minimum OS version.

Caller budgets are independent:

| Input / CLI option                              | Work admitted                                   |  Default |
| ----------------------------------------------- | ----------------------------------------------- | -------: |
| `max_file_bytes` / `--max-file-bytes`           | Whole retained stable source                    | 67108864 |
| `max_dynamic_entries` / `--max-dynamic-entries` | Dynamic rows through DT_NULL                    |     4096 |
| `max_needed` / `--max-needed`                   | Retained NEEDED occurrences                     |     1024 |
| `max_versions` / `--max-versions`               | Inspected version headers and auxiliaries       |     4096 |
| `max_symbols` / `--max-symbols`                 | All inspected symbol slots                      |   131072 |
| `max_imports` / `--max-imports`                 | Retained undefined symbols                      |    65536 |
| `max_hash_entries` / `--max-hash-entries`       | Read hash words                                 |   262144 |
| `max_decoded_bytes` / `--max-decoded-bytes`     | Conservatively charged expanded fields and rows | 16777216 |

Counts can be zero; source and decoded byte budgets must be positive. Source
retention also obeys this Node host's Buffer capacity. There is no separate
fixed filename/string ceiling. Parser scans yield cooperatively. A budget
refusal names the relevant knob; unchanged limits reproduce it. Raising limits
increases memory/output and does not increase MCP transport capacity. This tool
currently delivers complete detail; lower budgets refuse rather than silently
truncate. A semantically partial inventory is still a complete delivery of the
qualified report, with issues and examined coverage. Version-record coverage can
include a header whose revision could not be interpreted, so it can exceed the
number of decoded rows. Coverage never establishes executable loadability.

After a stable read, parse/admission failures retain a separate
`rea.elf-dependencies-source-read` partial observation with the captured path,
SHA-256 and length. Its inventory is explicitly unavailable. Acquisition failures
do not invent a completed source or empty inventory. Successful CLI and MCP
observations share complete Evidence; `--evidence-output` writes a new portable
bundle. Retained MCP Evidence supports normal get/export operations.

No loader, `ldd`, system cache, ambient search path, library acquisition, network,
transitive resolution, relocation binding, `dlopen` tracing or target execution
occurs. Use the existing offline binary layout or native analysis tools for
relocations/code; keep runtime dependency selection as an unknown.
