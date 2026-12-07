"""Independent inert ELF load-time metadata producer; no product imports/execution."""
import copy,hashlib,json,struct,tempfile,subprocess,zipfile,io
from pathlib import Path
O=Path(__file__).resolve().parent;ROOT=O.parents[1];DEST=Path(tempfile.mkdtemp(prefix='rea-elf-dependency-oracles-',dir='/private/tmp'));SHA=lambda b:hashlib.sha256(b).hexdigest();LLVM=Path('/opt/homebrew/opt/llvm/bin')
def elfhash(s):
 h=0
 for c in s:h=(h<<4)+c;g=h&0xf0000000;h^=g>>24;h&=~g
 return h
base={'needed':[b'libc.so',b'libm.so',b'libc.so'],'soname':b'libown.so','rpath':b':$ORIGIN/lib::${LIB}:','runpath':b'${ORIGIN}/next:$PLATFORM','flags':9,'flags1':0x8000801,'versions':True,'hash':'sysv','sections':True,'symbol_versions':[0,2,0x8003,1],'imports':[b'printf',b'weak_fn'],'terminated':True}

def make(bits,little,changes={}):
 c=copy.deepcopy(base);c.update(changes);order='<' if little else '>';wide=bits==64;word='Q' if wide else 'I';pack=lambda fmt,*v:struct.pack(order+fmt,*v);eh,ph,sh=(64,56,64) if wide else (52,32,40);address=c.get('base',0x1234000000000000 if wide else 0x8048000);phnum=3 if c.get('dynamic',True) else 2
 strings=bytearray(b'\0');offsets={b'':0}
 def string(v):
  if v is None:return 0
  if v not in offsets:offsets[v]=len(strings);strings.extend(v+b'\0')
  return offsets[v]
 for x in c['needed']+[c['soname'],c['rpath'],c['runpath'],b'GLIBC_2.9',b'GLIBC_2.10',b'LIBOWN_1.0',b'LIBOWN_1.2',b'exported']+c['imports']:string(x)
 symwidth=24 if wide else 16
 def sym(name,info,shndx,value=0,size=0):
  return pack('IBBHQQ',string(name),info,0,shndx,value,size) if wide else pack('IIIBBH',string(name),value,size,info,0,shndx)
 symbols=bytes(symwidth)+sym(c['imports'][0],0x12,0)+sym(c['imports'][1],0x20,0)+sym(b'exported',0x12,1,16,4)
 count=4
 if c.get('symbol_xindex'):symbols=bytearray(symbols);struct.pack_into(order+'H',symbols,symwidth+(6 if wide else 14),0xffff);symbols=bytes(symbols)
 versym=b''.join(pack('H',x) for x in c['symbol_versions'])
 vn=pack('HHIII',1,2,string(b'libc.so'),16,0)+pack('IHHII',elfhash(b'GLIBC_2.9'),2,2,string(b'GLIBC_2.9'),16)+pack('IHHII',elfhash(b'GLIBC_2.10'),0,3,string(b'GLIBC_2.10'),0)
 vd=pack('HHHHIII',1,1,1,1,elfhash(b'LIBOWN_1.0'),20,28)+pack('II',string(b'LIBOWN_1.0'),0)+pack('HHHHIII',1,0,4,2,elfhash(b'LIBOWN_1.2'),20,0)+pack('II',string(b'LIBOWN_1.2'),8)+pack('II',string(b'LIBOWN_1.0'),0)
 if c.get('broken_verneed'):vn=bytearray(vn);struct.pack_into(order+'I',vn,12,16);vn=bytes(vn)
 sysv=pack('II',1,count)+pack('I',3)+bytes(4*count)
 gh=5381
 for ch in b'exported':gh=((gh*33)+ch)&0xffffffff
 bloom=(1<<(gh%(64 if wide else 32)))|(1<<((gh>>5)%(64 if wide else 32)))
 gnu=pack('IIII',1,3,1,5)+pack(word,bloom)+pack('II',3,gh|1)
 blocks=[['dynstr',3,2,bytes(strings),0,0,1,0],['dynsym',11,2,symbols,1,1,8 if wide else 4,symwidth]]
 if c['hash']=='sysv':blocks.append(['hash',5,2,sysv,2,0,4,4])
 if c['hash']=='gnu':blocks.append(['gnu.hash',0x6ffffff6,2,gnu,2,0,8 if wide else 4,0])
 if c['versions']:blocks += [['gnu.version',0x6fffffff,2,versym,2,0,2,2],['gnu.version_r',0x6ffffffe,2,vn,1,1,4,0],['gnu.version_d',0x6ffffffd,2,vd,1,2,4,0]]
 if c.get('symbol_xindex'):blocks.append(['dynsym_shndx',18,2,pack('IIII',0,0,0,1),2,0,4,4])
 interpreter=b'/unopened/ld-test.so\0';blocks.append(['interp',1,2,interpreter,0,0,1,0])
 cursor=eh+phnum*ph;data=bytearray(cursor);where={}
 for block in blocks:
  cursor=(cursor+7)//8*8;data.extend(bytes(cursor-len(data)));where[block[0]]=cursor;data.extend(block[3]);cursor=len(data)
 tags=[]
 for n in c['needed']:tags.append((1,string(n)))
 for tag,key in [(14,'soname'),(15,'rpath'),(29,'runpath')]:
  if c[key] is not None:tags.append((tag,string(c[key])))
 tags += [(5,address+where['dynstr']),(10,len(strings)),(6,address+where['dynsym']),(11,symwidth),(30,c['flags']),(0x6ffffffb,c['flags1'])]
 if c['hash']=='sysv':tags.append((4,address+where['hash']))
 if c['hash']=='gnu':tags.append((0x6ffffef5,address+where['gnu.hash']))
 if c.get('symtabsz'):tags.append((39,len(symbols)))
 if c['versions']:tags += [(0x6ffffff0,address+where['gnu.version']),(0x6ffffffe,address+where['gnu.version_r']),(0x6fffffff,1),(0x6ffffffc,address+where['gnu.version_d']),(0x6ffffffd,2)]
 if c.get('symbol_xindex'):tags.append((34,address+where['dynsym_shndx']))
 for tag in c.get('omit_tags',[]):tags=[t for t in tags if t[0]!=tag]
 for tag,value in c.get('replace_tags',{}).items():tags=[(t,value if t==tag else v)for t,v in tags]
 tags+=c.get('extra_tags',[])
 if c['terminated']:tags.append((0,c.get('null_value',0)))
 dyn=b''.join(pack(word+word,t&((1<<bits)-1),v)for t,v in tags);cursor=(len(data)+7)//8*8;data.extend(bytes(cursor-len(data)));where['dynamic']=cursor;data.extend(dyn);blocks.append(['dynamic',6,2,dyn,1,0,8 if wide else 4,16 if wide else 8])
 names=bytearray(b'\0');nameoff={}
 for b in blocks+[['shstrtab']]:nameoff[b[0]]=len(names);names.extend(b'.'+b[0].encode()+b'\0')
 where['shstrtab']=len(data);data.extend(names);blocks.append(['shstrtab',3,0,bytes(names),0,0,1,0]);shoff=(len(data)+7)//8*8;data.extend(bytes(shoff-len(data)));sections=[{'index':0,'name':'','type':0,'flags':0,'offset':0,'bytes':0,'address':0,'link':0,'info':0,'entry_size':0}]
 for i,b in enumerate(blocks,1):
  name,kind,flags,body,link,info,alignment,entsize=b
  if name==c.get('compressed'):flags|=0x800
  off=where[name];va=address+off if flags&2 else 0
  if name==c.get('disagree'):va+=64
  if name==c.get('short_section'):body=body[:-2]
  sections.append({'index':i,'name':'.'+name,'type':kind,'flags':flags,'offset':off,'bytes':len(body),'address':va,'link':link,'info':info,'entry_size':entsize})
 if c['sections']:
  for s in sections:
   data.extend(pack('IIQQQQIIQQ'if wide else'IIIIIIIIII',nameoff.get(s['name'][1:],0),s['type'],s['flags'],s['address'],s['offset'],s['bytes'],s['link'],s['info'],1,s['entry_size']))
 else:shoff=0;sections=[]
 ident=b'\x7fELF'+bytes([2 if wide else 1,1 if little else 2,1])+bytes(9);data[:eh]=ident+pack('HHIQQQIHHHHHH'if wide else'HHIIIIIHHHHHH',c.get('type',3),62 if wide and little else 21 if wide else 3 if little else 20,1,0,eh,shoff,0,eh,ph,phnum,sh,len(sections),len(sections)-1 if sections else 0)
 programs=[(1,0,address,len(data),len(data),5),(3,where['interp'],address+where['interp'],len(interpreter),len(interpreter),4)]
 if c.get('dynamic',True):programs.append((2,where['dynamic'],address+where['dynamic'],len(dyn),len(dyn),6))
 for i,(kind,off,va,fs,ms,flags)in enumerate(programs):struct.pack_into(order+('IIQQQQQQ'if wide else'IIIIIIII'),data,eh+i*ph,*((kind,flags,off,va,va,fs,ms,8)if wide else(kind,off,va,va,fs,ms,flags,4)))
 if c.get('extended') and sections:
  if wide:struct.pack_into(order+'HH',data,56,0xffff,sh);struct.pack_into(order+'HH',data,60,0,0xffff);struct.pack_into(order+'QII',data,shoff+32,len(sections),len(sections)-1,phnum)
  else:struct.pack_into(order+'H',data,44,0xffff);struct.pack_into(order+'HH',data,48,0,0xffff);struct.pack_into(order+'III',data,shoff+20,len(sections),len(sections)-1,phnum)
 expected={'bits':bits,'byte_order':'little'if little else'big','machine':62 if wide and little else 21 if wide else 3 if little else 20,'type':c.get('type',3),'dynamic':c.get('dynamic',True),'dynamic_offset':where['dynamic'],'tags':[{'index':i,'tag_hex':hex(t&((1<<bits)-1)),'signed_tag':str(t-(1<<bits)if t&(1<<(bits-1))else t),'value_hex':hex(v),'offset':where['dynamic']+i*(16 if wide else 8)}for i,(t,v)in enumerate(tags)],'needed_hex':[n.hex()for n in c['needed']],'strings':{str(v):k.hex()for k,v in offsets.items()},'sections':sections,'where':where,'config':{k:v for k,v in c.items()if k not in ['needed','soname','rpath','runpath','imports']},'needed':[n.decode('latin1')for n in c['needed']],'soname':c['soname'].decode('latin1')if c['soname']is not None else None,'rpath':c['rpath'].decode('latin1')if c['rpath']is not None else None,'runpath':c['runpath'].decode('latin1')if c['runpath']is not None else None}
 return bytes(data),expected

