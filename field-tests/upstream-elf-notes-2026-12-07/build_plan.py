"""Public MCP calls selected from the independently frozen ELF source receipt."""
import json,hashlib
from pathlib import Path
OUT=Path(__file__).resolve().parent
raw=(OUT/'fixture-oracles.json').read_bytes();assert hashlib.sha256(raw).hexdigest()=='4a459e78a68ac74c118fa64c137ba119bb834a2efc47f3464062e083354e2579'
j=json.loads(raw);runtime=json.loads((OUT/'runtime-manifest.json').read_text())['runtime_root'];steps=[]
for case in j['cases']:
 steps.append({'label':case['id'],'name':'inspect_elf_notes','arguments':case['input'],'expect_success':case['expected_success'],'oracle':{'case':case['id']}})
for label,values in [('negative-entry-budget',{'max_entries':-1}),('zero-file-budget',{'max_file_bytes':0}),('zero-decoded-budget',{'max_decoded_bytes':0})]:
 steps.append({'label':label,'name':'inspect_elf_notes','arguments':{'path':j['cases'][0]['input']['path'],**values},'expect_success':False,'expect_input_valid':False})
steps.extend([
 {'label':'relative-path','name':'inspect_elf_notes','arguments':{'path':'relative.elf'},'expect_success':False},
 {'label':'retained-bundle','name':'get_evidence_bundle','arguments':{},'expect_success':True},
 {'label':'export','name':'export_evidence_bundle','arguments':{'path':str(OUT/'elf-notes-evidence.json')},'expect_success':True},
])
plan={'runtime_root':runtime,'output_dir':str(OUT/'mcp-final'),'environment':{'REA_MCP_MAX_RESPONSE_BYTES':'10485760'},'steps':steps,'oracle_receipt_sha256':hashlib.sha256(raw).hexdigest(),'target_executed':False}
(OUT/'mcp-final.plan.json').write_text(json.dumps(plan,indent=2)+'\n');print({'calls':len(steps),'source_cases':len(j['cases'])})
