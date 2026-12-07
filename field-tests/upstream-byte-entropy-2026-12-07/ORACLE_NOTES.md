# Independent entropy oracle scope

Frozen receipt SHA256:
`c3e0fed8d0f372cc1a6150f575d2479e9a6a820814321f8851d0fbee190e1931`.
Nine inert source files supply18 public cases:15 accepts and3 expected refusals.
No product or upstream code is imported and no binary is executed. Binary files
remain under the owned temporary directory recorded by the receipt.

The producer uses64-digit Decimal arithmetic and the count-log identity
`(N ln N - sum(c ln c)) / (N ln2)`. The separate reader reconstructs every file
from its recipe, bins bytes directly and sums floating probability terms. It
verifies all file hashes, source hashes and33,863 selected block ranges. Analytic
controls independently pin entropy0,1,4 and8; a seven-symbol control pins log2(7).
File-wide hash/entropy remain distinct from selected-window blocks/runs.

The threshold series contains these rounding-sensitive full65536-byte blocks:

| File offset | Raw entropy | Reported entropy | Expected class |
| --- | ---: | ---: | --- |
|65536|1.0000252737708437|1.0|low|
|131072|1.00010026721406|1.0001|neither|
|196608|7.19986594735178|7.1999|neither|
|262144|7.199955413541707|7.2|high|

Classification after rounding must produce low offset0/length131072, high
offset262144/length196608, and low offset458752/length128. Intermediate blocks
break runs. The final short block retains its actual128-byte length.

Other cases cover a Unicode/space path, nonaligned windows crossing64KiB reads,
short final blocks, explicit zero-length windows, omitted length at EOF, a
window whose entropy differs from the whole file, and invalid range selection.
The8388864-byte uniform file yields32769 blocks of256 bytes: default
max_blocks32768 must refuse; caller max_blocks32769 admits the same unchanged
bytes. This is a caller budget, not a byte-format maximum.

`expected.blocks` is either a row array or a compact repeated-row description;
`verify_oracles.py::expand_blocks` expands the latter without changing values.
All input/default selectors and expected numeric report fields are retained.
Textual product limitations and provider/Evidence formatting are intentionally
not supplied as source-byte facts.

If local source paths no longer exist, run `build_oracles.py --rematerialize`.
That writes exact bytes at fresh owned paths and a separate path-remap receipt;
it never overwrites the frozen oracle. New path identity must remain explicit.

## Supplemental public run ranking

`top-runs-oracles.json` is a separate immutable supplement, SHA256
`dc8035b68157bc7c77832b4385cdc0c4a26a013d034b31cf50f99e9f76d1a4c8`.
It preserves the original receipt unchanged and supplies one29440-byte source:
115 analytic entropy0/8 blocks forming24 alternating high/low runs with varied
lengths. The ten longest runs include equal-length maxima and a tie crossing the
cutoff: the last included1536-byte run begins at20224; the first excluded run of
the same length begins at22272. Source counts, whole-file entropy, original hash,
complete block/run lists and expected top10 use independent Python arithmetic.

The two-call real SDK capture under `mcp-top-runs/` requests a summary first and
then the evidence bundle. `top-runs-public-verification.json` confirms exact
length-descending/offset-ascending ranking, the ten-result cap, complete115-row
parent retention selected by the observed Evidence ID, unchanged source hash,
and verified empty native lineage. No binary executes. This closes the public
ranking scope deliberately left unclaimed by the main28-call verifier; its
separate retained/inline checks retain their original scope.
