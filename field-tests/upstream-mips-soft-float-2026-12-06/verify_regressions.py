"""Compare complete historical observations with exact declared provenance deltas."""
from pathlib import Path
import copy,hashlib,json
O=Path(__file__).resolve().parent;OLD=O.with_name('upstream-mips-legacy-2026-12-05');read=lambda p:json.loads(p.read_text());material=read(O/'historical-fixture-materialization.json');rows=[]
for family,old_name in [('gnu','matrix-attempt02.plan.json'),('riscv','riscv-regression.plan.json'),('powerpc','powerpc-regression.plan.json'),('dol','dol-regression.plan.json'),('arc','arc-regression.plan.json')]:
 old=read(OLD/old_name);new=read(O/(family+'-regression.plan.json'));dest=Path(new['output_dir']);summary=read(dest/'summary.json');assert summary['status']=='completed';lineage=summary['verifier_run']['process_lineage'];assert lineage['status']=='verified' and lineage['descendants']==[]
 count=0;refusals=0;source_change=None;active_input=None;input_paths={}
 for call in read(dest/'invocations.json'):
  label=Path(call['reply']).name.removesuffix('.reply.json') if call['reply'] else None
  assert call['thrown'] is None
  if call['name']=='open_binary':active_input=call['arguments']['path']
  if call['is_error']:
   assert family in ['gnu','riscv','dol'];prior=read(Path(old['output_dir'])/(label+'.reply.json'));current=read(dest/(label+'.reply.json'));a=json.loads(prior['content'][0]['text'])['error'];b=json.loads(current['content'][0]['text'])['error'];assert a['code']==b['code'],label
   # All raw attribute diagnostics must survive the shared-reader refactor;
   # selected temporary input path changes remain separate source identity.
   def attrs(v):
    found=[]
    if isinstance(v,dict):
     for key in ['riscv_attributes','mips_gnu_attributes']:
      if key in v:found.append(v[key])
     for c in v.values():found.extend(attrs(c))
    elif isinstance(v,list):
     for c in v:found.extend(attrs(c))
    return found
   if family in ['gnu','riscv']:
    assert attrs(a)==attrs(b),label
    if family=='riscv':assert attrs(a),label
   else:assert a==b,(label,'DOL refusal changed')
   refusals+=1;continue
  if not call.get('evidence_id'):continue
  a=read(Path(old['output_dir'])/(label+'.evidence.json'));b=read(dest/(label+'.evidence.json'));assert a['raw_result']==b['raw_result'] and a['normalized_result']==b['normalized_result'],label
  left,right=copy.deepcopy(a),copy.deepcopy(b);left.pop('evidence_id');right.pop('evidence_id')
  if family!='arc':
   assert active_input is not None
   source=next(r for r in material['records'] if r['family']==family and r['sha256']==b['subject']['digest']['sha256'] and Path(r['path']).name==Path(active_input).name)
   selected=Path(active_input).resolve();assert b['subject']['local_path']==str(selected)
   data=selected.read_bytes();assert len(data)==source['bytes'] and hashlib.sha256(data).hexdigest()==source['sha256']
   replica=Path(source['path']).read_bytes();assert replica==data
   input_paths[str(selected)]={'fixture':source['fixture'],'selected_path':str(selected),'independent_sha256':source['sha256'],'fresh_copy':source['path'],'selected_new_copy':selected==Path(source['path']).resolve(),'previous_selected_path_reused':b['subject']['local_path']==a['subject']['local_path']}
   right['subject']['local_path']=left['subject']['local_path']
  else:
   assert len(b['normalized_result']['instructions'])==2518
   if a!=b:
    left['analysis_profile'].pop('digest');right['analysis_profile'].pop('digest');before=left['analysis_profile']['parameters']['checkpoint'].pop('source');after=right['analysis_profile']['parameters']['checkpoint'].pop('source')
    if after is not None:
     checkpoint=b['analysis_profile']['parameters']['checkpoint'];files=list(Path(checkpoint['directory']).rglob(after['file']));assert len(files)==1;digest=hashlib.sha256()
     with files[0].open('rb') as handle:
      while chunk:=handle.read(1024*1024):digest.update(chunk)
     assert digest.hexdigest()==after['sha256']
    source_change={'before':before,'after':after,'scope':'Only measured checkpoint source and dependent Evidence/profile digests; base profile/key/bridge unchanged'}
  assert left==right,(family,label,'Unexpected Evidence change')
  if family in ['riscv','powerpc','dol']:assert a==b,(family,label,'Expected identical complete Evidence including ID')
  count+=1
 rows.append({'family':family,'evidence_records':count,'typed_refusals':refusals,'complete_raw_and_normalized_equal':True,'whole_other_evidence_fields_equal':True,'input_paths':list(input_paths.values()),'only_selected_path_and_dependent_evidence_id_may_change':family!='arc','checkpoint_source_change':source_change,'owned_descendants':[]})
assert rows[0]['evidence_records']==230 and rows[0]['typed_refusals']==48 and rows[1]['evidence_records']==124 and rows[1]['typed_refusals']==26 and rows[2]['evidence_records']==28 and rows[3]['evidence_records']==15
report={'status':'passed','target_executed':False,'records':rows};(O/'regression-verification.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({'status':'passed','target_executed':False,'records':[{k:v for k,v in row.items() if k!='input_paths'} for row in rows]}))
