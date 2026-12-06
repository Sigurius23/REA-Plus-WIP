"""Independent inert MIPS GNU-attribute producer; no REA+ imports or target runs.

ELF carriers wrap whole relocation-free assembled code sections. They are NOT
source-linked executables. GNU attribute bytes are explicitly authored metadata;
LLVM23.1.6 does not support .gnu_attribute. Compiler .ent/.end metadata directives
are omitted before reassembly to suppress non-loadable .pdr relocations. Original
compiler assembly/object bytes and exact code equality are retained.
"""
from __future__ import annotations
import argparse,hashlib,json,shutil,struct,subprocess,tempfile,zlib
from pathlib import Path
OUT=Path(__file__).resolve().parent
LLVM=Path('/opt/homebrew/opt/llvm/bin')
BASE=0x10000
TEXT_BASE=0x11000
CALL_BASE=0x12000
META_BASE=0x13000
FUNCTIONS={
 'return42':'Returns integer42 in v0 through ra; no target execution is claimed.',
 'add3':'Returns signed32 argument a0 plus3 in v0 (source signed-overflow assumptions apply).',
 'abs_value':'Returns negative input negated or nonnegative input unchanged (C INT_MIN is outside defined source behavior).',
 'memory_add7':'Loads signed32 through a0, adds7, stores and returns the result in v0.',
 'add_u64':'Adds two unsigned64 arguments and returns the modulo2^64 result.',
 'stack_pair':'Returns the fifth and sixth signed32 arguments added; their o32 input slots follow the four register argument slots.',
 'choose_double':'Returns left double when selector is nonzero and right otherwise.',
 'store_double':'Stores its double argument through its pointer argument and returns that double.',
 'add_double':'Returns the hardware double-precision sum of two source double arguments.',
 'call_add3':'Allocates24-byte o32 frame, saves ra, executes PC-relative BGEZAL/BAL to authored add3_asm with delay-slot NOP, restores ra and returns; frame restore is return delay slot.',
 'add3_asm':'Adds3 to a0 into v0 and returns through ra with a NOP delay slot.',
}
sha=lambda b:hashlib.sha256(b).hexdigest()
def align(x,a):return (x+a-1)//a*a

def run(argv,timeout=40,require=True):
 p=subprocess.run([str(x) for x in argv],capture_output=True,timeout=timeout)
 def stream(b):
  try:return {'text':b.decode('utf8'),'bytes':len(b),'sha256':sha(b)}
  except UnicodeDecodeError:return {'escaped_utf8':b.decode('utf8','backslashreplace'),'bytes':len(b),'sha256':sha(b),'hex':b.hex()}
 r={'argv':[str(x) for x in argv],'exit_code':p.returncode,'stdout':stream(p.stdout),'stderr':stream(p.stderr)}
 if require and p.returncode:raise RuntimeError(json.dumps(r,indent=2))
 return r

def parse_object(data):
 assert data[:4]==b'\x7fELF' and data[4]==1 and data[5] in (1,2)
 order='<' if data[5]==1 else '>'
 h=struct.unpack_from(order+'HHIIIIIHHHHHH',data,16)
 etype,machine,version,entry,phoff,shoff,flags,ehsize,phsize,phnum,shsize,shnum,shstrndx=h
 assert (etype,machine,version,entry,phoff,phnum,ehsize,shsize)==(1,8,1,0,0,0,52,40)
 sections=[]
 for index in range(shnum):
  name,kind,sflags,addr,offset,size,link,info,alignment,entsize=struct.unpack_from(order+'IIIIIIIIII',data,shoff+index*40)
  assert kind==8 or offset+size<=len(data)
  sections.append({'index':index,'name_offset':name,'type':kind,'flags':sflags,'address':addr,'offset':offset,'size':size,'link':link,'info':info,'alignment':alignment,'entsize':entsize,'data':b'' if kind==8 else data[offset:offset+size]})
 strings=sections[shstrndx]['data']
 def ntbs(b,p):return b[p:b.index(0,p)].decode('utf8')
 for s in sections:s['name']=ntbs(strings,s['name_offset'])
 by_name={s['name']:s for s in sections};symtab=by_name['.symtab'];symstrings=sections[symtab['link']]['data'];symbols=[]
 for pos in range(symtab['offset'],symtab['offset']+symtab['size'],16):
  name,value,size,info,other,section=struct.unpack_from(order+'IIIBBH',data,pos)
  symbols.append({'name':ntbs(symstrings,name),'name_offset':name,'value':value,'size':size,'info':info,'other':other,'section_index':section})
 relocs=[{'name':s['name'],'bytes':s['size'],'target_section':sections[s['info']]['name']} for s in sections if s['type'] in (4,9) and s['size']]
 return {'order':order,'flags':flags,'sections':sections,'by_name':by_name,'symbols':symbols,'strings':symstrings,'local_symbol_count':symtab['info'],'relocations':relocs}


