"""Independent inert ELF/EH encoder; frozen before product implementation."""
from pathlib import Path
import struct,json,copy,hashlib,tempfile,subprocess
O=Path(__file__).resolve().parent;D=Path(tempfile.mkdtemp(prefix='rea-elf-unwind-oracles-',dir='/private/tmp'));sha=lambda b:hashlib.sha256(b).hexdigest()
def uleb(n):
 out=bytearray()
 while True:
  v=n&127;n>>=7;out.append(v|(128 if n else 0))
  if not n:return bytes(out)
def sleb(n):
 out=bytearray()
 while True:
  v=n&127;n>>=7;done=(n==0 and v&64==0)or(n==-1 and v&64!=0);out.append(v|(0 if done else 128))
  if done:return bytes(out)
BASE={'sections':True,'header':True,'program_header':True,'symbols':True,'got':'section','encoding':0x1b,'lsda_encoding':0x1b,'personality':True,'augmentation':b'zPLR','version':1,'terminated':True,'type':3,'code_alignment':1,'data_alignment':-8,'return_register':16}
def make(bits,little,changes):
 c=copy.deepcopy(BASE);c.update(changes);wide=bits==64;order='<'if little else'>';pack=lambda fmt,*v:struct.pack(order+fmt,*v);base=c.get('base',0x1234000000000000 if wide else 0x8048000);word='Q'if wide else'I';eh,ph,sh=(64,56,64)if wide else(52,32,40);data=bytearray(0x600);frameoff=len(data);personality=base+0x400;lsda=base+0x500;got=base+0x550;fns=[(base+0x210,0x20),(base+0x260,0x30)]
 if c.get('wrap'):fns[0]=(0xfffffff0,0x30)
 def encoded(value,encoding,field_va,context=None,length=False):
  if encoding==255:return b''
  fmt=encoding&15;app=encoding&0x70
  if not length and value!=0:
   if app==0x10:value-=field_va
   elif app==0x20:value-=base
   elif app==0x30:value-=context if context is not None else got
   elif app==0x40:value-=context or 0
  if fmt==1:return uleb(value)
  if fmt==9:return sleb(value)
  widths={0:(8 if wide else 4),2:2,3:4,4:8,8:(8 if wide else 4),10:2,11:4,12:8};w=widths[fmt];signed=fmt in[8,10,11,12]
  return int(value).to_bytes(w,'little'if little else'big',signed=signed)
 # Fixed-width CIE IDs in .eh_frame, even after an extended length escape.
 prefix=12 if c.get('extended')else 4
 aug=c['augmentation'];body=bytearray(pack('I',0)+bytes([c['version']])+aug+b'\0'+uleb(c['code_alignment'])+sleb(c['data_alignment'])+(bytes([c['return_register']])if c['version']==1 else uleb(c['return_register'])))
 if c.get('unterminated_augmentation'):body=bytearray(pack('I',0)+bytes([1])+b'X'*9)
 else:
  payload=bytearray()
  for letter in aug[1:]if aug.startswith(b'z')else aug:
   if letter==ord('P'):
    payload.append(0x1b);field=base+frameoff+prefix+len(body)+1+len(payload);payload.extend(encoded(personality,0x1b,field))
   elif letter==ord('L'):payload.append(c['lsda_encoding'])
   elif letter==ord('R'):payload.append(c['encoding'])
  if aug.startswith(b'z'):body.extend(uleb(len(payload)))
  body.extend(payload);body.extend(b'\x0c\x07\x08')
 if c.get('leb_overflow'):
  at=4+1+len(aug)+1;body[at:at+len(uleb(c['code_alignment']))]=b'\x80'*10+b'\x02'
 cie=pack('IQ',0xffffffff,len(body))if c.get('extended')else pack('I',len(body));cie+=body;frame=bytearray(cie);cie_offset=frameoff;fdes=[]
 for index,(fn,size)in enumerate(fns):
  at=frameoff+len(frame);field=at+prefix;pointer=field-cie_offset
  if c.get('bad_cie_pointer')and index==0:pointer+=1
  body=bytearray(pack('I',pointer));start=0 if c.get('null_start')and index==0 else fn
  address_va=base+at+prefix+len(body)
  if c['encoding']==0x50:
   pad=(-(address_va))%(8 if wide else 4);body.extend(bytes(pad));address_va+=pad
  body.extend(encoded(start,c['encoding'],address_va))
  size=-1 if c.get('negative_size')and index==0 else size
  body.extend(encoded(size,c['encoding']&15,0,length=True))
  if aug.startswith(b'z'):
   lenc=c['lsda_encoding'];payload=b''
   if ord('L')in aug and lenc!=255:
    where=base+at+prefix+len(body)+1;payload=encoded(0 if c.get('null_lsda')else lsda,lenc,where,context=fn if lenc&0x70==0x40 else got)
   body.extend(uleb(len(payload))+payload)
  body.extend(b'\x00\x00');record=(pack('IQ',0xffffffff,len(body))if c.get('extended')else pack('I',len(body)))+body;frame.extend(record);fdes.append({'index':index,'offset':at,'bytes':len(record),'start':hex(fn),'size':str(size),'end':hex((fn+max(0,size))&((1<<bits)-1))})
 if c.get('truncate'):frame=frame[:-5]
 if c['terminated']:frame.extend(pack('I',0))
 if c.get('trailing'):frame.extend(b'\x99')
 data.extend(frame);hdr_off=(len(data)+7)&~7;data.extend(bytes(hdr_off-len(data)));hdr=bytearray();rows=[]
 if c['header']:
  ptrenc=c.get('header_pointer_encoding',0x1b);countenc=c.get('count_encoding',3);tableenc=c.get('table_encoding',0x3b);count=c.get('header_count',2);hdr.extend(bytes([1,ptrenc,countenc,tableenc]));ptr=base+frameoff+(4 if c.get('header_pointer_mismatch')else 0);hdr.extend(encoded(ptr,ptrenc,base+hdr_off+4));hdr.extend(encoded(count,countenc,base+hdr_off+len(hdr),length=True));seq=list(range(2))
  if c.get('reverse_header'):seq.reverse()
  if c.get('duplicate_header'):seq=[0,0]
  if countenc!=255 and tableenc!=255:
   for i in seq:
    start=int(fdes[i]['start'],16);fde=fdes[0 if c.get('shared_fde')else i]['offset'];at=hdr_off+len(hdr);hdr.extend(encoded(start,tableenc,base+at,context=base+hdr_off));hdr.extend(encoded(base+fde,tableenc,base+hdr_off+len(hdr),context=base+hdr_off));rows.append({'start':hex(start),'fde_offset':fde,'offset':at})
  data.extend(hdr)
 sections=[]
 def sec(name,kind,flags,off,size,link=0,info=0,entry=0,address=None):sections.append({'index':len(sections)+1,'name':name,'type':kind,'flags':flags,'offset':off,'bytes':size,'address':base+off if address is None else address,'link':link,'info':info,'entry_size':entry})
 sec('.text',1,6,0x200,0x300);sec('.eh_frame',1,2,frameoff,len(frame));
 if c['header']:sec('.eh_frame_hdr',1,2,hdr_off,len(hdr))
 if c.get('debug_frame'):sec('.debug_frame',1,0,0x510,12,address=0)
 if c['got']=='section':sec('.got.plt',1,3,0x550,16)
 if c['got']=='dynamic':
  dyn=pack(word*2,3,got)+pack(word*2,0,0);data[0x580:0x580+len(dyn)]=dyn;sec('.dynamic',6,3,0x580,len(dyn),entry=8 if bits==32 else 16)
 if c.get('arm_exidx'):sec('.ARM.exidx',0x70000001,0x82,0x510,16)
 if c.get('duplicate_frame'):sec('.eh_frame',1,2,0x510,12)
 if c['symbols']:
  st=b'\0'+c.get('symbol_name',b'alpha')+b'\0beta\0';so=(len(data)+7)&~7;data.extend(bytes(so-len(data)));data.extend(st);stridx=len(sections)+1;sec('.strtab',3,0,so,len(st),address=0);syoff=(len(data)+7)&~7;data.extend(bytes(syoff-len(data)));sy=bytearray(bytes(24 if wide else 16))
  for name,value,size in [(1,*fns[0]),(len(c.get('symbol_name',b'alpha'))+2,*fns[1])]:sy.extend(pack('IBBHQQ',name,0x12,0,1,value,size)if wide else pack('IIIBBH',name,value,size,0x12,0,1))
  data.extend(sy);sec('.symtab',2,0,syoff,len(sy),link=stridx,info=1,entry=24 if wide else 16,address=0)
 names=b'\0'+b''.join(s['name'].encode()+b'\0'for s in sections)+b'.shstrtab\0';noff=(len(data)+7)&~7;data.extend(bytes(noff-len(data)));data.extend(names);sec('.shstrtab',3,0,noff,len(names),address=0)
 for s in sections:
  if s['name']==c.get('compressed'):s['flags']|=0x800
  if s['name']==c.get('nobits'):s['type']=8
  if s['name']==c.get('past_eof'):s['bytes']=0x100000
 if c.get('no_frame_declaration'):sections=[s for s in sections if s['name']!='.eh_frame'];
 # Re-index after optional omission and correct the symbol link.
 for i,s in enumerate(sections,1):s['index']=i
 for s in sections:
  if s['type']==2:s['link']=next(v['index']for v in sections if v['name']=='.strtab')
 shoff=(len(data)+7)&~7 if c['sections']else 0
 if c['sections']:
  data.extend(bytes(shoff-len(data)));data.extend(bytes(sh))
  for s in sections:
   name=names.index(s['name'].encode()+b'\0');data.extend(pack('IIQQQQIIQQ'if wide else'IIIIIIIIII',name,s['type'],s['flags'],s['address'],s['offset'],s['bytes'],s['link'],s['info'],8,s['entry_size']))
 else:sections=[]
 programs=[(1,0,base,len(data),len(data),5)]
 if c['program_header']and c['header']:programs.append((0x6474e550,hdr_off,base+hdr_off,len(hdr),len(hdr),4))
 if c['got']=='dynamic':programs.append((2,0x580,base+0x580,16 if wide else 8,32 if wide else 16,6))
 # Reserve three program headers regardless of active count.
 ident=b'\x7fELF'+bytes([2 if wide else 1,1 if little else 2,1])+bytes(9);data[:eh]=ident+pack('HHIQQQIHHHHHH'if wide else'HHIIIIIHHHHHH',c['type'],62 if wide and little else 21 if wide else 3 if little else 20,1,base+0x210,eh,shoff,0,eh,ph,len(programs),sh,len(sections)+1 if sections else 0,len(sections)if sections else 0)
 for i,(kind,off,va,fs,ms,flags)in enumerate(programs):struct.pack_into(order+('IIQQQQQQ'if wide else'IIIIIIII'),data,eh+i*ph,*((kind,flags,off,va,va,fs,ms,8)if wide else(kind,off,va,va,fs,ms,flags,4)))
 return bytes(data),{'bits':bits,'byte_order':'little'if little else'big','base':hex(base),'cie_offset':cie_offset,'frame_offset':frameoff,'frame_bytes':len(frame),'header_offset':hdr_off,'header_bytes':len(hdr),'fdes':fdes,'header_rows':rows,'sections':sections,'config':{k:v for k,v in c.items()if not isinstance(v,bytes)},'augmentation_hex':aug.hex()}
