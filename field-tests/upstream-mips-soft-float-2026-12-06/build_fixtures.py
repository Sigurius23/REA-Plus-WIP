"""Independent inert MIPS soft-float producer; no REA+ imports or target runs.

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
 'identity_float':'Returns its source float argument unchanged.',
 'identity_double':'Returns its source double argument unchanged.',
 'choose_float':'Returns left float when selector is nonzero and right otherwise.',
 'store_float':'Stores its float argument through its pointer argument and returns that float.',
 'double_after_one_int':'Returns its double argument following one signed32 parameter; o32 skips the odd argument slot.',
 'double_after_three_ints':'Returns its double argument following three signed32 parameters; o32 aligns the input on stack offset16.',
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


def wrap(obj,attributes=None,modern=True,*,section_attrs=None,elf_type=2,flags=None,compression=False,typed=False):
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
 if typed:
  for name,body in dwarf_sections(obj).items():
   sections.append({'name':name,'type':1,'flags':0,'address':0,'offset':cursor,'data':body,'alignment':1});cursor+=len(body)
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


# These types come from the owned C/assembly sources, never from REA+ output.
# No register, stack, DW_AT_location, frame-base or calling-convention override
# is encoded in the authored DWARF. A consumer must assign storage itself.
SIGNATURES={
 'return42':('int',[]),
 'add3':('int',[('value','int')]),
 'identity_float':('float',[('value','float')]),
 'identity_double':('double',[('value','double')]),
 'choose_float':('float',[('left','float'),('right','float'),('which','int')]),
 'store_float':('float',[('target','float*'),('value','float')]),
 'choose_double':('double',[('left','double'),('right','double'),('which','int')]),
 'store_double':('double',[('target','double*'),('value','double')]),
 'add_u64':('u64',[('left','u64'),('right','u64')]),
 'stack_pair':('int',[(name,'int') for name in 'abcdef']),
 'double_after_one_int':('double',[('tag','int'),('value','double')]),
 'double_after_three_ints':('double',[('a','int'),('b','int'),('c','int'),('value','double')]),
 'call_add3':('int',[('value','int')]),
 'add3_asm':('int',[('value','int')]),
}


def dwarf_sections(obj):
 """Author DWARF4 semantic types only; no relocations or storage expressions."""
 # DW_TAG_compile_unit, base_type, pointer_type, subprogram, formal_parameter.
 # DW_FORM_string/addr/data1/data2/data4/ref4/flag_present are standard forms.
 definitions=[
  (1,0x11,1,[(0x25,8),(0x13,5),(3,8),(0x1b,8),(0x11,1),(0x12,6)]),
  (2,0x24,0,[(3,8),(0x0b,0x0b),(0x3e,0x0b)]),
  (3,0x0f,0,[(0x0b,0x0b),(0x49,0x13)]),
  (4,0x2e,1,[(3,8),(0x49,0x13),(0x11,1),(0x12,6),(0x3f,0x19),(0x27,0x19)]),
  (5,0x05,0,[(3,8),(0x49,0x13)]),
  (6,0x2e,0,[(3,8),(0x49,0x13),(0x11,1),(0x12,6),(0x3f,0x19),(0x27,0x19)]),
 ]
 abbrev=bytearray()
 for code,tag,children,attrs in definitions:
  abbrev+=uleb(code)+uleb(tag)+bytes([children])
  for attr,form in attrs:abbrev+=uleb(attr)+uleb(form)
  abbrev+=b'\0\0'
 abbrev+=b'\0'
 order=obj['order'];word=lambda n:struct.pack(order+'I',n)
 text=lambda s:s.encode('utf8')+b'\0'
 # DWARF references are CU-relative and include the 11-byte v4 header.
 dies=bytearray(uleb(1)+text('REA source-owned authored DWARF4 types; no parameter locations')+struct.pack(order+'H',0x000c)+text('controls.c and caller.S')+text(str(OUT))+word(TEXT_BASE)+word(CALL_BASE+44-TEXT_BASE))
 offsets={}
 for name,size,encoding in [('int',4,5),('float',4,4),('double',8,4),('u64',8,7)]:
  offsets[name]=11+len(dies);dies+=uleb(2)+text(name)+bytes([size,encoding])
 for name,base in [('float*','float'),('double*','double')]:
  offsets[name]=11+len(dies);dies+=uleb(3)+bytes([4])+word(offsets[base])
 functions,_=function_facts(obj)
 for f in functions:
  result,params=SIGNATURES[f['name']]
  dies+=uleb(4 if params else 6)+text(f['name'])+word(offsets[result])+word(f['address'])+word(f['size'])
  for name,typ in params:dies+=uleb(5)+text(name)+word(offsets[typ])
  if params:dies+=b'\0'
 dies+=b'\0'
 body=struct.pack(order+'HI',4,0)+bytes([4])+dies
 return {'.debug_abbrev':bytes(abbrev),'.debug_info':word(len(body))+body}


def patch_abi(obj,data,**changes):
 """Metadata-only authored variant; the section/program aliases share bytes."""
 data=bytearray(data);source=next(s for s in elf_facts(data)['section_headers'] if s['type']==0x7000002a)
 locations={'version':(0,'H'),'isa_level':(2,'B'),'isa_revision':(3,'B'),'gpr_size':(4,'B'),'cpr1_size':(5,'B'),'cpr2_size':(6,'B'),'fp_abi':(7,'B'),'isa_extension':(8,'I'),'ases':(12,'I'),'flags1':(16,'I'),'flags2':(20,'I')}
 for key,value in changes.items():
  offset,form=locations[key];struct.pack_into(obj['order']+form,data,source['offset']+offset,value)
 return bytes(data)


def main():
 ap=argparse.ArgumentParser();ap.add_argument('--keep-binaries',action='store_true');args=ap.parse_args()
 scratch=Path(tempfile.mkdtemp(prefix='rea-mips-soft-float-oracles-'));objects={};producer=[];fixtures=[];debug_probes=[]
 try:
  versions={name:run([LLVM/name,'--version']) for name in ['clang','llvm-readelf','llvm-objdump','llvm-dwarfdump']}
  probes={'llvm_readelf_gnu_dwarf_switch':run([LLVM/'llvm-readelf','--debug-dump=info'],require=False),'llvm_objdump_info_switch':run([LLVM/'llvm-objdump','--dwarf=info'],require=False),'scope':'Unsupported requested switches retained; installed llvm-dwarfdump supplies semantic DWARF validation instead.'}
  for endian in ['little','big']:
   for fp in ['msoft-float','mfp32']:
    obj,record=compile_variant(scratch,endian,'mips32r2',fp);objects[(endian,fp)]=obj;producer.append(record)
    # Original compiler debug output is supplemental only: its address/location
    # relocations cannot become a carrier without a linker. Preserve that limit.
    target='mipsel-linux-gnu' if endian=='little' else 'mips-linux-gnu';path=scratch/(record['id']+'-compiler-debug.o')
    command=run([LLVM/'clang','--target='+target,'-march=mips32r2','-mabi=32','-'+fp,'-mno-abicalls','-fno-pic','-G0','-O1','-g','-gdwarf-4','-fno-ident','-fno-unwind-tables','-fno-asynchronous-unwind-tables','-c',OUT/'controls.c','-o',path])
    data=path.read_bytes();debug_probes.append({'variant':record['id'],'filename':path.name,'bytes':len(data),'sha256':sha(data),'hex':data.hex(),'command':command,'relocations':parse_object(data)['relocations'],'readelf':run([LLVM/'llvm-readelf','-r','-x','.debug_info','-x','.debug_abbrev',path]),'dwarfdump':run([LLVM/'llvm-dwarfdump','--debug-info',path]),'scope':'Supplemental compiler-produced debug object only; not relocated, linked, or imported into provider.'})
  def add(ident,obj,data,expected,note,*,typed=False,recipe=None):
   path=scratch/(ident+'.elf');path.write_bytes(data);facts=elf_facts(data);functions,call=function_facts(obj)
   for f in functions:
    assert data[f['file_offset']:f['file_offset']+f['size']].hex()==f['hex']
    result,params=SIGNATURES[f['name']];f['source_signature']={'return_type':result,'parameters':[{'name':name,'type':typ} for name,typ in params]}
   f={'id':ident,'filename':path.name,'bytes':len(data),'sha256':sha(data),'hex':data.hex(),'expected_provider_admission':expected,'policy_note':note,**facts,'functions':functions,'direct_call':call,'source_variant':next(r['id'] for r in producer if objects[(r['byte_order'],r['fp_option'])] is obj),'authored_attribute_recipe':recipe,'authored_dwarf_types':typed,'parameter_locations_authored':False}
   f['llvm_readelf']=run([LLVM/'llvm-readelf','-h','-S','-s','-r','-A',path],require=False)
   if typed:
    f['llvm_debug_info']=run([LLVM/'llvm-dwarfdump','--debug-info',path])
    f['llvm_debug_verify']=run([LLVM/'llvm-dwarfdump','--verify',path])
   fixtures.append(f)
  for endian in ['little','big']:
   soft=objects[(endian,'msoft-float')];hard=objects[(endian,'mfp32')];order=soft['order']
   for obj,label in [(soft,'soft'),(hard,'hard')]:
    for typed in [False,True]:add(f'mips32r2-{endian}-modern-{label}'+('-typed' if typed else ''),obj,wrap(obj,typed=typed),True,'Independent compiler baseline; explicit source-owned type metadata without locations.' if typed else 'Independent compiler baseline without debug types.',typed=typed)
   add(f'mips32r2-{endian}-modern-soft-noreorder-zero',soft,wrap(soft,flags=soft['flags']&~1),True,'Only authored ELF header NOREORDER declaration differs; all code bytes remain exact.')
   for value in [3,0,1,5]:
    expected=value in (0,3)
    add(f'mips32r2-{endian}-modern-soft-gnu-{value}',soft,wrap(soft,gnu(order,[integer(4,value)])),expected,'Authored GNU FP tag alongside source modern soft-float record; 3 matches, 0 is neutral, incompatible declarations refuse.',recipe=[{'tag':4,'value':value}])
   add(f'mips32r2-{endian}-recordless-gnu-soft',soft,wrap(soft,gnu(order,[integer(4,3)]),modern=False),False,'Recordless GNU soft declaration remains outside the initial modern-record lane.',recipe=[{'tag':4,'value':3}])
  soft=objects[('little','msoft-float')];order=soft['order'];base=wrap(soft)
  mutations=[('version',1),('isa_revision',1),('gpr_size',2),('cpr1_size',1),('cpr2_size',1),('fp_abi',1),('fp_abi',5),('isa_extension',1),('ases',1),('flags1',2),('flags2',1)]
  for key,value in mutations:add(f'mips32r2-little-soft-abi-{key}-{value}',soft,patch_abi(soft,base,**{key:value}),False,'Authored modern ABI metadata refusal; code and original source records remain separately authenticated.')
  add('mips32r2-little-soft-abi-flags1-zero',soft,patch_abi(soft,base,flags1=0),True,'Allowed omission of ODDSPREG declaration in the authored metadata.')
  for name,extra in [('unknown-low-bit',0x80),('pic',2),('fp64-header',0x200)]:add('mips32r2-little-soft-'+name,soft,wrap(soft,flags=soft['flags']|extra),False,'Unqualified additional ELF header flag; complete source identity is unchanged.')
  add('mips32r2-little-soft-no-abi-record',soft,wrap(soft,modern=False),False,'No modern record or GNU ABI declaration.')
  attrs=[integer(4,3),integer(66,7)]
  add('mips32r2-little-soft-gnu-unknown',soft,wrap(soft,gnu(order,attrs)),False,'Unknown GNU ABI content remains outside the qualified lane.',recipe=[{'tag':4,'value':3},{'tag':66,'value':7}])
  facts=elf_facts(base);cut=facts['tables'][0]['offset']+3*40+17
  add('mips32r2-little-soft-partial-section-table',soft,base[:cut],False,'Complete program ABI record does not establish full soft-lane header coverage when the section table is partial.')
  data=bytearray(base);struct.pack_into(order+'I',data,28,len(data)-49);struct.pack_into(order+'H',data,44,2)
  add('mips32r2-little-soft-partial-program-table',soft,bytes(data),False,'Complete section ABI record does not establish full soft-lane header coverage when the program table is partial.')
  data=bytearray(base);abi=next(s for s in facts['section_headers'] if s['type']==0x7000002a);struct.pack_into(order+'I',data,abi['header_offset']+8,abi['flags']|0x800)
  add('mips32r2-little-soft-compressed-abi-alias',soft,bytes(data),False,'ABI section is marked compressed although raw metadata resembles an ordinary record; program alias cannot conceal that declaration.')
  # A second physical modern source deliberately conflicts with the section
  # source; appended metadata does not change any original source or code byte.
  data=bytearray(base);extra=patch_abi(soft,base,fp_abi=1,cpr1_size=1);record=extra[abi['offset']:abi['offset']+24];offset=len(data);data+=record
  ph=next(p for p in facts['program_headers'] if p['type']==0x70000003);struct.pack_into(order+'I',data,ph['header_offset']+4,offset)
  add('mips32r2-little-soft-conflicting-modern-sources',soft,bytes(data),False,'Section modern soft source and separate program modern hard source conflict; both original records remain in file.')
  sources=[OUT/name for name in ['controls.c','caller.S','build_fixtures.py','verify_producer.py','freeze_oracles.py']]
  receipt={'version':1,'status':'draft-awaiting-root-review','scope':'Independent inert MIPS compiler/carrier/GNU/DWARF source facts; provider/REA behavior is separately qualified.','target_executed':False,'provider_invoked':False,'source_linked_executables':False,'code_bytes_patched':False,'gnu_attributes_compiler_emitted':False,'dwarf_metadata_origin':'Explicitly authored source-owned DWARF4 function/parameter types; not original recovered source. No parameter locations, frame base, or calling-convention override.','binary_directory':str(scratch),'tool_availability':{'clang':str(LLVM/'clang'),'readelf':str(LLVM/'llvm-readelf'),'objdump':str(LLVM/'llvm-objdump'),'dwarfdump':str(LLVM/'llvm-dwarfdump'),'ld_lld_present':(LLVM/'ld.lld').exists(),'lld_present':(LLVM/'lld').exists(),'tools_installed_or_downloaded':False},'tool_probes':probes,'sources':[{'path':p.name,'bytes':len(p.read_bytes()),'sha256':sha(p.read_bytes()),'utf8':p.read_text()} for p in sources],'tool_versions':versions,'producer_variants':producer,'supplemental_compiler_debug_objects':debug_probes,'fixtures':fixtures,'claim_limits':['No target execution, runtime arithmetic, device behavior or application recovery is established.','Untyped inferred float/double signatures or a void return cannot establish the source ABI.','Authored type-only DWARF controls exercise consumer default storage assignment; supplemental original compiler debug objects are not provider inputs.','No relocation or instruction is patched; carriers are explicitly authored ELF containers, not source-linked executables.']}
  (OUT/'fixture-oracles-draft.json').write_text(json.dumps(receipt,indent=2)+'\n')
  print(json.dumps({'binary_directory':str(scratch),'fixtures':len(fixtures),'bytes':sum(f['bytes'] for f in fixtures),'provisional_positive':sum(f['expected_provider_admission'] is True for f in fixtures),'provisional_refused':sum(f['expected_provider_admission'] is False for f in fixtures),'typed_controls':sum(f['authored_dwarf_types'] for f in fixtures)}))
 finally:
  if not args.keep_binaries:shutil.rmtree(scratch)


if __name__=='__main__':main()

