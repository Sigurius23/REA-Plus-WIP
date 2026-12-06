# Independent MIPS32r2 o32 ET_REL policy review

This is a source review of installed Ghidra12.1.4, frozen upstream reference checks and the local public load-image projection. No JVM, target, tool installation or production edit was performed. Integration authority remains the current local repository; the frozen cache's broader relocation/shared/recordless paths are reference evidence.

## Admission and interpretation

The proposed distinct ELF32 LE/BE ET_REL lane is compatible with an explicitly pinned stock32/default hard-float model or the existing preanalysis private soft-float model. Keep the modern-record requirements, explicit o32 and bounded flags. Require captured identification0/0 and complete ABI/GNU declaration inspection for this new lane; a merely unobserved record is not an inspected absence. Recordless, PIC/CPIC, shared, alternate encoding and old-ISA modes do not inherit admission. Preserve established executable profiles and their partial-coverage policy.

The new mips-relocatable-elf-declarations-v1 selection should use the existing symmetric current-target-or-committed-selection validation. Commit raw header, identification, ABI/GNU sources and private-module authority where applicable. ET_REL is a loader interpretation and analysis coordinate policy, not original runtime placement. Section addresses, EXTERNAL linkage, GP/GOT and inferred prototypes are separate observations.

## Relocation formulas and grouping

The [versioned primary LLVM linker source](https://raw.githubusercontent.com/llvm/llvm-project/llvmorg-20.1.8/lld/ELF/Arch/Mips.cpp) corroborates in-place o32 REL addends, sign extension, low-half writes and the0x8000 high-half carry. The installed Ghidra handler supplies the provider-specific behavior:

| Form | Source-derived expectation for qualified ordinary32-bit cases |
| --- | --- |
| R_MIPS_32 | New word=(S+A) mod2^32, with A from original bytes. |
| R_MIPS_HI16 plus LO16 | AHL=(originalHI<<16)+sext16(originalLO); high=((S+AHL+0x8000)>>16)&0xffff; low=(S+sext16(originalLO))&0xffff. |
| Pair effective value | ((loadedHI<<16)+sext16(loadedLO)) mod2^32 must equal(S+AHL) mod2^32. |
| R_MIPS_26 | Preserve opcode, relocate low26 from(S+A)>>2, and independently reconstruct the decoded target with the upper bits of P+4. |

Ghidra queues HI16 records. A matching LO16 resolves every pending HI16 with the same ElfSymbol identity and compatible relocation family, including HI16s separated by unrelated relocations. The pending lists are cleared at relocation-table boundaries. A later LO16 can be a valid standalone low-half relocation; it does not mean Ghidra revisits a previously removed HI16. The upstream fixture's shared-high effective-address check concerns instructions that reuse a high value, not another importer application of the old HI16 record.

Qualification should check both multiple-HI/one-LO and shared-HI/multiple-LO instruction patterns, a signed-low carry, local and undefined symbols, data pointers and both byte orders. Keep original addend bytes independent from the relocated private memory. Nonallocated overlay/debug relocations are distinct from allocated-section coverage.

## Finding: PARTIAL is not successful pairing

Installed MIPS_ElfRelocationHandler initializes status PARTIAL. HI16 queues and returns that status; a LO16 later modifies the queued high word. At relocation-table end, a dangling HI16 calls markUnprocessed, which invokes markAsError. The generic error helper only writes an import-log entry and Relocation ERROR bookmark; it does not revise the previously recorded table status. Consequently both a successfully paired and an unresolved dangling HI16 can remain PARTIAL.

The local bridge exports the raw relocation status, type, original bytes and current memory bytes. It does not include these deferred error bookmarks/log messages in that row. The schema preserves arbitrary nonempty status strings. Recommendation sent promptly: public ET_REL caveats must say partial/deferred, unsupported and failed relocations can remain unresolved; status alone does not establish a correct link. Do not describe every PARTIAL HI16 as paired/applied or normalize unknown statuses into success. Actual qualified pairs can be verified separately through their source-derived effective values.

## Finding: R_MIPS_26 low-bit agreement is insufficient

The frozen upstream oracle verifies opcode and relocated low26 bits, but not the complete decoded jump destination. Installed Ghidra also masks the field without an explicit region/alignment rejection in this case. Thus an APPLIED row and low-bit agreement alone can hide a target in a different256MiB region.

For the qualified corpus, require S+A aligned to4 and compare `((P+4)&0xf0000000)|((loadedWord&0x03ffffff)<<2)` against the expected32-bit address. Original addend extraction must respect local/section versus global symbol semantics; the handler sign-extends external/global28-bit addends. This is a verifier-strength issue, not a proposal for a broad relocation parser or a claim that an actual imported fixture failed. The parent was notified before native qualification.

## Section placement and synthetic linkage

Installed ElfProgramBuilder packs allocated ET_REL sections whose source sh_addr is zero at arbitrary analysis addresses with source section alignment. Nonzero section addresses can be preserved and affect later placement. Relocation offsets are rebased onto the target section's chosen load address. Unexpected program headers are logged and ignored by Ghidra for ET_REL; REA's declaration reader still needs to inspect their typed ABI sources for consistency. Do not present program-header VAs as established ET_REL runtime mappings.

Undefined symbols can receive artificial uninitialized EXTERNAL block addresses. Ghidra marks that block artificial. Symbol type/function analysis can create a code thunk or data label, but no external implementation, dynamic provider, runtime address or complete prototype is supplied by the artifact. Name-based library archive signatures, such as the frozen powf fixture, are analysis inferences; a typed formal storage check does not prove original prototype recovery or that a callee follows this object's convention.

Even ordinary HI16 processing unconditionally asks getGPValue. Its fallback may allocate a section GOT and use GOT-address+0x7ff0 as a fabricated GP. Therefore -G0 input does not establish that every imported GOT/GP fact comes from original source linkage. GPREL, TLS, GOT, dynamic and cross-mode forms not independently qualified by the corpus remain provider observations. Do not expand target execution or runtime binding authority.

## Original bytes, modified FileBytes and public evidence

Installed FileBytes keeps immutable original buffers and layered modified buffers. Loader memory relocation writes can alter the latter in the private Program. The bridge correctly hashes original and modified FileBytes separately, hashes current mapped memory separately, and exports original relocation bytes beside current memory bytes. Different modified_file/source memory hashes are expected analysis effects, not evidence that the disk object was edited. Source identity must bind to original FileBytes/disk hash, with an explicit unchanged-disk check in the native corpus.

ElfProgramBuilder records relocation results per entry from original FileBytes and can synthesize/initialize memory (including a relocation target in an initially uninitialized block). BSS initialization observed from the importer is not captured runtime zero-state. The local ELF load-image path is observational: it should retain raw mappings, statuses and modified bytes without claiming independent ELF runtime-loader attestation.

## Recommended public caveat boundary

A concise ET_REL limitation can cover loader-assigned section coordinates and synthetic EXTERNAL/GOT/GP; private relocated bytes versus unchanged source; unresolved/unsupported/PARTIAL relocations and status limits; and external definitions/prototypes/runtime bindings remaining unknown. Keep proven fixture formulas as native verification coverage, without promoting every Ghidra APPLIED status or untested relocation kind to conformance. No new status protocol or blanket refusal of existing profiles is required by these source findings.
