"""Independent byte mutations of the frozen base; no product import or execution."""
import json,struct,hashlib,tempfile,copy
from pathlib import Path
O=Path(__file__).resolve().parent;source=O/'fixture-oracles.json';r=json.loads(source.read_text());base=next(f for f in r['fixtures'] if f['id']=='64-le');B=bytes.fromhex(base['hex']);F=base['facts'];D=Path(tempfile.mkdtemp(prefix='rea-elf-dependency-more-',dir='/private/tmp'));sha=lambda b:hashlib.sha256(b).hexdigest();rows=[];cases=[]
def w(b,fmt,at,*v):struct.pack_into('<'+fmt,b,at,*v)
def sec(name):return next(s for s in F['sections']if s['name']=='.'+name)
def shat(name):return struct.unpack_from('<Q',B,40)[0]+sec(name)['index']*64
def add(id,b,policy={},success=True):
 p=D/(id+'.elf');p.write_bytes(b);rows.append({'id':id,'path':str(p),'bytes':len(b),'sha256':sha(b),'hex':b.hex(),'origin':'independent frozen-base mutation','policy':policy});cases.append({'id':id,'fixture':id,'input':{'path':str(p)},'expected_success':success,'policy':policy})
b=bytearray(B);w(b,'H',16,2);add('executable-type',b,{'base_equivalent':True})
b=bytearray(B);w(b,'H',F['where']['gnu.version_r'],2);add('unsupported-version-revision',b,{'partial':True,'need_rows':0})
b=bytearray(B);w(b,'I',F['where']['gnu.version_r']+8,4);add('overlapping-version-aux',b,{'partial':True,'need_aux':0})
b=bytearray(B);w(b,'H',F['where']['gnu.version_r']+16+16+6,2);add('ambiguous-version-index',b,{'partial':True,'first_version':'ambiguous'})
b=bytearray(B);w(b,'Q',shat('dynsym')+32,72);add('symbol-count-disagreement',b,{'partial':True,'symbols':3,'imports':2})
b=bytearray(B);w(b,'Q',shat('gnu.version')+8,0x802);add('compressed-version-indices',b,{'partial':True,'first_version':'unknown'})
b=bytearray(B);w(b,'IIQQQQQQ',64+56,1,4,1,int(F['sections'][1]['address'])-int(F['sections'][1]['offset']),0,len(B)-1,len(B)-1,1);add('conflicting-load-mapping',b,{'partial':True,'unreadable_needed':True})
b=bytearray(B);s=sec('dynstr');w(b,'IIQQQQQQ',64+56,1,4,0,s['address'],0,0,s['bytes'],1);add('zero-filled-load-overlap',b,{'partial':True,'unreadable_needed':True})
b=bytearray(B);w(b,'I',64+56,2);add('multiple-dynamic-segments',b,{'code':'unsupported_target'},False)
add('truncated-header',B[:16],{'code':'invalid_request'},False)
b=bytearray(B);s=sec('dynstr');old=bytes(b[s['offset']:s['offset']+s['bytes']]);text=b':'.join([b'']*140001);new=old+text+b'\0';off=(len(b)+7)&~7;b.extend(bytes(off-len(b)));b.extend(new);address=s['address']-s['offset']+off
w(b,'Q',shat('dynstr')+16,address);w(b,'Q',shat('dynstr')+24,off);w(b,'Q',shat('dynstr')+32,len(new));w(b,'QQ',64+32,len(b),len(b))
for t in F['tags']:
 tag=int(t['tag_hex'],16)
 if tag==5:w(b,'Q',t['offset']+8,address)
 if tag==10:w(b,'Q',t['offset']+8,len(new))
 if tag==15:w(b,'Q',t['offset']+8,len(old))
add('many-empty-search-components',b,{'rpath_components':140001,'partial':False})
receipt={'version':1,'target_executed':False,'product_imported':False,'base_receipt_sha256':sha(source.read_bytes()),'base_fixture_sha256':base['sha256'],'fixtures':rows,'cases':cases}
f=O/'supplement-oracles.json';assert not f.exists();f.write_text(json.dumps(receipt,indent=2)+'\n');print({'fixtures':len(rows),'sha256':sha(f.read_bytes())})