def uleb(value):
 assert value>=0
 out=bytearray()
 while True:
  b=value&127;value>>=7;out.append(b|(128 if value else 0))
  if not value:return bytes(out)

def integer(tag,value,raw_tag=None,raw_value=None):return {'tag':tag,'kind':'integer','integer':str(value),'raw_tag':raw_tag,'raw_value':raw_value}
def string(tag,value):return {'tag':tag,'kind':'string','string_hex':value.hex()}
def compatibility(flag,vendor):return {'tag':32,'kind':'compatibility','integer':str(flag),'string_hex':vendor.hex()}
def encode_attribute(a):
 tag=a.get('raw_tag') or uleb(a['tag']);value=b''
 if a['kind'] in ('integer','compatibility'):value+=a.get('raw_value') or uleb(int(a['integer']))
 if a['kind'] in ('string','compatibility'):value+=bytes.fromhex(a['string_hex'])+b'\0'
 return tag+value

def gnu(order,attributes,foreign=False,scope_tag=1,format_version=65):
 payload=b''.join(encode_attribute(a) for a in attributes)
 scope=uleb(scope_tag)+struct.pack(order+'I',len(uleb(scope_tag))+4+len(payload))+payload
 body=b'gnu\0'+scope
 result=bytes([format_version])+struct.pack(order+'I',4+len(body))+body
 if foreign:
  body=b'vendor-x\0'+b'\xff\x00\x80\x01'
  result+=struct.pack(order+'I',4+len(body))+body
 return result

def compile_variant(scratch,byte_order,march,fp):
 ident=byte_order+'-'+march+'-'+fp;target='mipsel-linux-gnu' if byte_order=='little' else 'mips-linux-gnu'
 original=scratch/(ident+'-original.o');assembly=scratch/(ident+'-compiler.s');assembled=scratch/(ident+'-carrier-input.o');source=scratch/(ident+'-carrier-input.s')
 common=[LLVM/'clang','--target='+target,'-march='+march,'-mabi=32','-'+fp,'-mno-abicalls','-fno-pic','-G0','-O1','-fno-ident','-fno-unwind-tables','-fno-asynchronous-unwind-tables']
 commands=[run(common+['-c',OUT/'controls.c','-o',original]),run(common+['-S',OUT/'controls.c','-o',assembly])]
 compiler_source=assembly.read_text();caller=(OUT/'caller.S').read_text();combined=compiler_source+'\n'+caller
 kept=[];removed=[]
 for index,line in enumerate(combined.splitlines()):
  if line.strip().startswith(('.ent\t','.ent ','.end\t','.end ')):
   removed.append({'line':index+1,'text':line});continue
  kept.append(line)
 final='\n'.join(kept)+'\n';source.write_text(final)
 commands.append(run(common+['-c',source,'-o',assembled]))
 original_bytes=original.read_bytes();data=assembled.read_bytes();before=parse_object(original_bytes);obj=parse_object(data)
 assert obj['relocations']==[],obj['relocations']
 assert before['by_name']['.text']['data']==obj['by_name']['.text']['data']
 assert before['flags']==obj['flags']
 assert len(obj['by_name']['.text']['data'])<CALL_BASE-TEXT_BASE
 caller_symbols={s['name']:s for s in obj['symbols']}
 assert caller_symbols['call_add3']['value']==0 and caller_symbols['add3_asm']['value']==32
 record={'id':ident,'byte_order':byte_order,'march':march,'fp_option':fp,'flags':obj['flags'],'commands':commands,
  'compiler_assembly':compiler_source,'assembled_source':final,'removed_metadata_directives':removed,
  'original_object':{'bytes':len(original_bytes),'sha256':sha(original_bytes),'hex':original_bytes.hex(),'relocations':before['relocations']},
  'carrier_input_object':{'bytes':len(data),'sha256':sha(data),'hex':data.hex(),'relocations':[]},'original_and_reassembled_c_text_identical':True,
  'readelf':run([LLVM/'llvm-readelf','-h','-S','-s','-r','-A',assembled]),'objdump':run([LLVM/'llvm-objdump','-d','--no-show-raw-insn',assembled])}
 return obj,record


