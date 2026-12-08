from pathlib import Path
import json
O=Path(__file__).resolve().parent;R=O.parents[1];m=json.loads((O/'runtime-manifest.json').read_text());steps=[]
for name in ['fixture-oracles.json','supplement-oracles.json','producer-oracles.json','width-oracles.json','nonalloc-oracles.json']:
 for c in json.loads((O/name).read_text())['cases']:steps.append({'name':'inspect_elf_unwind_ranges','label':c['id'],'arguments':c['input'],'expect_success':c['expected_success'],'oracle_receipt':name,'oracle_case':c['id']})
for f in json.loads((O/'vendor-oracles.json').read_text())['fixtures']:steps.append({'name':'inspect_elf_unwind_ranges','label':f['id'].replace('+','p'),'arguments':{'path':f['path']},'expect_success':True,'vendor_fixture':f['id']})
base=next(s['arguments']['path']for s in steps if s['label']=='64-le')
for id,extra in [('negative-budget',{'max_symbols':-1}),('fraction-budget',{'max_file_bytes':1.5}),('unknown-field',{'evaluate_cfa':True}),('zero-source',{'max_file_bytes':0}),('zero-page-limit',{'limit':0})]:steps.append({'name':'inspect_elf_unwind_ranges','label':id,'arguments':{'path':base,**extra},'expect_success':False})
steps.append({'name':'inspect_elf_unwind_ranges','label':'relative-path','arguments':{'path':'relative.elf'},'expect_success':False})
prior=json.loads((R/'field-tests/upstream-elf-dependencies-2026-12-07/mcp-final.plan.json').read_text())
for step in prior['steps']:
 if step.get('reference_evidence'):steps.append(step)
case=next(s for s in prior['steps']if s['label']=='64-le');steps.append({'name':case['name'],'label':'dependencies-regression','arguments':case['arguments'],'expect_success':True,'reference_evidence':str(R/'field-tests/upstream-elf-dependencies-2026-12-07/mcp-final/64-le.evidence.json')})
steps.extend([{'name':'get_evidence_bundle','label':'retained-parent','arguments':{},'expect_success':True},{'name':'export_evidence_bundle','label':'exported-parent','arguments':{'path':str(O/'unwind-evidence.json')},'expect_success':True}])
plan={'runtime_root':m['runtime_root'],'output_dir':str(O/'mcp-final'),'environment':{'REA_MCP_MAX_RESPONSE_BYTES':'10485760'},'steps':steps,'target_executed':False};p=O/'mcp-final.plan.json';assert not p.exists();p.write_text(json.dumps(plan,indent=2)+'\n');print({'calls':len(steps),'regressions':len([s for s in steps if s.get('reference_evidence')])})
