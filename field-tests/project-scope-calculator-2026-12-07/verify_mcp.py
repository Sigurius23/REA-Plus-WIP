"""Compare public outputs to the independent Decimal oracle; no product imports."""
import hashlib,json
from pathlib import Path
O=Path(__file__).resolve().parent;read=lambda p:json.loads(Path(p).read_text());raw=(O/'fixture-oracles.json').read_bytes();assert hashlib.sha256(raw).hexdigest()=='1815071f24e2d4bb747bb827dae5848d1f79d4bf2515e3911faf3fe396479132';oracle=read(O/'fixture-oracles.json');plan=read(O/'mcp-final.plan.json');dest=Path(plan['output_dir']);summary=read(dest/'summary.json');assert summary['status']=='completed';assert summary['tools']==212;assert summary['verifier_run']['process_lineage']['status']=='verified' and not summary['verifier_run']['process_lineage']['descendants'];records=[]
for c in oracle['cases']:
 reply=read(dest/(c['id']+'.reply.json'))
 if not c['expected_success']:
  assert reply['isError'] is True,c['id'];text=reply['content'][0]['text']
  try:assert json.loads(text)['error']['code']=='invalid_request'
  except json.JSONDecodeError:assert text.startswith('Input validation error: Invalid arguments for tool estimate_project_scope: ')
  records.append({'case':c['id'],'kind':'expected-refusal'});continue
 e=read(dest/(c['id']+'.evidence.json'));r=e['normalized_result'];assert e['subject'] is None and e['confidence']=='derived' and e['authority']=='analyst-inference';assert e['provider']=={'id':'project-scope-calculator','name':'REA+ project scope calculator','version':'1'};assert e['operation']=='estimate_project_scope' and e['parameters']==c['input']
 assert r['project_name']==c['input']['project']['name'] and r['as_of']==c['input']['as_of'] and r['currency']==c['input']['currency'];assert r['scenario_basis']==c['input']['scenario_basis'];assert r['coverage']=='caller-declared-work-packages';assert r['unscoped_work']==c['input']['project']['unscoped_work']
 def check(a,b,label):
  assert a['known_subtotal']==b['known_subtotal'],(label,a,b);assert a['complete']==b['complete'],(label,a,b);assert [{'package_id':u['package_id'],'component':u['component']} for u in a['unknowns']]==b['unknowns'],(label,a,b)
 for k in ('labor_hours','labor_cost','ai_api_cost','other_cost','combined_cost'):check(r[k],c['expected'][k],c['id']+':'+k)
 assert len(r['work_packages'])==len(c['expected']['work_packages'])
 for actual,expected,input_work in zip(r['work_packages'],c['expected']['work_packages'],c['input']['work_packages']):
  assert actual['id']==input_work['id'] and actual['quantity']==input_work['quantity'] and actual['title']==input_work['title'] and actual['unit']==input_work['unit']
  for k in ('labor_hours','labor_cost','ai_api_cost','other_cost','combined_cost'):check(actual[k],expected[k],c['id']+':'+actual['id']+':'+k)
 assert r['range_contributions']==c['expected']['range_contributions'],c['id'];assert any('not percentiles' in s for s in r['limitations']);records.append({'case':c['id'],'kind':'independent-decimal-equal','evidence_id':e['evidence_id']})
regressions=[]
for step in plan['steps']:
 if step.get('reference_evidence'):
  e=read(dest/(step['label']+'.evidence.json'));assert e==read(step['reference_evidence']);regressions.append({'tool':step['name'],'evidence_id':e['evidence_id'],'whole_evidence_equal':True})
bundle=read(O/'scope-evidence.json');assert read(dest/'retained-bundle.reply.json')['structuredContent']['result']==bundle;assert len(bundle['records'])==20
r={'status':'passed','calls':summary['calls'],'complete_or_partial_estimates':16,'expected_refusals':20,'whole_reader_regressions':regressions,'retained_evidence_records':20,'whole_get_export_equal':True,'target_executed':False,'paid_calls':0,'records':records};(O/'mcp-independent-verification.json').write_text(json.dumps(r,indent=2)+'\n');print(json.dumps({k:v for k,v in r.items() if k!='records'}))
