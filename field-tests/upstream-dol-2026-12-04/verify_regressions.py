"""Compare complete historical observations with only declared profile provenance deltas."""
from pathlib import Path
import copy,json,hashlib
OUT=Path(__file__).resolve().parent
PRIOR=OUT.with_name('upstream-powerpc-2026-12-03')
read=lambda p:json.loads(p.read_text())
report=[]
for processor,old_plan,new_plan in [('riscv','mcp-riscv-regression.plan.json','riscv-regression-qualified.plan.json'),('powerpc','mcp-powerpc.plan.json','powerpc-regression.plan.json')]:
 old=read(PRIOR/old_plan);new=read(OUT/new_plan);dest=Path(new['output_dir']);summary=read(dest/'summary.json');assert summary['status']=='completed'
 count=0
 for call in read(dest/'invocations.json'):
  if not call.get('evidence_id'):continue
  label=Path(call['reply']).name.removesuffix('.reply.json')
  a=read(Path(old['output_dir'])/(label+'.evidence.json'));b=read(dest/(label+'.evidence.json'))
  assert a['normalized_result']==b['normalized_result'] and a['raw_result']==b['raw_result'],label
  left,right=copy.deepcopy(a),copy.deepcopy(b)
  for value in [left,right]:value.pop('evidence_id');value['analysis_profile'].pop('digest')
  assert left['analysis_profile']['parameters'].pop('load_image_observations')=='source-mappings-entry-context-v2'
  assert right['analysis_profile']['parameters'].pop('load_image_observations')=='source-mappings-entry-context-permissions-v3'
  assert left==right,label
  count+=1
 assert count>0
 assert summary['verifier_run']['process_lineage']['descendants']==[]
 report.append({'processor':processor,'complete_observations_equal':count,'only_delta':'load-image permission policy token and dependent profile/Evidence digests','owned_descendants':[]})
a=read(PRIOR/'mcp-arc/reducer.evidence.json');b=read(OUT/'mcp-arc-final/reducer.evidence.json');assert a['normalized_result']==b['normalized_result'] and a['raw_result']==b['raw_result']
left,right=copy.deepcopy(a),copy.deepcopy(b)
for value in [left,right]:value.pop('evidence_id');value['analysis_profile'].pop('digest')
assert left['analysis_profile']['parameters'].pop('load_image_observations')=='source-mappings-entry-context-v2'
assert right['analysis_profile']['parameters'].pop('load_image_observations')=='source-mappings-entry-context-permissions-v3'
before=left['analysis_profile']['parameters'].pop('checkpoint');after=right['analysis_profile']['parameters'].pop('checkpoint')
assert left==right
for field in ['configured_directory','directory','target_sha256']:assert before[field]==after[field]
manifest=read(OUT/'runtime-manifest.json');bridge=hashlib.sha256()
for file in sorted((Path(manifest['runtime_root'])/'bridge/ghidra').glob('*.java')):
 raw=file.read_bytes();bridge.update((file.name+'\n').encode());bridge.update((str(len(raw))+'\n').encode());bridge.update(raw)
assert after['bridge_sha256']==bridge.hexdigest()
assert before['key']!=after['key'] and before['base_profile_digest']!=after['base_profile_digest']
summary=read(OUT/'mcp-arc-final/summary.json');assert summary['status']=='completed' and summary['calls']==4 and summary['errors']==0
assert summary['verifier_run']['process_lineage']['descendants']==[]
report.append({'processor':'arc-arm64','instructions':len(b['normalized_result']['instructions']),'complete_raw_and_normalized_observations_equal':True,
 'whole_evidence_equal':a==b,'allowed_deltas':['permission policy token','bridge digest','dependent checkpoint key and base-profile digest','captured checkpoint source','dependent profile and Evidence digests'],
 'old_checkpoint':before,'new_checkpoint':after,'owned_descendants':[]})
(OUT/'regression-verification.json').write_text(json.dumps({'status':'passed','target_executed':False,'comparisons':report},indent=2)+'\n')
print(json.dumps({'status':'passed','comparisons':[{k:v for k,v in x.items() if k not in ['old_checkpoint','new_checkpoint']} for x in report]}))
