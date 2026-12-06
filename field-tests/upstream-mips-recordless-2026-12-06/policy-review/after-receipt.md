# Fixed-runtime replay receipt

After the coordinator reported production build2 complete, verify-replay-after.mjs --after passed for both concrete raw and DOL replay cases. Each returns a refusal client before constructing any fake provider client. Total constructed_clients=0 and native_starts=0. No execute operation reached a real Ghidra client, no JVM started and no target file was read.

This confirms the fixed compiled provider's preconstruction interpretation checks for these two inputs. It does not establish a native session result, successful decompilation or returned Evidence. All original before probes/captures and earlier review snapshots matched their manifest commitments before appending this receipt.

Observed refusals:

- raw: Error; {"reason": "The committed raw mapping/language differs from the admitted target; reopen to establish a new profile."}
- dol: Error; {"reason": "The committed DOL header/caller declaration, language or configuration differs from the admitted profile; reopen the selected file."}
