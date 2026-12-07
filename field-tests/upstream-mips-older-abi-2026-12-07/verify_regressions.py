"""Whole historical Evidence/error parity and original selected-source readback."""
import hashlib,json
from pathlib import Path
OUT=Path(__file__).resolve().parent
read=lambda p:json.loads(Path(p).read_text());sha=lambda b:hashlib.sha256(b).hexdigest()
checks=[];sources=[];calls=0
for name in read(OUT/'regression-plans.json'):
 plan=read(name);dest=Path(plan['output_dir']);summary=read(dest/'summary.json')
 assert summary['status']=='completed';lineage=summary['verifier_run']['process_lineage']
 assert lineage['status']=='verified' and lineage['descendants']==[]
 invocations=read(dest/'invocations.json');assert len(invocations)==len(plan['steps']);calls+=len(invocations)
 current=None
 for step,call in zip(plan['steps'],invocations):
  assert step['name']==call['name'] and call['thrown'] is None
  if step['name']=='open_binary':current=Path(step['arguments']['path'])
  if 'reference_evidence' in step:
   evidence=read(dest/(step['label']+'.evidence.json'));reference=read(step['reference_evidence']);assert evidence==reference,step['label']
   if current is not None:
    raw=current.read_bytes();assert sha(raw)==evidence['subject']['digest']['sha256']
    if str(current) not in [s['path'] for s in sources]:sources.append({'path':str(current),'bytes':len(raw),'sha256':sha(raw)})
   checks.append({'label':step['label'],'reference':step['reference_evidence'],'whole_evidence_equal':True,'evidence_id':evidence['evidence_id']})
  elif 'reference_reply' in step:
   assert read(dest/(step['label']+'.reply.json'))==read(step['reference_reply'])
   checks.append({'label':step['label'],'whole_error_reply_equal':True})
  assert call['is_error'] is (step['expect_success'] is False)
arc=read(OUT/'mcp-arc-regression/reducer.evidence.json')
assert len(arc['normalized_result']['instructions'])==2518 and arc['normalized_result']['procedure']['body']['total_bytes']==10072
report={'status':'passed','calls':calls,'whole_evidence_pairs':sum(bool(c.get('whole_evidence_equal')) for c in checks),'whole_error_pairs':sum(bool(c.get('whole_error_reply_equal')) for c in checks),'source_readbacks':sources,'checks':checks,'arc_evidence_id':arc['evidence_id'],'arc_instructions':2518,'owned_descendants':[],'target_executed':False}
(OUT/'regression-verification.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({k:v for k,v in report.items() if k not in ['source_readbacks','checks']}))
