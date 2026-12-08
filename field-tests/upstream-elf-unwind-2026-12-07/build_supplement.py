"""Independent frozen-base mutations for directory/mapping and count controls."""
from pathlib import Path
import hashlib,json,struct,tempfile
O=Path(__file__).resolve().parent;source=O/'fixture-oracles.json';r=json.loads(source.read_text());D=Path(tempfile.mkdtemp(prefix='rea-elf-unwind-more-',dir='/private/tmp'));sha=lambda b:hashlib.sha256(b).hexdigest();fixtures=[];cases=[]
def base(id='64-le'):
 f=next(f for f in r['fixtures']if f['id']==id);return f,bytearray.fromhex(f['hex'])
def add(id,b,policy={},success=True,input={}):
 p=D/(id+'.elf');p.write_bytes(b);fixtures.append({'id':id,'path':str(p),'bytes':len(b),'sha256':sha(b),'hex':b.hex(),'origin':'independent frozen-base mutation'});cases.append({'id':id,'fixture':id,'input':{'path':str(p),**input},'expected_success':success,'policy':policy})
f,b=base('datarel-got-dynamic');struct.pack_into('<Q',b,64+2*56+32,32);add('got-dynamic-terminated',b,{'complete':True,'ranges':2})
f,b=base();shoff=struct.unpack_from('<Q',b,40)[0];shnum=struct.unpack_from('<H',b,60)[0];struct.pack_into('<H',b,62,0);add('section-names-undeclared',b,{'partial':True,'ranges':2})
f,b=base();shoff=struct.unpack_from('<Q',b,40)[0];shstr=struct.unpack_from('<H',b,62)[0];struct.pack_into('<Q',b,shoff+shstr*64+8,0x800);add('section-names-compressed',b,{'partial':True,'ranges':2})
f,b=base();struct.pack_into('<H',b,56,3);baseaddr=int(f['facts']['base'],16);struct.pack_into('<IIQQQQQQ',b,64+2*56,1,5,1,baseaddr,0,len(b)-1,len(b)-1,1);add('conflicting-loads',b,{'partial':True,'ranges':0})
f,b=base();struct.pack_into('<H',b,56,3);baseaddr=int(f['facts']['base'],16);struct.pack_into('<IIQQQQQQ',b,64+2*56,1,4,0,baseaddr+f['facts']['frame_offset'],0,0,f['facts']['frame_bytes'],1);add('zero-filled-frame-overlap',b,{'partial':True,'ranges':0})
f,b=base();shoff=struct.unpack_from('<Q',b,40)[0];shstr=struct.unpack_from('<H',b,62)[0];noff,nlen=struct.unpack_from('<QQ',b,shoff+shstr*64+24);names=bytes(b[noff:noff+nlen]);
for before,after in [(b'.eh_frame\0',b'.eh_framX\0'),(b'.eh_frame_hdr\0',b'.eh_frame_hdX\0')]:
 at=noff+names.index(before);b[at:at+len(before)]=after
struct.pack_into('<I',b,64+56,0);add('declared-absence',b,{'complete':True,'ranges':0,'frame_status':'absent'})
f,b=base();sym=next(s for s in f['facts']['sections']if s['name']=='.symtab');b[sym['offset']+24+4]=0x1a;add('ifunc-resolver-symbol',b,{'complete':True,'first_symbol_ifunc':True})
f,b=base();sym=next(s for s in f['facts']['sections']if s['name']=='.symtab');b[sym['offset']+24+4]=0x10;add('notype-symbol',b,{'complete':True,'first_symbol_type':0})
f,b=base();sym=next(s for s in f['facts']['sections']if s['name']=='.symtab');struct.pack_into('<H',b,sym['offset']+24+6,0xffff);add('extended-symbol-owner-unknown',b,{'partial':True,'first_symbol_absent':True})
f,b=base();hdr=f['facts']['header_offset'];b[hdr]=2;add('header-version2-unsupported',b,{'partial':True,'ranges':2})
f,b=base();struct.pack_into('<I',b,f['facts']['frame_offset'],0xfffffff1);add('reserved-record-length',b,{'partial':True,'ranges':0})
f,b=base();struct.pack_into('<H',b,16,4);add('unsupported-core',b,{'code':'unsupported_target'},False)
add('truncated-header',b[:16],{'code':'invalid_request'},False)
r={'version':1,'target_executed':False,'product_imported':False,'base_receipt_sha256':sha(source.read_bytes()),'fixtures':fixtures,'cases':cases,'recipe_correction':'The initial authored dynamic-GOT carrier declares a one-row PT_DYNAMIC without DT_NULL. It remains a malformed control; got-dynamic-terminated corrects that independent recipe for the positive case.'};f=O/'supplement-oracles.json';assert not f.exists();f.write_text(json.dumps(r,indent=2)+'\n');print(json.dumps({'fixtures':len(fixtures),'sha256':sha(f.read_bytes())}))
