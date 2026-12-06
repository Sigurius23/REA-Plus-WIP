"""Check real public admission, retained encoded bytes and exact source identities."""
from pathlib import Path
import hashlib,json
O=Path(__file__).resolve().parent;read=lambda p:json.loads(p.read_text());plan=read(O/'encoding-public.plan.json');receipt=Path(plan['oracle_receipt']);assert hashlib.sha256(receipt.read_bytes()).hexdigest()==plan['oracle_receipt_sha256'];j=read(receipt);fixtures={f['id']:f for f in j['fixtures']};dest=Path(plan['output_dir']);summary=read(dest/'summary.json');assert summary['status']=='completed';lineage=summary['verifier_run']['process_lineage'];assert lineage['status']=='verified' and lineage['descendants']==[];calls=read(dest/'invocations.json');assert len(calls)==len(plan['steps']);rows=[]
def find(value,key):
 out=[]
 if isinstance(value,dict):
  if key in value:out.append(value[key])
  for v in value.values():out.extend(find(v,key))
 elif isinstance(value,list):
  for v in value:out.extend(find(v,key))
 return out
for step,call in zip(plan['steps'],calls):
 assert call['thrown'] is None
 if step['name']!='open_binary':continue
 f=fixtures[step['oracle']['fixture']];b=Path(step['arguments']['path']).read_bytes();assert len(b)==f['bytes'] and hashlib.sha256(b).hexdigest()==f['sha256'];reply=read(dest/call['reply']);assert call['is_error']==(not step['expect_success'])
 row={'fixture':f['id'],'public_admitted':step['expect_success'],'source_sha256':f['sha256']}
 if not step['expect_success']:
  error=json.loads(reply['content'][0]['text'])['error'];row['error_code']=error['code']
  if f['sht_compressed'] and f['family']=='mips':assert 'SHF_COMPRESSED' in json.dumps(error) and 'payload offset' in json.dumps(error)
  if f['family']=='riscv':
   attributes=find(error,'riscv_attributes');assert attributes
   for a in attributes:
    sections=[s for s in a['sources'] if s['origin']['kind']=='section']
    if f['sht_compressed']:
     assert len(sections)==1;s=sections[0];d=f['declarations'];assert (s['fileOffset'],s['size'],s['sourceBytes'],s['sha256'])==(d['source_offset'],d['source_bytes'],d['source_bytes'],d['source_sha256'])
     assert int(s['sectionFlags'])&0x800 and s['formatVersion'] is None and s['vendors']==[] and s['parseStatus']=='partial';assert s['capture']=={'kind':'complete','rawHex':d['source_hex']};row['opaque_encoded_source_verified']=True
 rows.append(row)
assert len(rows)==20
report={'status':'passed','calls':len(calls),'admitted':sum(r['public_admitted'] for r in rows),'refusals':sum(not r['public_admitted'] for r in rows),'native_deep_queries':0,'target_executed':False,'owned_descendants':[],'records':rows};(O/'encoding-public-verification.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({k:v for k,v in report.items() if k!='records'}))
