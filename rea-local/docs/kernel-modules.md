# Linux module metadata

`inspect_kernel_module` and `rea inspect-kernel-module /absolute/driver.ko`
inspect a stable local file without loading code or opening an engine. The
`linux-classic-module-metadata` profile accepts both ELF classes and byte orders.
ET_REL is applicable to this inspection; it does not prove that the file is a
genuine or loadable Linux module. Other ELF types return `not_applicable`.

The report preserves ordered duplicate `.modinfo` keys, classic 64-byte
`__versions` records, and opaque module/export/init/exit section facts. Every
relevant section declaration retains its original index, exact flags, declared
offset/size, available stored-byte range and SHA256. Names and metadata strings
use a byte-preserving Latin1 projection; their original encoding is unknown.
Duplicate names select the first section in file order and make coverage
partial. This selection rule does not emulate a kernel loader.

Classic version records follow the qualified layout of an unsigned-long CRC
and a name filling the remaining bytes of a 64-byte record. A 32-bit image
retains eight CRC hex digits and a 60-byte name field; a 64-bit image retains
sixteen digits and a 56-byte field. Missing terminators, malformed sizes,
unavailable names, compressed/unbacked sections and declared extended version
tables remain explicit unknowns or partial coverage. Relocations are not
applied. There is no symbol resolution, version-compatibility check or
`struct module`/export-entry decoding.

An appended module-signature trailer supplies exact information-block fields
and an unvalidated PKCS#7 byte range/hash when its framing agrees with the
profile. Even an empty or arbitrary payload can have such framing. This does
not establish DER validity, certificate identity, signed-byte coverage,
cryptographic verification or trust. An absent trailer describes this file,
without proving that another container carries no signature. gzip/xz/zstd
magic yields an unsupported-container observation; no decompression is run
and no claim is made about the payload.

The classic record and trailer layouts were checked against Linux v6.12
[module.h](https://github.com/torvalds/linux/blob/v6.12/include/linux/module.h),
[module_signature.h](https://github.com/torvalds/linux/blob/v6.12/include/linux/module_signature.h)
and the separate
[signature-verification path](https://github.com/torvalds/linux/blob/v6.12/kernel/module/signing.c).
The local metadata inventory deliberately does not implement that verifier or
the kernel's loadability decisions.

Caller controls admit resources before decoding/allocation:

| Input                     | Default | Scope                                                                           |
| ------------------------- | ------: | ------------------------------------------------------------------------------- |
| `max_file_bytes`          |  64 MiB | Complete stable source retained in memory                                       |
| `max_sections`            |  65,536 | Examined section records, including section zero                                |
| `max_entries`             |   8,192 | `.modinfo` records, classic version records and listed export sections combined |
| `max_decoded_bytes`       |  16 MiB | Conservative expanded representation, including examined names and row overhead |
| `max_modinfo_key_bytes`   |     256 | Retained key bytes per record                                                   |
| `max_modinfo_value_bytes` |   4,096 | Retained value bytes per record                                                 |
| `max_raw_bytes`           |   4,096 | Per-record raw-hex retention; range/hash survive larger records                 |

Omitted key/value text is null, named by `omitted_fields` and
`modinfo.omission_limits`, and makes coverage partial independently of syntax.
Raw hex is a redundant byte convenience: its omission alone does not make
coverage partial. Raising a budget increases memory/output; it does not change
transport capacity or establish additional semantic qualification. Repeating
unchanged limits reproduces a capacity refusal. Exact-number/array ceilings and
the host's Buffer representation remain separate constraints.

Use the corresponding hyphenated CLI options, for example
`--max-modinfo-value-bytes 8192`. `--evidence-output /new/parent.json` writes a
portable complete Evidence parent. MCP retains successful Evidence for whole
get/export retrieval. Failures after a stable source read retain only the
`rea.kernel-module-source-read` predicate with `inventory_status: unavailable`;
this is not an empty or partially decoded module inventory. Acquisition failures
retain no invented completed source read. File ownership, cancellation and
failed-close cleanup share the existing artifact resource scope.
