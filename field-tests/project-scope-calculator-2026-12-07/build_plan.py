import hashlib,json
from pathlib import Path
O=Path(__file__).resolve().parent;ROOT=O.parents[1];r=O/'fixture-oracles.json';assert hashlib.sha256(r.read_bytes()).hexdigest()=='1815071f24e2d4bb747bb827dae5848d1f79d4bf2515e3911faf3fe396479132';o=json.loads(r.read_text());m=json.loads((O/'runtime-manifest.json').read_text());steps=[{'name':'estimate_project_scope','label':c['id'],'arguments':c['input'],'expect_success':c['expected_success'],'oracle_case':c['id']} for c in o['cases']]
# Three pre-existing readers must preserve complete source Evidence identities.
for prefix,operation,label in [('upstream-elf-notes-2026-12-07','inspect_elf_notes','elf-regression'),('upstream-byte-entropy-2026-12-07','inspect_byte_entropy','entropy-regression'),('upstream-devicetree-2026-12-01','inspect_devicetree','devicetree-regression')]:
 found=None
 for f in (ROOT/'field-tests'/prefix).glob('*.plan.json'):
  p=json.loads(f.read_text());dest=Path(p['output_dir'])
  for s in p['steps']:
   if s['name']!=operation or not s.get('expect_success') or not isinstance(s.get('arguments',{}).get('path'),str):continue
   source=Path(s['arguments']['path']);ref=dest/(s['label']+'.evidence.json')
   if source.is_file() and ref.is_file():found={'name':operation,'label':label,'arguments':s['arguments'],'expect_success':True,'reference_evidence':str(ref)};break
  if found:break
 assert found,(prefix,operation);steps.append(found)
steps.extend([{'name':'get_evidence_bundle','label':'retained-bundle','arguments':{},'expect_success':True},{'name':'export_evidence_bundle','label':'export','arguments':{'path':str(O/'scope-evidence.json')},'expect_success':True}])
(O/'mcp-final.plan.json').write_text(json.dumps({'runtime_root':m['runtime_root'],'output_dir':str(O/'mcp-final'),'environment':{'REA_MCP_MAX_RESPONSE_BYTES':'10485760'},'steps':steps,'target_executed':False},indent=2)+'\n');print({'calls':len(steps),'calculator_cases':len(o['cases']),'regressions':3})
