"""Public MCP qualification from independent compiler/metadata byte receipts."""
from pathlib import Path
import hashlib,json,sys
OUT=Path(__file__).resolve().parent;attempt=sys.argv[1] if len(sys.argv)>1 else 'attempt01';assert attempt.isascii() and attempt.isalnum()
receipt=OUT/'fixture-oracles.json';data=receipt.read_bytes();assert hashlib.sha256(data).hexdigest()=='ddb9e979451faaa2c9e9920878f5e14cf00c0929ed1d0ea491347fc833f45adb'
j=json.loads(data);runtime=json.loads((OUT/'runtime-manifest.json').read_text())['runtime_root'];steps=[]
baselines={f'mips32r2-{endian}-{kind}-{fp}' for endian in ['little','big'] for kind in ['modern','gnu'] for fp in ['double','fpxx']}
cache_fixture='mips32r2-little-gnu-double';dest=OUT/('mcp-matrix-'+attempt);snapshot=OUT/('gnu-hard-'+attempt+'.snapshot.json')
def add(label,name,args,category,fixture,success=True,**facts):steps.append({'label':label,'name':name,'arguments':args,'expect_success':success,'oracle':{'category':category,'fixture':fixture,**facts}})
for f in j['fixtures']:
 ident=f['id'];accepted=f['expected_provider_admission'];add(ident+'-open','open_binary',{'path':str(Path(j['binary_directory'])/f['filename']),'provider_id':'ghidra'},'open' if accepted else 'refusal',ident,accepted)
 if not accepted:continue
 if ident.endswith('modern-carved'):
  # Admission and readable code do not establish that the engine created a
  # function from a stripped leaf entry. Preserve the observed missing CFG.
  fn=f['functions'][0]
  add(ident+'-function-unavailable','read_function_instructions',{'procedure':hex(fn['address'])},'function-unavailable',ident,False,function=fn['name'])
  add(ident+'-procedures','list_procedures',{},'procedures',ident)
  add(ident+'-image','inspect_native_load_image',{},'image',ident)
  for offset in [0,4]:add(ident+'-instruction-'+str(offset),'inspect_native_instruction',{'address':hex(fn['address']+offset),'decode_unlisted':True},'native-instruction',ident,function=fn['name'],instruction_offset=offset)
  add(ident+'-close','close_binary',{},'close',ident)
  continue
 selected=f['functions'] if ident in baselines else [f['functions'][0]]
 for fn in selected:
  add(ident+'-'+fn['name']+'-instructions','read_function_instructions',{'procedure':hex(fn['address'])},'instructions',ident,function=fn['name'])
  if ident in baselines:add(ident+'-'+fn['name']+'-pseudo','procedure_pseudo_code',{'procedure':hex(fn['address'])},'pseudo',ident,function=fn['name'])
 if ident in baselines:
  add(ident+'-image','inspect_native_load_image',{},'image',ident)
  for index,fn in enumerate([f['functions'][0],next(fn for fn in f['functions'] if fn['name']=='call_add3')]):
   add(ident+'-code'+str(index)+'-bytes','read_bytes',{'address':hex(fn['address']),'length':fn['size']},'bytes',ident,function=fn['name'])
   add(ident+'-code'+str(index)+'-last-offset','address_to_file_offset',{'address':hex(fn['address']+fn['size']-1)},'offset',ident,function=fn['name'],expected_offset=fn['file_offset']+fn['size']-1)
 if ident==cache_fixture:
  add(ident+'-documents','list_documents',{},'documents',ident)
  add(ident+'-cache-instructions','read_function_instructions',{'procedure':hex(f['functions'][0]['address']),'document':{'$json_file':str(dest/(ident+'-documents.evidence.json')),'select':['normalized_result',0]}},'instructions',ident,function=f['functions'][0]['name'])
 add(ident+'-close','close_binary',{'snapshot_path':str(snapshot)} if ident==cache_fixture else {},'close',ident)
f=next(f for f in j['fixtures'] if f['id']==cache_fixture)
add('replay-open','open_binary',{'path':str(Path(j['binary_directory'])/f['filename']),'provider_id':'ghidra','snapshot_path':str(snapshot)},'replay-open',cache_fixture)
add('replay-instructions','read_function_instructions',{'procedure':hex(f['functions'][0]['address']),'document':{'$json_file':str(dest/(cache_fixture+'-documents.evidence.json')),'select':['normalized_result',0]}},'replay-instructions',cache_fixture,function=f['functions'][0]['name'])
add('replay-close','close_binary',{},'close',cache_fixture)
plan={'runtime_root':runtime,'output_dir':str(dest),'environment':{'GHIDRA_INSTALL_DIR':'/opt/homebrew/Cellar/ghidra/12.1.4/libexec','JAVA_HOME':'/opt/homebrew/Cellar/openjdk/27/libexec/openjdk.jdk/Contents/Home','REA_GHIDRA_STARTUP_TIMEOUT_MS':'330000','REA_MCP_MAX_RESPONSE_BYTES':'10485760'},'timeout_ms':390000,'steps':steps,'oracle_receipt':str(receipt),'oracle_receipt_sha256':hashlib.sha256(data).hexdigest(),'snapshot':str(snapshot),'target_executed':False}
(OUT/('matrix-'+attempt+'.plan.json')).write_text(json.dumps(plan,indent=2)+'\n');print(json.dumps({'calls':len(steps),'admitted_fixtures':sum(f['expected_provider_admission'] for f in j['fixtures']),'expected_refusals':sum(not f['expected_provider_admission'] for f in j['fixtures'])}))
