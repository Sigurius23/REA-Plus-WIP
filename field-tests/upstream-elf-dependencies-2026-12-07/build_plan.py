from pathlib import Path
import json,shutil
O=Path(__file__).resolve().parent;R=O.parents[1];m=json.loads((O/'runtime-manifest.json').read_text());steps=[]
for name in ['fixture-oracles.json','supplement-oracles.json','string-size-oracles.json','version-budget-oracles.json','version-threshold-oracles.json']:
 for c in json.loads((O/name).read_text())['cases']:steps.append({'name':'inspect_elf_dependencies','label':c['id'],'arguments':c['input'],'expect_success':c['expected_success'],'oracle_receipt':name,'oracle_case':c['id']})
for f in json.loads((O/'vendor-oracles.json').read_text())['fixtures']:steps.append({'name':'inspect_elf_dependencies','label':f['id'].replace('+','p'),'arguments':{'path':f['path']},'expect_success':True,'vendor_fixture':f['id']})
base=steps[2]['arguments']['path']
for id,extra in [('negative-budget',{'max_symbols':-1}),('fraction-budget',{'max_file_bytes':1.5}),('unknown-field',{'automatic_library_lookup':True}),('zero-source',{'max_file_bytes':0}),('zero-symbol-budget',{'max_symbols':0})]:steps.append({'name':'inspect_elf_dependencies','label':id,'arguments':{'path':base,**extra},'expect_success':False})
steps.append({'name':'inspect_elf_dependencies','label':'relative-path','arguments':{'path':'relative.elf'},'expect_success':False})
prior=json.loads((R/'field-tests/upstream-elf-debug-link-2026-12-07/mcp-shipping.plan.json').read_text())
for s in prior['steps']:
 if s.get('reference_evidence'):steps.append(s)
# The prior inspector itself was just introduced; include its complete source/candidate Evidence.
case=prior['steps'][0];steps.append({'name':case['name'],'label':'debug-link-regression','arguments':case['arguments'],'expect_success':True,'reference_evidence':str(R/'field-tests/upstream-elf-debug-link-2026-12-07/mcp-shipping'/ (case['label']+'.evidence.json'))})
steps += [{'name':'get_evidence_bundle','label':'retained-parent','arguments':{},'expect_success':True}, {'name':'export_evidence_bundle','label':'exported-parent','arguments':{'path':str(O/'dependencies-evidence.json')},'expect_success':True}]
plan={'runtime_root':m['runtime_root'],'output_dir':str(O/'mcp-final'),'environment':{'REA_MCP_MAX_RESPONSE_BYTES':'10485760'},'steps':steps}
f=O/'mcp-final.plan.json';assert not f.exists();f.write_text(json.dumps(plan,indent=2)+'\n');print({'calls':len(steps),'regressions':len([s for s in steps if s.get('reference_evidence')])})
