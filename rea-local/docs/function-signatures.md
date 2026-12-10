# Caller-authored function signatures

`annotate_native_function` updates one local Ghidra function's name, entry comments
and/or C prototype in one transaction. Signatures are supplied assumptions; the
tool does not recover the original source declaration or execute the target.
Original executable bytes remain unchanged.

```json
{
  "procedure": "0x401000",
  "signature": "double placeholder(double value, int count)"
}
```

The signature's function name is a placeholder. Use the separate `name` field to
rename the function. Omitted fields preserve their current values; empty comments
clear them. A trailing semicolon is optional, including after a line comment.
Write `(void)` for no parameters; an unspecified empty `()` is refused.

The complete inline response includes the formal database signature, signature
source, calling convention and refreshed function dossier. The formal signature
omits storage-derived parameters. A signature edit sets `signature_source` to
`user_defined`. Names and comments can be edited without changing an existing
signature's source. Annotation Evidence has `analyst-inference` authority.

Use unambiguous types already held by the database. Add missing structs, unions,
enums and typedefs with `define_native_data_types` first. Function-pointer
parameters use an existing typedef. Source qualifiers that Ghidra cannot store
appear in `dropped_qualifiers`, with original line/UTF-16 column and zero-based
parameter index (null for the return type). Do not infer dropped qualifiers back
into later database readbacks.

Parsing, comments, rename, prototype application and readback share one rollback.
Unknown/ambiguous types, duplicate or untyped parameters, bodies, directives,
attributes, initializers, multiple prototypes and prototypes that Ghidra would
silently reinterpret are refused. A parser refusal or a later application/readback
failure rolls back the entire edit. Thunks are refused because Ghidra redirects
their prototype to another function. An explicit supported calling convention is
checked against the stored result; otherwise Ghidra retains an existing convention
or assigns the compiler specification's default. `_Noreturn` can set the database
flag; omitting it does not request clearing an existing no-return flag.

The C parser is not cancellable in process. `signature_max_utf16` defaults to
2,048 and admits 1 through 4,096 UTF-16 units. `parenthesis_max_depth` defaults to
8 and admits 1 through 12 levels. Both options require a signature. Resolved
type chains have the shared 256-level storage guard. These conservative ceilings
follow upstream parser-cost/stack probes; they are not local timing guarantees.
Budget failures identify the relevant control and remain non-retryable with
unchanged text/limits. Cancellation retires the owned provider process, preserving
the existing cleanup boundary rather than reusing a running parser.

```sh
rea annotate-native-function ./program 0x401000 \
  --signature 'int placeholder(int value)' --signature-max-utf16 128 \
  --provider ghidra --json
```

Edits invalidate immutable snapshots and Program-generation-bound search cursors.
They disappear on close unless an owned checkpoint publisher acknowledges
`effects.persists_after_close: true`. Configuring a checkpoint alone does not
acknowledge a failed save. An ephemeral provider cannot publish a persistence
claim. CLI returns the complete updated analysis before closing its private
session; `--evidence-output` can preserve its complete portable Evidence.
Read-only selected projects, Windows P0, IDA and providers without this capability
do not admit database mutations. This lane is qualified on macOS with Ghidra
12.1.4; other native hosts and parser-cost maxima remain separate qualifications.
