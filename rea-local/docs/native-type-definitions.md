# Caller-defined native types

`define_native_data_types` adds C struct, union, enum and typedef definitions to
an open Ghidra session. These are analyst-supplied assumptions. The tool does not
recover source declarations, apply types to data, or change function signatures.
Original executable bytes remain unchanged.

```json
{
  "declarations": "struct session { int id; char label[32]; struct session *next; };"
}
```

The response gives exact identities under `/rea_caller_defined`, observed sizes,
and `defined` or `unchanged` status. Use `inspect_native_data_type` on each identity
for fields, enum values, packing, alignment and child identities. Follow pointer
and typedef identities separately. Function-pointer members and typedefs retain
named function types with return type, parameters, varargs and calling convention.
Bitfields retain effective width/offset, declared width/base identity and exact
manager-lookup results. A component path need not name a separately registered type.

`source: "caller-defined"` marks the reserved category convention, including after
an owned checkpoint restore. It is not proof of recovered source authority or a
cryptographic history of every edit to an externally authored database. Definitions and their caller-defined readbacks use Evidence authority
`analyst-inference`; the stored layout is observed under those assumptions.
These records stay in the Evidence bundle and do not enter immutable shipped-
artifact snapshot exports. Other
types remain `source: "analysis-database"` with source authority unknown.

## Atomicity and supported C

One transaction covers parsing, dependency validation, storage and readback.
Equivalent repeated definitions are unchanged; differing definitions and collisions
with existing names are refused. A refusal rolls back the entire call, including
Ghidra's parser filling an existing empty composite. Renames and automatic conflict
names are not accepted as successful definitions. Defined dependencies must be in
the same call or unambiguous in the database.

Accepted declarations include named structs, unions and enums, typedefs, recursive
pointers, arrays, bitfields, function-pointer members/typedefs and supported
`#pragma pack` forms. Constants must be single decimal/hex signed-int literals,
optionally negated. Compute expressions yourself and record that derivation.
Includes, macro directives, attributes, storage classes, variables, bodies,
ambiguous types and constructs Ghidra would silently drop or reinterpret are
refused. Function-pointer parameters cannot contain another function declarator;
typedef the inner pointer first. Use `(void)` for no parameters.

Pure qualifiers that Ghidra cannot store (`const`, `volatile`, `restrict`,
`__unaligned`, `__w64`, with accepted Ghidra spellings) appear in
`dropped_qualifiers` with original line and UTF-16 column. Their omission from
stored types is explicit. They must not be inferred back into later readbacks.

## Resource and session ownership

Ghidra's C parser cannot be interrupted in-process. `declarations_max_utf16` defaults
to4096 and can be set from1 through8192 UTF-16 units. The conservative ceiling
comes from upstream parser-cost probes; those timing measurements are not claimed
as local12.1.4 benchmarks. Resolved dependency chains above256 levels are refused
before recursive Ghidra storage. Unchanged text and limits reproduce a budget
refusal; split independent definitions, shorten chains, or explicitly raise the
per-call text bound within its supported range. Request cancellation retires the
owned provider process rather than leaving a parser worker running against a
reusable session.

Types invalidate immutable snapshots and Program-generation-bound search cursors.
With no checkpoint directory, they disappear on close. With
`REA_GHIDRA_CHECKPOINT_DIR`, only `effects.persists_after_close: true` confirms that
the owning publisher saved the edit. A publication failure can leave an in-memory
edit whose saved state is unconfirmed. Read-only selected projects, Windows P0,
IDA and providers without this capability do not admit this operation.

The CLI uses one isolated session:

```sh
rea define-native-data-types ./selected.dylib \
  'struct session { int id; char label[32]; };' --provider ghidra --json
```

It returns definitions before close. For useful later CLI inspections, select an
owned checkpoint directory; otherwise use MCP for a sequence in one session.

## Verification

Run `npm run verify:ghidra:native-type-definitions` with caller-installed Ghidra,
JDK, Apple Clang and LLVM `llvm-dwarfdump` on macOS. The verifier compiles inert
x86-64/arm64 controls, records compiler layouts and DWARF, and uses the public
CLI/MCP for definitions, readback, rollback, persistence, source identity and
Evidence retrieval/export. It never executes the target.
