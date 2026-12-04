"""Build public MCP checks from the independent frozen producer receipt."""
import json, hashlib
from pathlib import Path
OUT=Path(__file__).resolve().parent
ROOT=OUT.parents[1]
receipt=OUT/'fixture-oracles.json'
j=json.loads(receipt.read_text())
base=json.loads((OUT/'smoke-attempt02.plan.json').read_text())
steps=[]
def add(label,name,args,success=True,oracle=None,valid=True):
 step={'label':label,'name':name,'arguments':args,'expect_success':success}
 if oracle:step['oracle']=oracle
 if not valid:step['expect_input_valid']=False
 steps.append(step)
for f in j['fixtures']:
 ident=f['id'];args={'path':str(Path(j['binary_directory'])/f['filename']),'format':'gamecube-dol','provider_id':'ghidra'}
 if not f['expected_baseline_admission']:
  add(ident+'-open','open_binary',args,False,{'category':'rejection','fixture':ident});continue
 add(ident+'-open','open_binary',args,oracle={'category':'open','fixture':ident})
 add(ident+'-image','inspect_native_load_image',{},oracle={'category':'image','fixture':ident})
 add(ident+'-entry-instructions','read_function_instructions',{'procedure':hex(f['entry_point'])},oracle={'category':'entry-instructions','fixture':ident})
 add(ident+'-entry-pseudo','procedure_pseudo_code',{'procedure':hex(f['entry_point'])},oracle={'category':'entry-pseudo','fixture':ident})
 for sec in f['sections']:
  prefix=ident+'-'+sec['kind']+str(sec['index']);addr=sec['address']
  add(prefix+'-bytes','read_bytes',{'address':hex(addr),'length':sec['size']},oracle={'category':'bytes','fixture':ident,'section_kind':sec['kind'],'section_index':sec['index']})
  for loc,delta in [('first',0),('last',sec['size']-1)]:
   add(prefix+'-'+loc+'-offset','address_to_file_offset',{'address':hex(addr+delta)},oracle={'category':'offset','fixture':ident,'expected_offset':sec['file_offset']+delta})
 if f['bss_gaps']:
  add(ident+'-bss-offset','address_to_file_offset',{'address':hex(f['bss_gaps'][0]['address'])},False,{'category':'bss-refusal','fixture':ident})
 closeargs={}
 if ident=='dol-sparse-bss':closeargs={'snapshot_path':str(OUT/'sparse.snapshot.json')}
 add(ident+'-close','close_binary',closeargs,oracle={'category':'close','fixture':ident})
base['steps']=steps;base['output_dir']=str(OUT/'mcp-matrix-attempt01');base['oracle_receipt']=str(receipt);base['oracle_receipt_sha256']=hashlib.sha256(receipt.read_bytes()).hexdigest();base['target_executed']=False
(OUT/'matrix-attempt01.plan.json').write_text(json.dumps(base,indent=2)+'\n')
print(json.dumps({'steps':len(steps),'positives':sum(f['expected_baseline_admission'] for f in j['fixtures'])}))
