"""Bind shipping bytes, source state and final public/package/Arc receipts."""
from pathlib import Path
import hashlib,json
O=Path(__file__).resolve().parent;R=O.parents[1];P=R/'rea-local'
read=lambda p:json.loads(Path(p).read_text());sha=lambda b:hashlib.sha256(b).hexdigest()
m=read(O/'runtime-manifest.json');D=Path(m['runtime_root']);expected={f['path']:f for f in m['files']};actual=set()
for name in ['bridge','dist','scripts','package.json','package-lock.json']:
 p=P/name
 for f in (p.rglob('*')if p.is_dir()else[p]):
  if not f.is_file()or '__pycache__'in f.parts or f.suffix in ['.pyc','.class']:continue
  rel=str(f.relative_to(P));actual.add(rel);assert rel in expected and sha(f.read_bytes())==expected[rel]['sha256'],rel
assert actual==expected.keys()
for f in m['source_files']:assert sha((R/f['path']).read_bytes())==f['sha256'],f['path']
prior={f['path']:f['sha256']for f in read(O/'runtime-manifest-attempt01.json')['files']}
changes=[k for k in sorted(prior.keys()|expected.keys())if prior.get(k)!=expected.get(k,{}).get('sha256')]
assert changes==['dist/domain/native/kernelBuildConfig.js'],changes
for f in ['mcp-final/summary.json','mcp-arc/summary.json']:
 j=read(O/f);assert j['status']=='completed'and j['tools']==217 and not j['verifier_run']['process_lineage']['descendants']
cli=read(O/'cli-final/verification.json');assert cli['status']=='passed'and cli['calls']==70 and cli['whole_evidence_pairs']==54 and cli['whole_error_pairs']==8
assert not cli['verifier_run']['process_lineage']['descendants']
ind=read(O/'independent-verification.json');assert ind['status']=='passed'and ind['calls']==77 and ind['retained_records']==62
assert read(O/'arc-comparison.json')['whole_evidence_equal']
arc=read(O/'mcp-arc/reducer.evidence.json');assert arc==read(R/'field-tests/upstream-kernel-module-2026-12-09/mcp-arc/reducer.evidence.json')
assert arc in read(O/'arc-evidence.json')['records']
package=json.loads((O/'package-final.log').read_text().splitlines()[-1]);assert package['mcpTools']==217 and package['mcpPrompts']==6
assert not package['verifier_run']['process_lineage']['descendants']
providers=read(P/'docs/public/product-catalog.json')['providers'];assert next(p for p in providers if p['id']=='kernel-build-config-reader')['capabilities']==['inspect_kernel_build_config']
assert 'inspect_kernel_build_config'not in next(p for p in providers if p['id']=='pwntools-elf')['capabilities']
for f in ['check-final.log','format-final.log','knip-final.log','docs-check.log','architecture.log','discovery.log','jscpd-final.log','tests-final.log']:assert(O/f).exists()
assert '54 passed'in(O/'tests-final.log').read_text()
assert '2 successful'in(O/'check-final.log').read_text()
assert 'All matched files use the correct format'in(O/'format-final.log').read_text()
assert 'Unused exports'not in(O/'knip-final.log').read_text()
assert 'ERROR:'not in(O/'jscpd-final.log').read_text()
probe=read(O/'upstream-probe.json');assert probe['upstream_head']=='9d27f774837753b84c83e0dbbdf9e5bd595552b7'and len(probe['results'])==5
assert next(v for v in probe['results']if v['id']=='bz-padded-large')['max_requested_read']==50331648
result={'status':'passed','runtime_root':str(D),'runtime_files':len(expected),'shipping_files_equal_frozen_runtime':True,'source_hashes_equal':True,'attempt01_to_attempt02_changes':changes,'mcp_calls':77,'cli_calls':70,'whole_evidence_pairs':54,'whole_typed_error_pairs':8,'boundary_completion_tests':54,'package_tools':217,'package_prompts':6,'catalog_provider_mapping_verified':True,'arc_whole_evidence_equal':True,'arc_evidence_id':arc['evidence_id'],'target_executed':False}
(O/'shipping-runtime-verification.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result))
