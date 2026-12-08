"""A PT_LOAD supplies addresses even when a section's sh_addr is not authoritative."""
from pathlib import Path
import hashlib,json,struct,tempfile
O=Path(__file__).resolve().parent;j=json.loads((O/'fixture-oracles.json').read_text());f=next(f for f in j['fixtures']if f['id']=='64-le');D=Path(tempfile.mkdtemp(prefix='rea-elf-unwind-nonalloc-',dir='/private/tmp'));fixtures=[];cases=[];sha=lambda b:hashlib.sha256(b).hexdigest()
for kind,name in [('frame','.eh_frame'),('header','.eh_frame_hdr')]:
 b=bytearray.fromhex(f['hex']);s=next(s for s in f['facts']['sections']if s['name']==name);shoff=struct.unpack_from('<Q',b,40)[0];at=shoff+s['index']*64;struct.pack_into('<Q',b,at+8,0);struct.pack_into('<Q',b,at+16,0);id='nonalloc-'+kind+'-load-address';p=D/(id+'.elf');p.write_bytes(b);fixtures.append({'id':id,'path':str(p),'bytes':len(b),'sha256':sha(b),'hex':b.hex(),'origin':'independent frozen-base mutation','facts':f['facts']});cases.append({'id':id,'fixture':id,'input':{'path':str(p)},'expected_success':True,'policy':{'complete':True,'agreement':'agree','ranges':2,'address_from_load':True}})
r={'version':1,'target_executed':False,'product_imported':False,'base_sha256':f['sha256'],'fixtures':fixtures,'cases':cases};p=O/'nonalloc-oracles.json';assert not p.exists();p.write_text(json.dumps(r,indent=2)+'\n');print({'cases':2,'sha256':sha(p.read_bytes())})