def wrap(obj,attributes=None,modern=True,*,section_attrs=None,elf_type=2,flags=None,compression=False):
 order=obj['order'];sections=[{'name':'','type':0,'flags':0,'address':0,'offset':0,'data':b'','alignment':0}]
 remap={}
 for name,address in [('.text',TEXT_BASE),('.text.call',CALL_BASE)]:
  s=obj['by_name'][name];remap[s['index']]=len(sections);sections.append({'name':name,'type':1,'flags':6,'address':address,'offset':address-BASE,'data':s['data'],'alignment':s['alignment']})
 cursor=META_BASE-BASE
 if modern:
  s=obj['by_name']['.MIPS.abiflags'];assert len(s['data'])==24
  remap[s['index']]=len(sections);sections.append({'name':s['name'],'type':0x7000002a,'flags':2,'address':BASE+cursor,'offset':cursor,'data':s['data'],'alignment':8});cursor+=24
 # .reginfo is source metadata, not a relocator or CPU/runtime-state assertion.
 s=obj['by_name']['.reginfo'];assert len(s['data'])==24
 remap[s['index']]=len(sections);sections.append({'name':s['name'],'type':0x70000006,'flags':2,'address':BASE+cursor,'offset':cursor,'data':s['data'],'alignment':4});cursor+=24
 loaded_size=cursor
 if attributes is not None:
  section_attrs=[attributes] if section_attrs is None else section_attrs
  for index,body in enumerate(section_attrs):
   cursor=align(cursor,4)
   encoded=struct.pack(order+'III',1,len(body),1)+zlib.compress(body) if compression else body
   sections.append({'name':'.gnu.attributes'+('' if index==0 else '.'+str(index)),'type':0x6ffffff5,'flags':0x800 if compression else 0,'address':0,'offset':cursor,'data':encoded,'alignment':4});cursor+=len(encoded)
 sym_index=len(sections);sections.append({'name':'.symtab','type':2,'flags':0,'address':0,'offset':0,'data':b'','alignment':4,'entsize':16})
 string_index=len(sections);sections.append({'name':'.strtab','type':3,'flags':0,'address':0,'offset':0,'data':obj['strings'],'alignment':1})
 names_index=len(sections);sections.append({'name':'.shstrtab','type':3,'flags':0,'address':0,'offset':0,'data':b'','alignment':1})
 symbols=bytearray();local_count=0
 for sym in obj['symbols']:
  section=sym['section_index'];value=sym['value']
  if section in remap:
   section=remap[section];value+=sections[section]['address']
  elif section not in (0,0xfff1):
   # Uncarried empty data/BSS and omitted ABI section symbols must not dangle.
   original=obj['sections'][section]
   assert original['size']==0 or (not modern and original['name']=='.MIPS.abiflags'),original['name']
   if sym['name'] or sym['info']!=3:raise AssertionError(('unmapped non-section symbol',sym))
   continue
  if sym['info']>>4==0:local_count+=1
  symbols+=struct.pack(order+'IIIBBH',sym['name_offset'],value,sym['size'],sym['info'],sym['other'],section)
 sections[sym_index]['data']=bytes(symbols);sections[sym_index]['link']=string_index;sections[sym_index]['info']=local_count
 names=bytearray()
 for s in sections:s['name_offset']=len(names);names+=s['name'].encode()+b'\0'
 sections[names_index]['data']=bytes(names)
 for s in sections[sym_index:]:cursor=align(cursor,s['alignment']);s['offset']=cursor;cursor+=len(s['data'])
 shoff=align(cursor,4);data=bytearray(shoff)
 for s in sections[1:]:data[s['offset']:s['offset']+len(s['data'])]=s['data']
 for s in sections:data+=struct.pack(order+'IIIIIIIIII',s['name_offset'],s['type'],s['flags'],s['address'],s['offset'],len(s['data']),s.get('link',0),s.get('info',0),s['alignment'],s.get('entsize',0))
 phdrs=[(1,0,BASE,BASE,loaded_size,loaded_size,5,0x1000)]
 for s in sections:
  if s['type'] in (0x7000002a,0x70000006):phdrs.append((0x70000003 if s['type']==0x7000002a else 0x70000000,s['offset'],s['address'],s['address'],len(s['data']),len(s['data']),4,s['alignment']))
 ident=b'\x7fELF'+bytes([1,1 if order=='<' else 2,1])+bytes(9)
 entry=TEXT_BASE+next(s['value'] for s in obj['symbols'] if s['name']=='return42')
 data[:52]=ident+struct.pack(order+'HHIIIIIHHHHHH',elf_type,8,1,entry,52,shoff,obj['flags'] if flags is None else flags,52,32,len(phdrs),40,len(sections),names_index)
 for index,p in enumerate(phdrs):data[52+index*32:52+(index+1)*32]=struct.pack(order+'IIIIIIII',*p)
 return bytes(data)


