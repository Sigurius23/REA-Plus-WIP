# Byte-entropy inspection

Use `inspect_byte_entropy` (MCP) or `rea inspect-byte-entropy PATH` (CLI) to
measure Shannon byte entropy without executing the file or acquiring tools.
The file-wide SHA-256 and `file_entropy` cover every byte. `offset` and `length`
select only the block/run reporting window; even an empty window reads the file.
Blocks begin at the selected offset and the last block retains its actual length.

```bash
rea inspect-byte-entropy /absolute/path/firmware.bin --block-size 4096 --json
rea inspect-byte-entropy /absolute/path/program --offset 65537 --length 131073 --json
rea inspect-byte-entropy /absolute/path/program --detail summary --evidence-output /new/entropy.json --json
```

`block_size` is an exact power of two from256 to65536, default4096. Entropy is
reported in bits/byte, rounded to four decimal places. Adjacent blocks whose
reported values are at least7.2 form high runs; values at most1.0 form low runs.
Intermediate blocks break runs. These are distribution thresholds, **not an
encryption/compression detector**. Small blocks can underestimate entropy.
Empty input has entropy0 by convention, after confirming the admitted extent.

`max_blocks` / CLI `--max-blocks` defaults to32768 retained block rows. The reader
checks the selected extent before allocating/reading bytes. Raise that caller
budget, increase block size or shorten the window if refused; unchanged limits
produce the same refusal. Raising it increases retained memory and output size;
it does not increase MCP transport capacity or reduce full-file I/O. Reads use
bounded chunks and cancellation can stop the scan. Native read errors, unstable
identity/path changes, permission failures and incomplete cleanup stay explicit.

Complete detail returns full Evidence. Summary retains the full parent in the
MCP session and returns file/window statistics, counts and the ten longest runs
(length descending, offset ascending). Use `get_evidence_bundle` or
`export_evidence_bundle` for the full series. Summary is also available through
`inspect_analysis_view` with retained or portable inline Evidence. CLI summary
requires a new `--evidence-output` bundle path because the process then exits.

Evidence preserves the caller path and selectors, whole-file digest, reader
identity, derived confidence, exact offsets and limitations. The operation reads
regular files, follows caller-selected symlinks, and checks the descriptor and
selected path before publishing stable observations. No active binary, engine,
device, app launch or network access is needed.
