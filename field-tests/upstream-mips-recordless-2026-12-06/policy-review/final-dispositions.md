# Source review disposition ledger

Read the current source after the parent's fixes on2026-12-06. All observations here are source-derived unless the constructor-only before probe is named. No JVM, target read or target execution occurred.

| Finding | Current source disposition |
| --- | --- |
| MIPS-I plus FPXX contradicts GNU's minimumISA | New assumed-o32 admission explicitly refuses MIPS-I/GNU5. |
| ELF identification carries another ABI declaration | Parser retains raw bytes7/8 only in MIPS metadata. New legacy requires captured0/0 and commits both; established modern profiles remain unchanged. |
| Incomplete attribute inspection can carry limitations | New legacy additionally requires inspection.limitations empty alongside complete table coverage and source interpretation. |
| Legacy commitment replayed onto nonlegacy target | All five header-pinned ELF selection owners trigger comparison from current target OR committed selection. |
| Raw commitment replayed onto ELF target | Guard now triggers from current raw format OR committed target_format/raw_binary. Current nonraw target refuses before language access or client construction. |
| DOL commitment replayed onto non-DOL target | Guard now triggers from current DOL format OR committed target_format/gamecube_dol/dol-header-map-v1 selection. A non-DOL target refuses before reading its DOL map. |

The raw and DOL counterexamples were independently observed at the compiled provider constructor boundary before the fixes: each constructed one fake client, with zero native starts. These do not establish native session success or returned Evidence. Original probe sources and captures remain unchanged.

The current raw/DOL fixes follow the existing semantic owner and preserve that owner's normal equality checks. I found no further actionable issue in these scoped dispositions. No broader provider audit was attempted.

`verify-replay-after.mjs --after` is prepared for the coordinator's fixed-runtime build. It reuses valid production raw/DOL admission APIs, expects zero client constructions for the two replayed profiles, and inspects the refusal client result without starting native work. It writes replay-after.json with exclusive creation, preserving before captures. Preparing or syntax-checking this verifier does not establish that the fixed-runtime checks have run; consult the later capture when present.