def elf_facts(data):
 order='<' if data[5]==1 else '>';h=struct.unpack_from(order+'HHIIIIIHHHHHH',data,16)
 etype,machine,version,entry,phoff,shoff,flags,ehsize,phsize,phnum,shsize,shnum,names_index=h
 sections=[]
 available=min(shnum,max(0,(len(data)-shoff)//40)) if shsize==40 else 0
 for index in range(available):
  name,kind,sflags,addr,offset,size,link,info,alignment,entsize=struct.unpack_from(order+'IIIIIIIIII',data,shoff+index*40)
  sections.append({'index':index,'header_offset':shoff+index*40,'name_offset':name,'type':kind,'flags':sflags,'address':addr,'offset':offset,'size':size,'link':link,'info':info,'alignment':alignment,'entsize':entsize})
 if names_index<len(sections):
  n=sections[names_index];names=data[n['offset']:n['offset']+n['size']]
  for s in sections:
   try:s['name']=names[s['name_offset']:names.index(0,s['name_offset'])].decode()
   except (ValueError,UnicodeDecodeError):s['name']=None
 phavailable=min(phnum,max(0,(len(data)-phoff)//32)) if phsize==32 else 0;programs=[]
 for index in range(phavailable):
  kind,offset,vaddr,paddr,filesz,memsz,pflags,alignment=struct.unpack_from(order+'IIIIIIII',data,phoff+index*32)
  programs.append({'index':index,'header_offset':phoff+index*32,'type':kind,'offset':offset,'address':vaddr,'physical_address':paddr,'size':filesz,'memory_size':memsz,'flags':pflags,'alignment':alignment})
 sources=[];abis=[]
 for kind,table in [('section',sections),('program',programs)]:
  for s in table:
   if kind=='section' and s['type']==0x6ffffff5:
    raw=data[s['offset']:s['offset']+s['size']]
    sources.append({'origin':{'kind':kind,'index':s['index'],'header_offset':s['header_offset']},'offset':s['offset'],'declared_bytes':s['size'],'available_bytes':len(raw),'complete':len(raw)==s['size'],'sha256':sha(raw),'hex':raw.hex(),'flags':s['flags'],'compressed':bool(s['flags']&0x800)})
   if s['type']==(0x7000002a if kind=='section' else 0x70000003):
    raw=data[s['offset']:s['offset']+s['size']];a={'origin':{'kind':kind,'index':s['index'],'header_offset':s['header_offset']},'offset':s['offset'],'declared_bytes':s['size'],'available_bytes':len(raw),'sha256':sha(raw),'hex':raw.hex(),'flags':s['flags'],'compressed':kind=='section' and bool(s['flags']&0x800)}
    if len(raw)==24:
     v=struct.unpack(order+'HBBBBBBIIII',raw);a['values']=dict(zip(['version','isa_level','isa_revision','gpr_size','cpr1_size','cpr2_size','fp_abi','isa_extension','ases','flags1','flags2'],v))
    abis.append(a)
 return {'elf_class':32,'byte_order':'little' if order=='<' else 'big','elf_type':etype,'machine':machine,'e_flags':flags,'entry_point':entry,'program_headers':programs,'section_headers':sections,'tables':[{'kind':'section','offset':shoff,'entry_bytes':shsize,'declared_entries':shnum,'available_complete_entries':available,'coverage':'complete' if available==shnum else 'partial'},{'kind':'program','offset':phoff,'entry_bytes':phsize,'declared_entries':phnum,'available_complete_entries':phavailable,'coverage':'complete' if phavailable==phnum else 'partial'}],'sources':sources,'abi_sources':abis}

def function_facts(obj):
 result=[]
 for s in obj['symbols']:
  if s['name'] not in FUNCTIONS:continue
  section=obj['sections'][s['section_index']];assert section['name'] in ('.text','.text.call') and s['info']==0x12
  base=TEXT_BASE if section['name']=='.text' else CALL_BASE;code=section['data'][s['value']:s['value']+s['size']];assert len(code)==s['size']>0 and len(code)%4==0
  result.append({'name':s['name'],'address':base+s['value'],'file_offset':base-BASE+s['value'],'size':s['size'],'hex':code.hex(),'instruction_sizes':[4]*(s['size']//4),'instruction_count':s['size']//4,'semantics':FUNCTIONS[s['name']]})
 by_name={f['name']:f for f in result};caller=by_name['call_add3'];raw=bytes.fromhex(caller['hex']);word=int.from_bytes(raw[8:12],'little' if obj['order']=='<' else 'big');assert word>>26==1 and word>>21&31==0 and word>>16&31==17
 immediate=word&0xffff;immediate=immediate-65536 if immediate&32768 else immediate
 target=caller['address']+8+4+immediate*4;assert target==by_name['add3_asm']['address']
 assert raw[12:16]==bytes(4)
 return result,{'encoding':'BGEZAL zero / BAL','source_address':caller['address']+8,'return_address':caller['address']+16,'target_address':target,'delay_slot_address':caller['address']+12,'delay_slot_hex':raw[12:16].hex(),'instruction_hex':raw[8:12].hex(),'instruction_word':hex(word),'signed_word_displacement':immediate}


def main():
 ap=argparse.ArgumentParser();ap.add_argument('--keep-binaries',action='store_true');args=ap.parse_args();scratch=Path(tempfile.mkdtemp(prefix='rea-mips-legacy-oracles-'));commands=[];objects={};producer=[];fixtures=[]
 try:
  versions={name:run([LLVM/name,'--version']) for name in ['clang','llvm-readelf','llvm-objdump']}
  for endian in ['little','big']:
   for march,fp in [('mips32r2','mfp32'),('mips32r2','mfpxx'),('mips32r2','msoft-float'),('mips32','mfp32')]:
    obj,record=compile_variant(scratch,endian,march,fp);objects[(endian,march,fp)]=obj;producer.append(record)
  def add(ident,obj,data,expected,description,recipe=None):
   p=scratch/(ident+'.elf');p.write_bytes(data);facts=elf_facts(data);functions,call=function_facts(obj)
   for f in functions:assert data[f['file_offset']:f['file_offset']+f['size']].hex()==f['hex']
   f={'id':ident,'filename':p.name,'bytes':len(data),'sha256':sha(data),'hex':data.hex(),'expected_provider_admission':expected,'policy_note':description,**facts,'functions':functions,'direct_call':call,'source_variant':next(r['id'] for r in producer if objects[(r['byte_order'],r['march'],r['fp_option'])] is obj),'authored_attribute_recipe':None if recipe is None else [{key:(value.hex() if isinstance(value,bytes) else value) for key,value in row.items()} for row in recipe]}
   # Producer outputs are independent observations even when an intentionally
   # malformed control causes a reader failure. Preserve exact stdout bytes.
   f['llvm_readelf']=run([LLVM/'llvm-readelf','-h','-S','-s','-r','-A',p],require=False)
   fixtures.append(f)
  for endian in ['little','big']:
   for fp,label in [('mfp32','double'),('mfpxx','fpxx')]:
    obj=objects[(endian,'mips32r2',fp)];tag=1 if fp=='mfp32' else 5;order=obj['order'];a=[integer(4,tag)]
    add(f'mips32r2-{endian}-modern-{label}',obj,wrap(obj),True,'Existing modern ABI-record hard-float baseline.')
    add(f'mips32r2-{endian}-gnu-{label}',obj,wrap(obj,gnu(order,a),modern=False),True,'Recordless explicit-o32 / MIPS32r2 with explicit GNU FP declaration.',a)
  obj=objects[('little','mips32r2','mfp32')];order=obj['order'];base=gnu(order,[integer(4,1)])
  modern_cases=[('matching',base,True),('conflicting-soft',gnu(order,[integer(4,3)]),False),('conflicting-fpxx',gnu(order,[integer(4,5)]),False),('unknown-tag',gnu(order,[integer(4,1),integer(66,7)]),False)]
  for name,attrs,expected in modern_cases:add('mips32r2-little-modern-gnu-'+name,obj,wrap(obj,attrs),expected,'Modern ABI record plus explicitly authored GNU declaration; compatibility expectation is independent of byte facts.')
  cases=[
   ('duplicate-equal',[integer(4,1),integer(4,1)],True,'Equal repeated FP declarations retain both encodings.'),
   ('duplicate-conflict',[integer(4,1),integer(4,3)],False,'Conflicting repeated FP declarations.'),
   ('msa-zero',[integer(4,1),integer(8,0)],True,'Explicit zero MSA declaration.'),
   ('msa-one',[integer(4,1),integer(8,1)],False,'Unqualified nonzero MSA declaration.'),
   ('compat-zero',[integer(4,1),compatibility(0,b'gnu')],True,'Compound Tag_compatibility zero with exact vendor string.'),
   ('compat-one',[integer(4,1),compatibility(1,b'private-toolchain')],False,'Compound compatibility restricts processing to named toolchain.'),
   ('unknown-integer',[integer(4,1),integer(66,7)],False,'Unknown GNU integer remains distinct from known ABI facts.'),
   ('unknown-string',[integer(4,1),string(65,b'unknown\xffbytes')],False,'Unknown GNU string includes invalid UTF8 bytes.'),
   ('wide-integer',[integer(4,1),integer(66,9007199254740993)],False,'Unknown integer above JavaScript safe integer retains exact decimal.'),
   ('overflow-integer',[integer(4,1),integer(66,1<<70)],False,'Unknown integer outside uint64 retains opaque raw encoding.'),
   ('overflow-tag',[integer(4,1),integer((1<<70)+64,1)],False,'Even unknown tag outside uint64 with full raw encoding.'),
   ('noncanonical-uleb',[integer(4,1,raw_tag=b'\x84\x00',raw_value=b'\x81\x00')],True,'Non-shortest terminating ULEB remains raw, not rewritten.'),
   ('large-string',[integer(4,1),string(65,b'A'*131073+b'\xff')],False,'Large unknown NTBS tests representation growth while retaining raw identity.'),
   ('long-uleb',[integer(4,1),integer(66,0,raw_value=b'\x80'*16384+b'\x00')],False,'Long noncanonical zero ULEB cannot cause unbounded integer growth.'),
   ('soft',[integer(4,3)],False,'Soft-float calling convention is a separate unqualified lane.'),
   ('single',[integer(4,2)],False,'Single-precision ABI is outside this double/FPXX lane.'),
   ('fp64',[integer(4,6)],False,'FP64 register ABI requires another lane.'),
   ('fp-zero',[integer(4,0)],False,'GNU FP zero does not establish a callable floating ABI.'),
   ('fp-missing',[integer(8,0)],False,'GNU section without FP tag remains unknown.'),
  ]
  for name,attrs,expected,note in cases:add('mips32r2-little-gnu-'+name,obj,wrap(obj,gnu(order,attrs),modern=False),expected,note,attrs)
  for name,data,expected,note in [
   ('absent',wrap(obj,None,modern=False),False,'No modern ABI record or GNU attribute source; no inferred fallback.'),
   ('foreign-plus-gnu',wrap(obj,gnu(order,[integer(4,1)],foreign=True),modern=False),False,'Foreign vendor payload deliberately invalid as attribute scope framing; remains opaque alongside known GNU facts.'),
   ('unknown-scope',wrap(obj,gnu(order,[integer(4,1)],scope_tag=127),modern=False),False,'Unknown scope framing is preserved without interpreting as file attributes.'),
   ('future-version',wrap(obj,gnu(order,[integer(4,1)],format_version=66),modern=False),False,'Future format remains opaque.'),
   ('sections-equal',wrap(obj,base,modern=False,section_attrs=[base,base]),True,'Two physical equal GNU sources retain distinct origins.'),
   ('sections-conflict',wrap(obj,base,modern=False,section_attrs=[base,gnu(order,[integer(4,3)])]),False,'Two physical conflicting GNU sources.'),
   ('compressed',wrap(obj,base,modern=False,compression=True),False,'Real ELF32 zlib SHF_COMPRESSED GNU source; raw source is not an uncompressed A-layout.'),
  ]:add('mips32r2-little-gnu-'+name,obj,data,expected,note)
  # Metadata-only malformed controls preserve every source byte. Length words
  # are independently authored; no code or relocation is changed.
  malformed={
   'empty':b'',
   'short-vendor-length':b'A\x10\x00\x00',
   'vendor-zero':b'A'+struct.pack(order+'I',0),
   'vendor-overrun':b'A'+struct.pack(order+'I',0xffffffff)+b'gnu\0',
   'unterminated-vendor':b'A'+struct.pack(order+'I',7)+b'gnu',
   'scope-too-short':b'A'+struct.pack(order+'I',13)+b'gnu\0'+b'\x01'+struct.pack(order+'I',4),
   'scope-overrun':b'A'+struct.pack(order+'I',13)+b'gnu\0'+b'\x01'+struct.pack(order+'I',0xffffffff),
  }
  for name,suffix in [('unterminated-tag',b'\x80'),('unterminated-integer',b'\x04\x80'),('unterminated-string',b'\x41text'),('unterminated-compat-string',b'\x20\x00gnu')]:
   payload=b'\x04\x01'+suffix;scope=b'\x01'+struct.pack(order+'I',5+len(payload))+payload;body=b'gnu\0'+scope;malformed[name]=b'A'+struct.pack(order+'I',4+len(body))+body
  for name,attrs in malformed.items():add('mips32r2-little-gnu-'+name,obj,wrap(obj,attrs,modern=False),False,'Deliberately malformed GNU attribute framing; original raw bytes remain the independent source oracle.')
  data=bytearray(wrap(obj,base,modern=False));facts=elf_facts(data);s=facts['sources'][0];struct.pack_into(order+'I',data,s['origin']['header_offset']+4,1);add('mips32r2-little-gnu-wrong-type',obj,bytes(data),False,'Section name is GNU-like but type is PROGBITS, not SHT_GNU_ATTRIBUTES.')
  data=wrap(obj,base,modern=False);facts=elf_facts(data);cut=facts['tables'][0]['offset']+3*40+17;add('mips32r2-little-gnu-partial-table',obj,data[:cut],False,'Section table is partial; source may exist in unexamined headers and complete inspection is not established.')
  data=wrap(obj,None,modern=True);facts=elf_facts(data);cut=facts['tables'][0]['offset'];add('mips32r2-little-modern-carved',obj,data[:cut],True,'Existing qualified carved ELF: complete program ABI source, unavailable section headers remain explicit; do not tighten this baseline.')
  for name,offset_delta,size in [('source-outside',4096,7),('source-partial',-3,16)]:
   data=bytearray(wrap(obj,base,modern=False));facts=elf_facts(data);source=facts['sources'][0];struct.pack_into(order+'II',data,source['origin']['header_offset']+16,len(data)+offset_delta,size);add('mips32r2-little-gnu-'+name,obj,bytes(data),False,'Declared GNU source extends beyond captured file; available-prefix source bytes remain independently bound.')
  for endian in ['little','big']:
   legacy=objects[(endian,'mips32','mfp32')];add('mips32r1-'+endian+'-modern',legacy,wrap(legacy),False,'Exploratory independently compiled MIPS32r1; first lane does not widen ISA revision admission.')
  for endian in ['little','big']:
   modern_obj=objects[(endian,'mips32r2','mfp32')];endian_order=modern_obj['order']
   for section_only in [False,True]:
    data=bytearray(wrap(modern_obj));facts=elf_facts(data)
    abi_section=next(section for section in facts['section_headers'] if section['type']==0x7000002a)
    struct.pack_into(endian_order+'I',data,abi_section['header_offset']+8,abi_section['flags']|0x800)
    if section_only:
     reg=next(row for row in facts['program_headers'] if row['type']==0x70000000)
     data[52+32:52+64]=data[reg['header_offset']:reg['header_offset']+32]
     struct.pack_into(endian_order+'H',data,44,2)
    add('mips32r2-'+endian+'-modern-compressed-'+('section-only' if section_only else 'program-alias'),modern_obj,bytes(data),False,'SHF_COMPRESSED marks a modern ABI section even though its raw bytes happen to match a valid24-byte ABI record; do not reinterpret raw compressed declarations as ordinary ABI flags.')
  for name,extra in [('pic',2),('unknown-low-bit',0x80)]:
   add('mips32r2-little-gnu-'+name,obj,wrap(obj,base,modern=False,flags=obj['flags']|extra),False,'Recordless lane does not qualify this additional header flag; complete source identity is unchanged.')
  add('mips32r2-little-gnu-noreorder-zero',obj,wrap(obj,base,modern=False,flags=obj['flags']&~1),True,'Recordless standard instruction lane permits omission of NOREORDER declaration; flags and unchanged source code are explicit.')
  # Preserve source and producer identity before freezing the receipt.
  receipt={'version':1,'status':'draft-awaiting-policy-review','scope':'Independent inert MIPS compiler/ELF/GNU source facts, not REA+ parser or provider qualification','target_executed':False,'source_linked_executables':False,'gnu_attributes_compiler_emitted':False,'binary_directory':str(scratch),'sources':[{'path':p.name,'bytes':len(p.read_bytes()),'sha256':sha(p.read_bytes())} for p in [OUT/'controls.c',OUT/'caller.S',Path(__file__)]],'tool_versions':versions,'producer_variants':producer,'fixtures':fixtures}
  (OUT/'fixture-oracles-draft.json').write_text(json.dumps(receipt,indent=2)+'\n')
  print(json.dumps({'binary_directory':str(scratch),'fixtures':len(fixtures),'bytes':sum(f['bytes'] for f in fixtures),'provisional_positive':sum(f['expected_provider_admission'] is True for f in fixtures),'provisional_refused':sum(f['expected_provider_admission'] is False for f in fixtures),'policy_review':sum(f['expected_provider_admission'] is None for f in fixtures)}))
 finally:
  if not args.keep_binaries:shutil.rmtree(scratch)
if __name__=='__main__':main()
