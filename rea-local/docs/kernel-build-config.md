# Kernel build configuration

`inspect_kernel_build_config` / CLI `inspect-kernel-build-config` reads one explicit
local file under `linux-ikconfig-gzip-v1`. It hashes the complete admitted file
with bounded positional reads, searches for a Linux banner and embedded IKCFG
metadata, and never boots or executes image code. An ELF magic prefix is a
format indicator for this scanner, not full ELF or kernel validation.

A config is accepted only when `IKCFG_ST` immediately precedes a gzip member,
the member passes header/CRC32/ISIZE checks, its output satisfies the supported
UTF8 config grammar, and `IKCFG_ED` immediately follows the member. Literal
markers are insufficient. Duplicate options retain order; numeric lexemes
retain their original spelling because symbol types and numeric bases are
unobserved. String escapes decode quote/backslash only. Comments and original
config bytes contribute to its SHA256; the returned option page is structured
metadata, not original source text. A comment-only candidate is not accepted.

The framing was checked against Linux v6.12
[configs.c](https://github.com/torvalds/linux/blob/v6.12/kernel/configs.c) and
[extract-ikconfig](https://github.com/torvalds/linux/blob/v6.12/scripts/extract-ikconfig).
Unlike that shell script's broader decompression attempts, this profile inflates
only a gzip payload admitted by x86 setup-header fields (boot protocol2.08 or
later). Other whole-file/payload codecs are explicit unsupported observations.
See the [boot protocol](https://docs.kernel.org/arch/x86/boot.html) and
[RFC1952](https://www.rfc-editor.org/rfc/rfc1952.html) for the serialized layouts.

Locations carry `space: file` or `space: inflated_payload`. Inflated payloads
have their own SHA256, size and original gzip member range/hash. Those locations
must not be treated as offsets into the original image. The declared payload
size is preserved even when only its first gzip member is interpreted; trailing
stored payload bytes are not additional decoded members in this profile.

Banner fields are heuristic target-derived text. A possible terminated banner
exceeding the caller's retention limit stays unknown, with an omission count;
raising that limit can recover it. Neither a banner nor a valid config proves
a genuine/loadable image, the configuration of a running kernel or hardware
behavior. Earlier candidates skipped by an output limit keep coverage partial
even if a later config is accepted.

| Caller input             | Default | Scope                                                                                  |
| ------------------------ | ------: | -------------------------------------------------------------------------------------- |
| `max_file_bytes`         |  64 MiB | Full source size; hashing/searches stream the file                                     |
| `max_config_bytes`       |   4 MiB | Inflated output of one config candidate                                                |
| `max_payload_bytes`      | 128 MiB | Inflated gzip payload inside x86 bzImage                                               |
| `max_compressed_bytes`   |  16 MiB | Stored bytes admitted for a candidate/payload decode                                   |
| `max_candidates`         |      16 | Config candidates attempted before an incomplete search result                         |
| `max_total_config_bytes` |  16 MiB | Cumulative config inflation/work; failed inflates conservatively spend admitted output |
| `max_decoded_bytes`      |  64 MiB | Conservative text/row/page representation admission                                    |
| `max_entries`            |   8,192 | Parsed options before filtering/paging                                                 |
| `max_banner_bytes`       |     512 | Retained printable banner candidate size                                               |
| `offset`, `limit`        |  0, 256 | Matching option page                                                                   |
| `name`                   | omitted | Exact option-name selection, retaining duplicates                                      |

Zero candidates, total config work or entries are meaningful caller choices;
byte capacities and the page limit are positive. Exhausted candidate/total-work
controls return incomplete coverage with `stopped_by`. Other decode refusals
are typed capacity errors. Raising unchanged limits is the required input
change for a capacity retry; an unchanged retry reproduces it. Larger limits
increase memory/work/output, and host representation ceilings remain separate.
No fixed file/page/config maximum is presented as a Linux format rule.

All admitted config options are parsed before name selection and paging.
`option_count` and `matched_count` describe those respective sets. Compare
artifact and config digests across pages. `coverage.search_space_bytes` names
the admitted search boundary, not measured I/O or proof every byte was scanned
before a first-match return. A complete report is complete for this selection
and profile, not a reconstruction of every config or banner in an image.

CLI uses hyphenated options, for example `--max-compressed-bytes 33554432`.
`--evidence-output /new/parent.json` writes a portable parent. Omitted delivery
remains complete inline; this integration does not adopt upstream v7's implicit
summary default. MCP retains successful pages for whole get/export retrieval.

The descriptor stays owned until parsing and final identity checks finish.
Post-hash failures can retain `rea.kernel-config-source-read` with
`inventory_status: unavailable`. That proves only the completed stable hash
pass. A completed validated report can survive unconfirmed close as partial
Evidence on a typed cleanup error. Unconfirmed descriptor ownership is retained
for explicit cleanup; it is never treated as released.
