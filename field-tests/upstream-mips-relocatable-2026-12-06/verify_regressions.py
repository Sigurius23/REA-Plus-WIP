"""Compare complete affected-mode observations with explicit source provenance."""
from pathlib import Path
import copy,hashlib,json
O=Path(__file__).resolve().parent;read=lambda p:json.loads(p.read_text());sources=read(O/'regression-source-readbacks.json');records=[]
for family in ['legacy','gnu','soft','riscv','powerpc','dol','raw-before','raw','arc']:
 plan=read(O/(family+'.plan.json' if family=='raw-before' else family+'-regression.plan.json'));dest=Path(plan['output_dir']);summary=read(dest/'summary.json');assert summary['status']=='completed';lineage=summary['verifier_run']['process_lineage'];assert lineage['status']=='verified' and not lineage['descendants'];calls=read(dest/'invocations.json');assert len(calls)==len(plan['steps']);evidence=0;refusals=0;changes=[]
 for step,call in zip(plan['steps'],calls):
  assert call['thrown'] is None and call['name']==step['name'] and call['arguments']==step['arguments']
  assert call['is_error']==(step['expect_success'] is False)
  if call['is_error']:
   a=read(Path(step['reference_reply']));b=read(dest/call['reply']);assert a==b,(family,step['label'],'Complete expected refusal changed');refusals+=1;continue
  reference=step.get('reference_evidence')
  if reference is None:continue
  a=read(Path(reference));b=read(dest/(step['label']+'.evidence.json'));evidence+=1
  if family=='arc':
   assert len(b['normalized_result']['instructions'])==2518 and a['raw_result']==b['raw_result'] and a['normalized_result']==b['normalized_result']
   if a!=b:
    left,right=copy.deepcopy(a),copy.deepcopy(b);left.pop('evidence_id');right.pop('evidence_id');left['analysis_profile'].pop('digest');right['analysis_profile'].pop('digest');before=left['analysis_profile']['parameters']['checkpoint'].pop('source');after=right['analysis_profile']['parameters']['checkpoint'].pop('source')
    if after is not None:
     checkpoint=b['analysis_profile']['parameters']['checkpoint'];files=list(Path(checkpoint['directory']).rglob(after['file']));assert len(files)==1
     with files[0].open('rb') as f:assert hashlib.file_digest(f,'sha256').hexdigest()==after['sha256']
    assert left==right;changes.append({'before':before,'after':after,'scope':'Measured checkpoint source and dependent Evidence/profile digests only; base/key/bridge unchanged'})
  else:assert a==b,(family,step['label'],'Complete Evidence changed')
 records.append({'family':family,'calls':len(calls),'whole_evidence_equal':evidence,'whole_expected_refusals_equal':refusals,'checkpoint_changes':changes,'owned_descendants':[]})
for row in sources['records']:
 b=Path(row['selected_path']).read_bytes();assert len(b)==row['bytes'] and hashlib.sha256(b).hexdigest()==row['sha256']
report={'status':'passed','scope':'Representative positive regressions for affected import modes, not a rerun of every historic malformed corpus','target_executed':False,'selected_source_readbacks':len(sources['records']),'records':records};(O/'regression-verification.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report))
