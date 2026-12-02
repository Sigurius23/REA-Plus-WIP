# Devicetree inspection and retained views

Completed 2026-12-02; source work and selected gates started December 1.
This selectively adapts audited upstream REA commit
`f7849cad3fe3bffb207b4dc30f34394978c20297`. It adds target-free
`inspect_devicetree` / CLI `inspect-devicetree` for local FDT v16/v17.
Item 62 and the full Arc investigation remain partially open.

## Result and fixes

The parser reuses the existing FIT structure validator through a format-neutral
budget/failure interface. FIT's public behavior and error vocabulary are retained.
Complete Evidence contains original node/property offsets, every raw property
byte, exact 64-bit reservation declarations, carrier trailing ranges, structural
coverage and explicit derived string/cell/reg/reference candidates. The upstream
256-byte property clipping and fixed internal representation ceilings are absent.
All six caller budget knobs admit their work before representation expansion.

Register sizing uses the immediate parent's declarations or defaults 2/1, rather
than inheriting grandparent counts. Zero-width tuples retain unknown cardinality.
Wide values remain exact hexadecimal strings. Standard phandles take precedence
over legacy fallback; duplicate, conflicting, malformed and unresolved identities
remain distinct. Reserved values follow the disclosed libfdt compatibility
profile. UTF-8 candidates preserve BOM; raw bytes remain authoritative. Alias and
stdout declarations are retained without invented resolution or target validity.

Summary delivery retains the complete parent before projecting fixed-size counts
and qualifications. Devicetree views page nodes, property metadata, reservations,
references, aliases and original limitations. Selected property bytes and derived
strings/cells/reg values use explicit byte/value cursors. Null interpretations
stay unavailable. CLI summary first writes a new portable parent Evidence bundle;
missing delivery/retention is refused before the file read.

Scoped stable reads now keep the same failed file owner for retry/close, preserve
the primary error alongside cleanup uncertainty and preserve permission/cancellation
classification. An arbitrary caller cancellation reason stays cancellation.

## Qualification

The [verification record](upstream-devicetree-2026-12-01/verification.json)
and [runtime/source commitments](upstream-devicetree-2026-12-01/runtime-manifest.json)
bind 1,960 frozen runtime files and 32 source files to source parent
`e775520bbae58d5ce0a1073e5bc05d65880a2ecb`. No target or device was executed.

- 454 selected tests across 43 files pass, including source semantics, malformed
  structure, cancellation/cleanup, public CLI/MCP, retained views and prior firmware.
- 31 independent Python-produced fixtures cover 17 valid and 14 structural
  negatives. Exact raw bytes, offsets, counts, reservation values and selected
  semantic expectations are independently checked. Cases exceed earlier depth,
  node, property and raw-property limits. The separately handwritten token walker
  cross-checks the producer receipt. `dtc` was absent and is explicitly skipped;
  no installation or real-producer conformance is claimed.
- 59 real stdio MCP calls pass their advertised JSON Schemas and named contracts:
  35 successes and 24 expected typed refusals. Text/structured payloads agree.
- 60 current CLI calls pass: 35 complete Evidence matches to MCP and 25 expected
  refusals. The portable summary parent bundle authenticates to the complete parent.
- 67 complete historical firmware Evidence records match exactly, including FIT,
  stored defaults and selected OTA reconstruction. Thirty-eight historical
  snapshots authenticate original captures and original versions of living files.
- Type/lint, documentation and discovery checks pass; all 1,006 tests are discovered
  once. Package verification checks the installed CLI/MCP surface, 209 tools and
  six prompts. Six recorded ownership lineages are verified empty after shutdown.

The first development gate exposed a readonly test fixture assignment; it was
fixed. Early JavaScript boundary tests could not write the existing Swift compiler
cache under the sandbox; the qualified 454-test repeat had the required access.
Intermediate logs, failed attempts and final results remain separate.

## Arc regression and provenance

The static regression uses the same pinned 80,498,448-byte arm64 Arc artifact,
SHA-256 `6056139d78d9be98d2da8e64b2e7aab7c2946a130df392fa19af39a77963d578`,
seeds and partial Ghidra analysis policy. The complete reducer observation is
identical: 2,518 instructions / 10,072 instruction bytes.

The old checkpoint generation was unavailable. The first run analyzed afresh;
the repeat used a newly published generation. Their checkpoint sources and
dependent profile/Evidence digests correctly differ from the historical capture.
Every other complete Evidence field matches. The
[comparison](upstream-devicetree-2026-12-01/arc-verification.json) records these
differences rather than claiming whole Evidence identity across profiles.

The first export refused an inherited historical output path because the file
already existed; it was not overwritten. The four-call qualified repeat used a
new path and completed export/close. Both attempts shut down with verified empty
owned lineages. This was a qualification-plan repair, not an Arc parser change.
Arc and its helpers were not launched, and no account, profile or service was used.

## Scope and next work

Bindings, overlays, address translation, device presence and actual runtime
configuration remain unknown. Synthetic fixtures do not establish physical-device
acceptance. Compressed/source-dependent OTA, unknown operation 14, signatures and
source-image verification, recursive expansion and raw CPU/board qualification
remain outside this slice. Continue item 62 with raw-image/RISC-V, expanded MIPS
and PowerPC/DOL lanes, followed by remaining overlapping tool groups. Full Arc
persistence/features and Client unknown revision 3 remain open.

Format rules were checked against
[DTSpec v0.4](https://github.com/devicetree-org/devicetree-specification/tree/v0.4)
and the reserved-handle profile against
[libfdt v1.7.2](https://github.com/dgibson/dtc/blob/v1.7.2/libfdt/libfdt.h).
The independent producer receipt records the precise primary-source profile.