fixtures=[];cases=[]
def case(name,bits=64,little=True,changes={},input={},success=True,policy={}):
 b,facts=make(bits,little,changes);path=DEST/(name+'.elf');path.write_bytes(b);fixtures.append({'id':name,'path':str(path),'bytes':len(b),'sha256':SHA(b),'hex':b.hex(),'origin':'authored-format-carrier','facts':facts});cases.append({'id':name,'fixture':name,'input':{'path':str(path),**input},'expected_success':success,'policy':policy})
for bits in [32,64]:
 for little in [True,False]:case(str(bits)+('-le'if little else'-be'),bits,little)
case('gnu-hash',changes={'hash':'gnu'});case('stripped-gnu-hash',changes={'hash':'gnu','sections':False});case('stripped-sysv-hash',changes={'sections':False});case('size-declared-no-hash',changes={'hash':'none','symtabsz':True});case('extended-numbering',changes={'extended':True})
case('no-dynamic',changes={'dynamic':False});case('needed-duplicates',changes={'needed':[b'libc.so']*4});case('empty-needed',changes={'needed':[b'']},policy={'partial':True});case('latin1-name',changes={'needed':[b'lib\xff.so']});case('long-name-70000',changes={'needed':[b'X'*70000]});case('nonzero-null-value',changes={'null_value':0xfedcba9876543210});case('wide-flags-and-unknown-tag',changes={'flags1':0x8000000008000801,'extra_tags':[((1<<64)-1,0xfedcba9876543210)]})
case('unresolved-version',changes={'symbol_versions':[0,2,0x8007,1]},policy={'partial':True});case('missing-strtab-tag',changes={'omit_tags':[5]},policy={'partial':True,'no_section_fallback':True});case('missing-symbol-tag',changes={'omit_tags':[6]},policy={'no_section_imports':True});case('orphan-version-sections',changes={'omit_tags':[0x6ffffff0,0x6ffffffe,0x6fffffff,0x6ffffffc,0x6ffffffd]},policy={'no_section_versions':True});case('missing-terminator',changes={'terminated':False},policy={'partial':True});case('duplicate-strtab-tag',changes={'extra_tags':[(5,0)]},policy={'partial':True});case('bad-string-offset',changes={'replace_tags':{1:0xffffffffffffffff}},policy={'partial':True});case('short-versym',changes={'short_section':'gnu.version'},policy={'partial':True});case('section-disagrees',changes={'disagree':'dynsym'},policy={'partial':True});case('version-count-mismatch',changes={'broken_verneed':True},policy={'partial':True});case('encoded-dynstr',changes={'compressed':'dynstr'},policy={'partial':True});case('encoded-dynsym',changes={'compressed':'dynsym'},policy={'partial':True});case('extended-symbol-index',changes={'symbol_xindex':True});case('missing-extended-index-pointer',changes={'symbol_xindex':True,'omit_tags':[34]},policy={'partial':True})
case('needed-budget',input={'max_needed':1},success=False,policy={'limit':'max_needed'});case('dynamic-entry-budget',input={'max_dynamic_entries':1},success=False,policy={'limit':'max_dynamic_entries'});case('version-budget',input={'max_versions':1},success=False,policy={'limit':'max_versions'});case('symbol-budget',input={'max_symbols':1},success=False,policy={'limit':'max_symbols'});case('import-budget',input={'max_imports':1},success=False,policy={'limit':'max_imports'});case('gnu-hash-budget',changes={'hash':'gnu'},input={'max_hash_entries':0},success=False,policy={'limit':'max_hash_entries'});case('source-budget',input={'max_file_bytes':1},success=False,policy={'limit':'max_file_bytes'});case('decoded-budget',input={'max_decoded_bytes':1},success=False,policy={'limit':'max_decoded_bytes'});case('unsupported-relocatable',changes={'type':1},success=False,policy={'code':'unsupported_target'})
# Installed LLVM is an independent reader, not the result producer.
for f in fixtures:
 if f['id']in ['32-le','32-be','64-le','64-be','gnu-hash','stripped-gnu-hash','size-declared-no-hash','extended-numbering','extended-symbol-index']:
  r=subprocess.run([str(LLVM/'llvm-readelf'),'--file-header','--program-headers','--dynamic-table','--version-info','--dyn-symbols',f['path']],capture_output=True,text=True);f['llvm_readelf']={'exit_code':r.returncode,'stdout':r.stdout,'stderr':r.stderr}
receipt={'version':1,'target_executed':False,'product_imported':False,'binary_directory':str(DEST),'producer':'Independent Python struct encoder, original byte-format carriers; not linked programs','fixtures':fixtures,'cases':cases,'sources':['https://gabi.xinuos.com/elf/08-dynamic.html','https://sourceware.org/gnu-gabi/program-loading-and-dynamic-linking.txt'],'claim_limits':['No linker-generated image or ABI/runtime compatibility claim from authored carriers.','Expected dynamic ordering/raw values derive from the source recipe, not product output.']}
f=O/'fixture-oracles.json';assert not f.exists();f.write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps({'fixtures':len(fixtures),'cases':len(cases),'sha256':SHA(f.read_bytes()),'scratch':str(DEST)}))
