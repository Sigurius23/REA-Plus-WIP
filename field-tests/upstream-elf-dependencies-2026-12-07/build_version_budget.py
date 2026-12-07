"""Freeze a component-heavy version name before exercising the budget boundary."""
from pathlib import Path
import hashlib,json,struct,tempfile
O=Path(__file__).resolve().parent;base=next(f for f in json.loads((O/'fixture-oracles.json').read_text())['fixtures'] if f['id']=='64-le');b=bytearray.fromhex(base['hex']);s=next(s for s in base['facts']['sections']if s['name']=='.dynstr');old=bytes(b[s['offset']:s['offset']+s['bytes']]);name=b'V_'+b'.'.join([b'1']*50000);new=old+name+b'\0';off=(len(b)+7)&~7;b.extend(bytes(off-len(b)));b.extend(new);address=s['address']-s['offset']+off;shoff=struct.unpack_from('<Q',b,40)[0];sh=shoff+s['index']*64
for at,v in [(sh+16,address),(sh+24,off),(sh+32,len(new)),(64+32,len(b)),(64+40,len(b))]:struct.pack_into('<Q',b,at,v)
for row in base['facts']['tags']:
 tag=int(row['tag_hex'],16)
 if tag in [5,10]:struct.pack_into('<Q',b,row['offset']+8,address if tag==5 else len(new))
struct.pack_into('<I',b,base['facts']['where']['gnu.version_r']+16+8,len(old));root=Path(tempfile.mkdtemp(prefix='rea-elf-version-components-',dir='/private/tmp'));p=root/'version-components.elf';p.write_bytes(b);sha=hashlib.sha256(b).hexdigest();f={'id':'version-components','path':str(p),'bytes':len(b),'sha256':sha,'hex':b.hex(),'origin':'independent frozen-base 50000-component version name'}
r={'version':1,'target_executed':False,'product_imported':False,'base_sha256':base['sha256'],'fixtures':[f],'cases':[{'id':'version-component-budget','fixture':f['id'],'input':{'path':str(p),'max_decoded_bytes':2097152},'expected_success':False,'policy':{'limit':'max_decoded_bytes'}},{'id':'version-component-admitted','fixture':f['id'],'input':{'path':str(p)},'expected_success':True,'policy':{'partial':False,'version_components':50000}}]};receipt=O/'version-budget-oracles.json';assert not receipt.exists();receipt.write_text(json.dumps(r,indent=2)+'\n');print({'cases':2,'sha256':hashlib.sha256(receipt.read_bytes()).hexdigest()})
