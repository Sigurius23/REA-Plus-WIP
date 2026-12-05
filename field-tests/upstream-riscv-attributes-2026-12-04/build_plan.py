"""Public MCP qualification from the independent pinned source receipt."""
from pathlib import Path
import hashlib,json,sys
ATTEMPT=sys.argv[1] if len(sys.argv)>1 else "attempt02"
assert ATTEMPT.isascii() and ATTEMPT.isalnum()
OUT=Path(__file__).resolve().parent
j=json.loads((OUT/'fixture-oracles.json').read_text());overrides={r['fixture']:r['expected_provider_admission'] for r in json.loads((OUT/'provider-policy-expectations.json').read_text())['overrides']};m=json.loads((OUT/'runtime-manifest.json').read_text());steps=[]
def add(label,name,args,category,fixture,success=True,**facts):
 steps.append({'label':label,'name':name,'arguments':args,'expect_success':success,'oracle':{'category':category,'fixture':fixture,**facts}})
for f in j['fixtures']:
 ident=f['id'];accepted=overrides.get(ident,f['expected_baseline_admission']);args={'path':str(Path(j['binary_directory'])/f['filename']),'provider_id':'ghidra'}
 add(ident+'-open','open_binary',args,'open' if accepted else 'refusal',ident,accepted)
 if not accepted:continue
 selected=f['functions'] if 'source_oracle' not in f else [f['functions'][0]]
 for fn in selected:
  add(ident+'-'+fn['name']+'-instructions','read_function_instructions',{'procedure':hex(fn['address'])},'instructions',ident,function=fn['name'])
  if 'source_oracle' not in f:
   add(ident+'-'+fn['name']+'-pseudo','procedure_pseudo_code',{'procedure':hex(fn['address'])},'pseudo',ident,function=fn['name'])
 if 'source_oracle' not in f:
  add(ident+'-image','inspect_native_load_image',{},'image',ident)
  add(ident+'-text-bytes','read_bytes',{'address':hex(f['text_address']),'length':f['text_bytes']},'bytes',ident)
  add(ident+'-text-last-offset','address_to_file_offset',{'address':hex(f['text_address']+f['text_bytes']-1)},'offset',ident,expected_offset=f['text_file_offset']+f['text_bytes']-1)
 if ident=='rv32-soft':
  add(ident+'-documents','list_documents',{},'documents',ident)
  add(ident+'-cache-instructions','read_function_instructions',{'procedure':hex(f['functions'][0]['address']),'document':{'$json_file':str(OUT/('mcp-matrix-'+ATTEMPT)/'rv32-soft-documents.evidence.json'),'select':['normalized_result',0]}},'instructions',ident,function=f['functions'][0]['name'])
 add(ident+'-close','close_binary',{'snapshot_path':str(OUT/('rv32-soft-'+ATTEMPT+'.snapshot.json'))} if ident=='rv32-soft' else {},'close',ident)
f=j['fixtures'][0];ident=f['id'];add('replay-open','open_binary',{'path':str(Path(j['binary_directory'])/f['filename']),'provider_id':'ghidra','snapshot_path':str(OUT/('rv32-soft-'+ATTEMPT+'.snapshot.json'))},'replay-open',ident)
add('replay-instructions','read_function_instructions',{'procedure':hex(f['functions'][0]['address']),'document':{'$json_file':str(OUT/('mcp-matrix-'+ATTEMPT)/'rv32-soft-documents.evidence.json'),'select':['normalized_result',0]}},'replay-instructions',ident,function=f['functions'][0]['name'])
add('replay-close','close_binary',{},'close',ident)
p={'runtime_root':m['runtime_root'],'output_dir':str(OUT/('mcp-matrix-'+ATTEMPT)),'environment':{'GHIDRA_INSTALL_DIR':'/opt/homebrew/Cellar/ghidra/12.1.4/libexec','JAVA_HOME':'/opt/homebrew/Cellar/openjdk/27/libexec/openjdk.jdk/Contents/Home','REA_GHIDRA_STARTUP_TIMEOUT_MS':'330000','REA_MCP_MAX_RESPONSE_BYTES':'10485760'},'timeout_ms':390000,'steps':steps,'oracle_receipt':str(OUT/'fixture-oracles.json'),'oracle_receipt_sha256':hashlib.sha256((OUT/'fixture-oracles.json').read_bytes()).hexdigest(),'target_executed':False}
(OUT/('matrix-'+ATTEMPT+'.plan.json')).write_text(json.dumps(p,indent=2)+'\n');print(json.dumps({'steps':len(steps),'positive_fixtures':sum(overrides.get(f['id'],f['expected_baseline_admission']) for f in j['fixtures'])}))
