# Independent integration review

Reviewed the six current source files below and their integration diff on 2026-12-06. No actionable scope, admission, commitment or ownership regression was found. This was a short read-only source review; no native jobs, tests or production edits were performed in this review pass.

## Admission and scope

Processor admission runs before private module resolution. The new modern soft-float branch requires explicit o32/MIPS32r2, FP ABI3 with no CPR1, no CPR2 and the bounded header/general flag policy. GNU declarations must be compatible and fully inspected for this branch. Existing modern hard-float admission reaches its original partial-table policy; the new complete-coverage check is conditional on soft-float. Recordless GNU3 remains explicitly unqualified rather than acquiring guessed modern metadata. PSP's separately qualified FP2 profile stays with its existing owner.

## Profile commitment and launch

The profile commits the private module, exact language/compiler, endian, retained ELF/GNU facts and support-lane identity. The provider client requires the private MIPS commitment exactly when the target has the soft-float shape, validates the strict resource schema and endian/version, and compares header-derived facts and pinned-language selection before constructing the launcher. Unexpected MIPS modules on other targets are refused. The launcher checks the canonical installation root and materializes source-verified resources before JVM launch.

## Ownership and incompatible modes

RV32 and MIPS private modules are mutually exclusive. The private lane rejects Windows, packed checkpoints, existing projects, alternate loaders, PSP and analysis extensions. Fresh import and temporary module files retain the existing session/runtime owner; spawned processes retain the existing owned-process cleanup path and incomplete-cleanup reporting. No new installation mutation authority is introduced.

## Reviewed source pins

These hashes identify the source snapshot reviewed, independently of later coordinator edits or final snapshots.

| Source | Bytes | SHA-256 |
| --- | ---: | --- |
| rea-local/src/ghidra/GhidraMipsProfile.ts | 15553 | afebe426ffa7ec2f9381c02cad14b12b62a4a3040dee14cc1069163c21d68263 |
| rea-local/src/ghidra/GhidraProcessorProfile.ts | 4010 | 5f0867406c85d271cf1d83dadf00387eee015eb7c3c3e891a717149b42201165 |
| rea-local/src/ghidra/GhidraAnalysisProfile.ts | 15016 | 69af1dc4b2c95858128cda9324ec4cdd3fc788719dc4e7d7a6d071838e32dc83 |
| rea-local/src/ghidra/GhidraProviderClient.ts | 47215 | eb6a529dc92f26e7e9251893f35fb18c2c9b8535d5982d0f71ea2a73ef6c64a5 |
| rea-local/src/ghidra/GhidraProvider.ts | 18224 | 3256dca2398ebbc50f2f72ded1116373165e0d364ab35168b4ba396d0dd6e4d6 |
| rea-local/src/ghidra/GhidraLauncher.ts | 32962 | 9a4a703023efb37b885e3b6922ef4b523060dda4bdadb9b7eecad8852876e438 |
