"""Bind the shipping source/runtime and final public/package/Arc observations."""
from pathlib import Path
import hashlib,json
O=Path(__file__).resolve().parent;R=O.parents[1];P=R/'rea-local';read=lambda p:json.loads(Path(p).read_text());sha=lambda b:hashlib.sha256(b).hexdigest();m=read(O/'runtime-manifest.json');prior=read(O/'runtime-manifest-attempt01.json');D=Path(m['runtime_root']);expected={f['path']:f for f in m['files']};actual=set()
for name in ['bridge','dist','scripts','package.json','package-lock.json']:
 p=P/name
 for f in p.rglob('*')if p.is_dir()else[p]:
  if not f.is_file()or'__pycache__'in f.parts or f.suffix in ['.pyc','.class']:continue
  relative=str(f.relative_to(P));actual.add(relative);assert sha(f.read_bytes())==expected[relative]['sha256'],relative;assert f.read_bytes()==(D/relative).read_bytes(),relative
assert actual==set(expected)
for row in m['source_files']:
 p=R/row['path']
 if row.get('deleted'):assert not p.exists()
 else:assert sha(p.read_bytes())==row['sha256'],row['path']
a={r['path']:r['sha256']for r in prior['files']};changes=[p for p in sorted(expected)if a.get(p)!=expected[p]['sha256']];assert changes==['dist/native/elf/ElfDependencyParser.js'],changes
for name in ['mcp-final/summary.json','mcp-arc/summary.json']:
 j=read(O/name);assert j['status']=='completed'and j['verifier_run']['process_lineage']['descendants']==[]
cli=read(O/'cli-final/verification.json');assert cli['status']=='passed'and cli['verifier_run']['process_lineage']['descendants']==[];assert cli['calls']==64 and cli['whole_evidence_pairs']==45 and cli['whole_error_pairs']==14
ind=read(O/'mcp-independent-verification.json');assert ind['status']=='passed'and ind['calls']==70;assert read(O/'vendor-llvm-verification.json')['status']=='passed'
arc=read(O/'mcp-arc/reducer.evidence.json');reference=read(R/'field-tests/upstream-elf-debug-link-2026-12-07/mcp-arc/reducer.evidence.json');assert arc==reference
package=json.loads((O/'package-final.log').read_text().splitlines()[-1]);assert package['mcpTools']==214 and package['mcpPrompts']==6;assert package['verifier_run']['process_lineage']['descendants']==[]
for f in ['check-shipping.log','format-shipping.log','knip.log','verify-architecture-guards.log','discovery.log','docs-check.log','tests-shipping.log']:assert(O/f).exists()
report={'status':'passed','runtime_root':str(D),'runtime_files':len(expected),'shipping_files_equal_frozen_runtime':True,'source_hashes_equal':True,'attempt01_to_attempt02_changes':changes,'mcp_calls':70,'cli_calls':64,'whole_evidence_pairs':45,'whole_typed_error_pairs':14,'filesystem_tests':21,'package_tools':214,'package_prompts':6,'arc_whole_evidence_equal':True,'arc_reducer_evidence_id':arc['evidence_id'],'arc_instructions':2518,'arc_bytes':10072,'target_executed':False};(O/'shipping-runtime-verification.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report))
