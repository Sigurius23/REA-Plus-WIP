# ELF unwind range declarations

`inspect_elf_unwind_ranges` / CLI `inspect-elf-unwind-ranges` reads one explicit,
stable local ELF32/ELF64 file without a disassembler or target execution. It
qualifies serialized `.eh_frame` / `.eh_frame_hdr` metadata under the recorded
`gnu-lsb-eh-frame` profile. Both byte orders and ordinary/extended table numbering
are supported. ET_REL retains an explicit unapplied-relocations issue.

```bash
rea inspect-elf-unwind-ranges /absolute/program --json
rea inspect-elf-unwind-ranges /absolute/program --offset 256 --limit 256 --json
rea inspect-elf-unwind-ranges /absolute/program --evidence-output /new/unwind.json --json
```

The report preserves every selected or ignored named frame/header declaration,
PT_GNU_EH_FRAME aliases, declared addresses/sizes/storage flags and available
source spans. Distinct duplicates make coverage partial; one matching alias
needs one decode. Encoded, NOBITS, truncated or unavailable payloads remain
explicit. Section-name uncertainty cannot establish named-section absence.
`.debug_frame`, `.ARM.exidx` and `.sframe` declarations are retained when named;
their payloads are outside this decoding profile. Complete profile coverage does
not establish complete unwind metadata, all functions or runtime behavior.

Records retain physical ranges and hashes, including rejected CIE/FDE records,
terminators, zero-initial entries and indirect starts. CIE versions1/3 preserve
augmentation bytes, exact decimal alignment/register operands, pointer/LSDA
encodings, personality declarations and signal/B-key flags. Unknown augmentation
letters or versions leave dependent interpretation unavailable. CFA instructions
retain ranges and hashes; they are not evaluated. LSDA contents are not decoded.
An FDE range can overlap or split a function and does not by itself establish
function ownership, reachability or a valid machine-code boundary.

The [LSB EH format](https://refspecs.linuxbase.org/LSB_5.0.0/LSB-Core-generic/LSB-Core-generic/ehframechpt.html)
and [GCC encoded-pointer consumer](https://gnu.googlesource.com/gcc/+/refs/tags/releases/gcc-13.3.0/libgcc/unwind-pe.h)
provide the qualification references. Ordinary and extended record lengths keep
the `.eh_frame` four-byte CIE ID/backward pointer. LEB operands retain qualified
64-bit integers, including valid ten-byte signed padding; overflow is not wrapped
into an address. FDE sizes remain exact nonnegative serialized scalars. Negative
sizes are unqualified. Pointer fields keep original bytes, decimal operands,
encoding, selected base, derived address, wrapping and resolution status.

[GCC's internal pointer type](https://gnu.googlesource.com/gcc/+/refs/tags/releases/gcc-13.3.0/libgcc/unwind-generic.h)
uses native pointer width. Null detection in this profile follows that conversion
before adding a relative base or treating a field as indirect. A wide ELF32
operand that becomes zero therefore remains null. Resolved addresses and range
ends wrap at ELF width; `wraps_address_space` makes a wrapping interval explicit.
Indirect values name pointer slots and are never followed. An indirect FDE start
cannot supply a function range. A zero LSDA field remains a source-bound null
pointer declaration. Zero FDE starts are omitted under the GNU
discarded/unrelocated-entry profile, without claiming their original cause.

PC-relative fields use an unambiguous file-to-virtual mapping. Overlapping
PT_LOAD declarations and zero-filled conflicts leave interpretation unknown.
A non-ALLOC section's sh_addr is preserved as raw metadata; an admitted PT_LOAD
can supply its actual read-view address and physical aliases. Section-only
SHF_ALLOC translation is a declaration-based fallback; it does not
establish loadability. Data-relative header fields use the header address;
frame fields use an observed GOT base. GOT selection prefers unique DT_PLTGOT,
then `.got.plt`, then `.got`; text selection prefers unique executable PT_LOAD,
then `.text`. Candidates and chosen sources remain in `bases`. Missing or
conflicting selected-priority bases stay unresolved. Vendor/FDPIC bases and
actual runtime load slides are not established.

Header agreement requires a complete decoded table, increasing initial-location
order, matching starts/count, distinct corresponding FDE addresses and the same
frame pointer. Merely sorting two equal sets does not validate search order.
Omitted count/table encodings leave comparison unavailable without inventing
absence. Wide counts remain exact; short rows or unresolved indirection remain
partial. A header-only frame uses a qualified PT_LOAD window and stops at a
terminator, a complete sorted index bound, or the first undecodable record.
The report records that extent and stop reason. Reading only indexed records
does not establish additional unindexed frame contents.

All admitted records are scanned before `offset`/`limit` selects a page. Raw
record provenance and totals cover that scan; `cies` contains exactly the CIEs
referenced by the returned ranges. Exact-start symbol annotations prefer FUNC,
then IFUNC, then NOTYPE, with `.symtab` breaking ties. IFUNC names identify a
resolver. Compressed/missing names and unsupported extended symbol ownership
remain unknown. Names preserve full admitted bytes with reversible Latin1 text;
Latin1 does not identify their original encoding. There is no fixed65,536-byte
name ceiling. Each page re-reads a stable source; compare artifact SHA-256 across
pages because this is not an atomic multi-invocation snapshot.

| Input / CLI option                              | Work admitted                                                     |  Default |
| ----------------------------------------------- | ----------------------------------------------------------------- | -------: |
| `max_file_bytes` / `--max-file-bytes`           | Whole retained stable source                                      | 67108864 |
| `max_ranges` / `--max-ranges`                   | CIE attempts and, separately, FDE attempts                        |     8192 |
| `max_records` / `--max-records`                 | All retained record occurrences, including terminators/rejections |    16384 |
| `max_symbols` / `--max-symbols`                 | All inspected symbol slots across tables                          |   131072 |
| `max_header_entries` / `--max-header-entries`   | Decoded search-row work                                           |     8192 |
| `max_dynamic_entries` / `--max-dynamic-entries` | Dynamic rows inspected for GOT declarations                       |     4096 |
| `max_decoded_bytes` / `--max-decoded-bytes`     | Charged expanded fields, names, records and working indices       | 16777216 |
| `offset` / `--offset`                           | First decoded range on this page                                  |        0 |
| `limit` / `--limit`                             | Returned ranges                                                   |      256 |

Byte budgets must be positive; work-count budgets can be zero. `limit` must be
positive so a next-page cursor makes progress. Source retention also obeys this
Node host's Buffer capacity. Limits follow caller admission and representation
constraints; increasing one does not raise another or MCP transport capacity.
Scans yield cooperatively. Refusals name the responsible knob and explain that
unchanged limits reproduce them. Expanded charges are conservative work/
representation accounting, not an exact measured-heap guarantee.

After a stable source read, parse/admission failures retain a separate
`rea.elf-unwind-source-read` partial observation with identity and inventory
unavailable. Acquisition failures do not invent a completed source. Successful
CLI/MCP workflows share page Evidence, retained get/export and optional new
portable CLI bundles. No loader, target process, external debug file, filesystem
search, indirect memory dereference or network access occurs.
