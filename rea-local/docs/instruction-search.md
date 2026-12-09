# Search analyzed instructions

Use `search_instructions` (CLI `search-instructions`) to find an instruction by
mnemonic, operand text or a decoded scalar. This Ghidra operation reads existing
Listing instructions; it does not execute the target, run the decompiler or add
instructions. Other providers report capability unavailability.

```sh
rea search-instructions ./app --mnemonic mrs --operand TPIDR_EL0 --provider ghidra --json
rea search-instructions ./app --scalar 0xffffffffffffffff --provider ghidra --json
rea search-instructions ./app --mnemonic '^b(l|r)?$' --mode regex --procedure 0x100001000 --max-instructions 5000 --provider ghidra --json
```

Supply at least one of `mnemonic`, `operand` or `scalar`. Every supplied criterion
must match the same instruction. Text and scalar may match different operands;
`matched_text_operand` identifies the text match, while `matched_operand` names
the scalar operand when queried, otherwise the text operand.

Literal mnemonic matching compares the complete provider mnemonic. Literal
operand matching searches within each operand separately. Case-insensitive
literal matching uses Java simple Unicode folding; `case_sensitive: true`
(CLI `--case-sensitive`) distinguishes case. Regex mode uses Java regular
expressions and searches each mnemonic or operand, so anchor with `^...$` for
an exact match. Invalid patterns produce a typed refusal; cancellation uses the
existing Ghidra request lifecycle.

Scalars are **strings**, preserving exact decimal or `0x` hexadecimal values
between signed 64-bit minimum and unsigned 64-bit maximum. A leading minus is
allowed; use CLI `--scalar=-1` when a value resembles an option. A query matches
either the signed or unsigned reading of a Ghidra Scalar, including decoded
memory displacements. `scalar_mask` (CLI `--scalar-mask`) applies a nonzero
64-bit hexadecimal mask to both values. Returned scalar facts retain both
readings and the provider's bit width. Address objects used for branch/call
targets are excluded. Split constants, loaded data and runtime register values
are not reconstructed.

Select one `procedure` by symbol or entry address, or inclusive `start`/`end`
bounds within one address space. A procedure uses its complete analyzed body,
including discontiguous ranges. An omitted bound extends to that space's edge.
Without either selection, the query covers loaded, initialized, non-overlay
memory and lists skipped blocks. Explicit ranges can select overlays. The
selection concerns instruction **start** addresses. Data, uninitialized bytes
and bytes lacking a Listing instruction are not searched. For an exact unlisted
location, use `inspect_native_instruction` with explicit `decode_unlisted`; for
encoded bytes use `search_bytes` or original-file `scan_byte_patterns`.

Each match includes its address, containing function or null, mnemonic, ordered
operand representations and exact analyzed bytes. `searched.ranges` describes
the full selected scope, not page-local byte coverage. `searched.instructions`,
`first` and `last` describe instructions evaluated on this page. A negative
result applies only to those analyzed instructions, under that analysis profile.

`limit` defaults to 100 matches. `max_instructions` (CLI `--max-instructions`)
defaults to 100,000 examined instructions, providing an explicit per-request
work budget. Both can be raised to Java's integer/array-index representation
limit, 2,147,483,647; memory and response transport limits still apply. These are
resource controls, not architectural or executable-format limits. Evaluation
stops before the next instruction once either budget is reached. The last page
is complete if no instruction remains. `truncated` specifically reports an
instruction-budget stop; match pagination can be incomplete without truncation.

Continue with `next_cursor` and the same target, profile, query, scope, document
and unchanged analyzed Program generation. Page and instruction budgets may
change. Cursors are opaque continuation coordinates, not authentication tokens.
Metadata edits can invalidate them even when target bytes are unchanged. A
mismatch reports the cursor and does not guess which component changed; remove
the cursor to start a fresh search. Unchanged retries fail identically. A direct
CLI invocation opens a separate analysis session; cursor portability requires
the exact bound analysis identity and generation, and is not guaranteed.

CLI and MCP use the same named input/output contracts and Evidence workflow.
Parameters retain exact scalar spellings, and complete inline Evidence can be
retrieved or exported through the existing bundle tools. Ghidra may start a JVM
and write its private analysis database; the executable is unchanged.

The real-provider lane builds inert x86-64 and ARM64 Mach-O fixtures using the
installed compiler and compares instruction addresses/bytes to installed LLVM:

```sh
GHIDRA_INSTALL_DIR=/path/to/ghidra JAVA_HOME=/path/to/jdk \
LLVM_OBJDUMP=/path/to/llvm-objdump npm run verify:ghidra:instruction-search
```

It checks criteria, scalar widths, pagination, budgets, cursor invalidation,
CLI/MCP Evidence, retention and cleanup. It requires the existing macOS compiler,
LLVM, Ghidra and JDK; no tools are installed and no fixture is executed. Other
architectures, overlays and custom discontiguous bodies require separate
qualification; native Listing support does not by itself establish those claims.
