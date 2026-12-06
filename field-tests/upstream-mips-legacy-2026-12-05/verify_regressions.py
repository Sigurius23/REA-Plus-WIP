"""Compare complete historical observations with exact declared provenance deltas."""
from pathlib import Path
import copy,hashlib,json
O=Path(__file__).resolve().parent;OLD=O.with_name('upstream-riscv-attributes-2026-12-04');read=lambda p:json.loads(p.read_text());material=read(O/'historical-fixture-materialization.json');rows=[]
for family,old_name in [('riscv','matrix-attempt04.plan.json'),('powerpc','powerpc-regression.plan.json'),('dol','dol-regression.plan.json'),('arc','arc-regression.plan.json')]:
 old=read(OLD/old_name);new=read(O/(family+'-regression.plan.json'));dest=Path(new['output_dir']);summary=read(dest/'summary.json');assert summary['status']=='completed';lineage=summary['verifier_run']['process_lineage'];assert lineage['status']=='verified' and lineage['descendants']==[]
 count=0;refusals=0;source_change=None
 for call in read(dest/'invocations.json'):
  label=Path(call['reply']).name.removesuffix('.reply.json') if call['reply'] else None
  assert call['thrown'] is None
  if call['is_error']:
   assert family in ['riscv','dol'];prior=read(Path(old['output_dir'])/(label+'.reply.json'));current=read(dest/(label+'.reply.json'));a=json.loads(prior['content'][0]['text'])['error'];b=json.loads(current['content'][0]['text'])['error'];assert a['code']==b['code'],label
   # All raw attribute diagnostics must survive the shared-reader refactor;
   # selected temporary input path changes remain separate source identity.
   def attrs(v):
    found=[]
    if isinstance(v,dict):
     if 'riscv_attributes' in v:found.append(v['riscv_attributes'])
     for c in v.values():found.extend(attrs(c))
    elif isinstance(v,list):
     for c in v:found.extend(attrs(c))
    return found
   if family=='riscv':assert attrs(a)==attrs(b) and attrs(a),label
   else:assert a==b,(label,'DOL refusal changed')
   refusals+=1;continue
  if not call.get('evidence_id'):continue
  a=read(Path(old['output_dir'])/(label+'.evidence.json'));b=read(dest/(label+'.evidence.json'));assert a['raw_result']==b['raw_result'] and a['normalized_result']==b['normalized_result'],label
  left,right=copy.deepcopy(a),copy.deepcopy(b);left.pop('evidence_id');right.pop('evidence_id')
  if family!='arc':
   source=next(r for r in material['records'] if r['family']==family and r['sha256']==b['subject']['digest']['sha256']);assert b['subject']['local_path']==str(Path(source['path']).resolve())
   data=Path(source['path']).read_bytes();assert len(data)==source['bytes'] and hashlib.sha256(data).hexdigest()==source['sha256'];right['subject']['local_path']=left['subject']['local_path']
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
  count+=1
 rows.append({'family':family,'evidence_records':count,'typed_refusals':refusals,'complete_raw_and_normalized_equal':True,'whole_other_evidence_fields_equal':True,'rematerialized_source_path_and_dependent_evidence_id_only':family!='arc','checkpoint_source_change':source_change,'owned_descendants':[]})
assert rows[0]['evidence_records']==124 and rows[0]['typed_refusals']==26 and rows[1]['evidence_records']==28 and rows[2]['evidence_records']==15
report={'status':'passed','target_executed':False,'records':rows};(O/'regression-verification.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report))