fixtures=[];cases=[]
def case(id,bits=64,little=True,changes={},input={},success=True,policy={}):
 b,f=make(bits,little,changes);p=D/(id+'.elf');p.write_bytes(b);fixtures.append({'id':id,'path':str(p),'bytes':len(b),'sha256':sha(b),'hex':b.hex(),'origin':'independent inert format carrier','facts':f});cases.append({'id':id,'fixture':id,'input':{'path':str(p),**input},'expected_success':success,'policy':policy})
for bits in[32,64]:
 for little in[True,False]:case(str(bits)+('-le'if little else'-be'),bits,little)
case('version3',changes={'version':3});case('extended-length',changes={'extended':True});case('unsorted-header',changes={'reverse_header':True},policy={'partial':True,'agreement':'disagree','search_order':'unsorted'});case('duplicate-header-row',changes={'duplicate_header':True},policy={'partial':True,'agreement':'disagree'});case('shared-fde-pointer',changes={'shared_fde':True},policy={'partial':True,'agreement':'disagree'});case('header-pointer-mismatch',changes={'header_pointer_mismatch':True},policy={'partial':True});case('omit-header-count',changes={'count_encoding':255,'table_encoding':255});case('omit-header-table',changes={'table_encoding':255});case('indirect-header-count',changes={'count_encoding':0x83},policy={'partial':True});case('indirect-header-table',changes={'table_encoding':0xbb},policy={'partial':True});case('indirect-header-frame',changes={'header_pointer_encoding':0x9b},policy={'partial':True});case('wide-header-count',changes={'header_count':0x100000001,'count_encoding':4},policy={'partial':True});case('stripped-sections',changes={'sections':False});case('header-only-frame',changes={'no_frame_declaration':True});case('no-header',changes={'header':False,'program_header':False});case('bounded-unterminated',changes={'terminated':False});case('trailing-after-terminator',changes={'trailing':True},policy={'partial':True});case('unknown-augmentation',changes={'augmentation':b'zXLR'},policy={'partial':True});case('version4-unsupported',changes={'version':4},policy={'partial':True});case('datarel-got-section',changes={'encoding':0x3b});case('datarel-got-dynamic',changes={'encoding':0x3b,'got':'dynamic'});case('datarel-unresolved',changes={'encoding':0x3b,'got':'none'},policy={'partial':True});case('textrel',changes={'encoding':0x2b});case('function-relative-lsda',changes={'lsda_encoding':0x4b});case('aligned-pointer',changes={'encoding':0x50});case('indirect-fde',changes={'encoding':0x9b},policy={'partial':True,'ranges':0});case('zero-initial-location',changes={'null_start':True},policy={'ranges':1});case('zero-lsda',changes={'null_lsda':True});case('wrapped-end',bits=32,changes={'wrap':True,'encoding':0,'table_encoding':0},policy={'wraps':True});case('negative-range',changes={'negative_size':True},policy={'partial':True,'ranges':1});case('wide-cie-operands',changes={'version':3,'code_alignment':(1<<63)+5,'data_alignment':-(1<<62)+3,'return_register':(1<<63)+7});case('overflowing-leb',changes={'leb_overflow':True},policy={'partial':True});case('bad-cie-pointer',changes={'bad_cie_pointer':True},policy={'partial':True,'ranges':1});case('truncated-fde',changes={'truncate':True},policy={'partial':True});case('unterminated-augmentation',changes={'unterminated_augmentation':True},policy={'partial':True});case('duplicate-frame-section',changes={'duplicate_frame':True},policy={'partial':True});case('compressed-frame',changes={'compressed':'.eh_frame'},policy={'partial':True});case('compressed-header',changes={'compressed':'.eh_frame_hdr'},policy={'partial':True});case('compressed-symbol-names',changes={'compressed':'.strtab'},policy={'partial':True});case('nobits-frame',changes={'nobits':'.eh_frame'},policy={'partial':True});case('frame-past-eof',changes={'past_eof':'.eh_frame'},policy={'partial':True});case('debug-frame-present',changes={'debug_frame':True});case('arm-exidx-declared',changes={'arm_exidx':True});case('relocatable',changes={'type':1},policy={'partial':True});case('long-symbol-name',changes={'symbol_name':b'A'*70000});case('latin1-symbol-name',changes={'symbol_name':b'alpha\xff'});case('second-page',input={'offset':1,'limit':1});case('empty-page',input={'offset':100,'limit':1})
for id,input in[('source-budget',{'max_file_bytes':1}),('range-budget',{'max_ranges':1}),('record-budget',{'max_records':1}),('symbol-budget',{'max_symbols':1}),('header-budget',{'max_header_entries':1}),('decoded-budget',{'max_decoded_bytes':1})]:case(id,input=input,success=False,policy={'limit':next(iter(input))})
case('dynamic-budget',changes={'encoding':0x3b,'got':'dynamic'},input={'max_dynamic_entries':0},success=False,policy={'limit':'max_dynamic_entries'})
for f in fixtures:
 if f['id']in ['32-le','32-be','64-le','64-be','extended-length','wide-cie-operands']:
  r=subprocess.run(['/opt/homebrew/opt/llvm/bin/llvm-dwarfdump','--eh-frame',f['path']],capture_output=True,text=True);f['llvm_dwarfdump']={'exit_code':r.returncode,'stdout':r.stdout,'stderr':r.stderr}
r={'version':1,'target_executed':False,'product_imported':False,'producer':'Independent Python struct encoder; inert format carriers, not linker-produced programs','fixtures':fixtures,'cases':cases,'sources':['https://refspecs.linuxbase.org/LSB_5.0.0/LSB-Core-generic/LSB-Core-generic/ehframechpt.html','https://gnu.googlesource.com/gcc/+/refs/tags/releases/gcc-13.3.0/libgcc/unwind-pe.h'],'claim_limits':['No executing loader, CFA evaluator or live stack unwind.','No claim that format carriers are valid executable programs.']};p=O/'fixture-oracles.json';assert not p.exists();p.write_text(json.dumps(r,indent=2)+'\n');print(json.dumps({'fixtures':len(fixtures),'cases':len(cases),'sha256':sha(p.read_bytes()),'scratch':str(D)}))
