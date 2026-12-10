# PE appended-byte inspection

Use `inspect_pe_overlay` with an explicit local PE32/PE32+ path, or:

```sh
rea inspect-pe-overlay ./selected.exe --section-limit 96 --json
```

The reader reports the maximum of `SizeOfHeaders` and contributing declared
`PointerToRawData + SizeOfRawData` extents. Every section is scanned. Pure
uninitialized sections and zero raw sizes do not extend that boundary. Bytes
following it are reported as half-open original file spans. Section slack stays
inside the declared image extent and is not reported as appended data.

The certificate directory uses a file pointer rather than an RVA. The tool
checks its extent, header overlap, eight-byte alignment and directory size. It
separates that declared table only when wholly in the appended span. Malformed
and boundary-straddling declarations remain explicit, with their trailing bytes
classified as ordinary ranges. This follows the coordinate rules in Microsoft's
[PE specification](https://learn.microsoft.com/en-us/windows/win32/debug/pe-format#the-attribute-certificate-table-image-only).
It does not decode WIN_CERTIFICATE records or verify Authenticode integrity,
trust chains or signed digest coverage.

Ordinary ranges include complete SHA256, a leading16-byte prefix, entropy over
at most their first4096 bytes (rounded to four decimal places), and bounded ZIP/PE/ELF/Mach-O/gzip signature hints.
These hints do not validate embedded objects or identify packers. Reported
rounded pointers retain the upstream loader-model calculation; actual Windows
loader behavior is not qualified by this reader.

`section_offset` / `section_limit` select original section indices. The default
limit is96; zero returns counts without section rows, and callers can select any
of the65535 possible section records. The image boundary is independent of the
page. `section_coverage` describes returned section rows, not partial calculation
of the boundary.

`max_file_bytes` defaults to64 MiB and admits complete streamed source identity.
It can be raised explicitly; container coordinates are exact safe integers,
including sums of PE dwords above4 GiB. Section tables are bounded by the COFF
uint16 count, and ordinary range hashing reads at most1 MiB per allocation.
The identity pass reads the whole source; ordinary range hashes require another
pass over those spans. Smaller section pages do not reduce that work. Unchanged
file admission limits reproduce a refusal.

Directory-overcount anomalies preserve declared and physically available counts,
plus the exact original count-field offset. Other unused header semantics are
outside this boundary inspection.

No target is executed or loaded into a native engine. The file owner rejects
symlinks/special files, verifies final identity and retains failed-close ownership.
Failures after a complete source hash preserve source-only partial Evidence,
unless a complete validated report preceded failed cleanup. Use ordinary
Evidence retrieval/export for retained records. CLI `--evidence-output` writes a
new portable complete bundle.
