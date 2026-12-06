"""Independent inert recordless legacy MIPS producer; no REA+ imports or target runs.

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
 'stack_pair':'Returns the fifth and sixth signed32 arguments added; source o32 input slots follow the four register argument slots.',
 'call_add3':'Allocates24-byte source o32 frame, saves ra, executes PC-relative BGEZAL/BAL to authored add3_asm with delay-slot NOP, restores ra and returns; frame restore is return delay slot.',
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
 return {'elf_class':32,'byte_order':'little' if order=='<' else 'big','elf_type':etype,'machine':machine,'identification':{'osAbi':data[7],'abiVersion':data[8]},'e_flags':flags,'entry_point':entry,'program_headers':programs,'section_headers':sections,'tables':[{'kind':'section','offset':shoff,'entry_bytes':shsize,'declared_entries':shnum,'available_complete_entries':available,'coverage':'complete' if available==shnum else 'partial'},{'kind':'program','offset':phoff,'entry_bytes':phsize,'declared_entries':phnum,'available_complete_entries':phavailable,'coverage':'complete' if phavailable==phnum else 'partial'}],'sources':sources,'abi_sources':abis}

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
 assert caller['size']==32 and raw[20:24]==bytes(4)
 return result,{'encoding':'BGEZAL zero / BAL','source_address':caller['address']+8,'return_address':caller['address']+16,'target_address':target,'delay_slot_address':caller['address']+12,'delay_slot_hex':raw[12:16].hex(),'instruction_hex':raw[8:12].hex(),'instruction_word':hex(word),'signed_word_displacement':immediate,'return_address_load_address':caller['address']+16,'load_delay_address':caller['address']+20,'load_delay_hex':raw[20:24].hex()}


def main():
 ap=argparse.ArgumentParser();ap.add_argument('--keep-binaries',action='store_true');args=ap.parse_args()
 scratch=Path(tempfile.mkdtemp(prefix='rea-mips-recordless-oracles-'));objects={};producer=[];fixtures=[]
 try:
  versions={name:run([LLVM/name,'--version']) for name in ['clang','llvm-readelf','llvm-objdump']}
  for endian in ['little','big']:
   for march in ['mips1','mips32','mips32r2']:
    obj,record=compile_variant(scratch,endian,march,'mfp32');objects[(endian,march)]=obj
    assert obj['flags']&0xf000==0x1000
    record['compiler_declared_abi']='o32 (explicit -mabi=32 and original ELF ABI field0x1000)'
    producer.append(record)
  def inferred_flags(obj):return obj['flags']&~0xf000
  def carrier(obj,attributes=None,*,modern=False,flags=None,elf_type=2):
   return wrap(obj,attributes,modern=modern,flags=inferred_flags(obj) if flags is None else flags,elf_type=elf_type)
  def add(ident,obj,data,expected,note,recipe=None):
   path=scratch/(ident+'.elf');path.write_bytes(data);facts=elf_facts(data);functions,call=function_facts(obj)
   for f in functions:assert data[f['file_offset']:f['file_offset']+f['size']].hex()==f['hex']
   row={'id':ident,'filename':path.name,'bytes':len(data),'sha256':sha(data),'hex':data.hex(),'expected_provider_admission':expected,'policy_note':note,**facts,'functions':functions,'direct_call':call,'source_variant':next(r['id'] for r in producer if objects[(r['byte_order'],r['march'])] is obj),'authored_attribute_recipe':recipe,'carrier_abi_field':facts['e_flags']&0xf000,'source_compiler_abi_is_not_carrier_declaration':True}
   row['llvm_readelf']=run([LLVM/'llvm-readelf','-h','-S','-s','-r','-A',path],require=False)
   row['llvm_objdump']=run([LLVM/'llvm-objdump','-d','--no-show-raw-insn',path],require=False)
   fixtures.append(row)
  for endian in ['little','big']:
   for march in ['mips1','mips32','mips32r2']:
    obj=objects[(endian,march)]
    add(f'{march}-{endian}-recordless',obj,carrier(obj),True,'Recordless carrier ABI field0 is unspecified; original compiler o32 provenance is separate. Provisional upstream inferred-o32 interpretation, not an explicit source declaration.')
  obj=objects[('little','mips32r2')];order=obj['order'];flags=inferred_flags(obj);base=carrier(obj)
  for value in [0,1,5,3,2,6]:
   add(f'mips32r2-little-recordless-gnu-{value}',obj,carrier(obj,gnu(order,[integer(4,value)])),value in (0,1,5),'Authored GNU FP declaration with ABI header0 and no modern record; FP0/1/5 provisionally compatible, soft/single/FP64 require separate qualification.',[{'tag':4,'value':value}])
  for march,expected in [('mips1',False),('mips32',True)]:
   source=objects[('little',march)]
   add(f'{march}-little-recordless-gnu-5',source,carrier(source,gnu(source['order'],[integer(4,5)])),expected,'GNU FPXX requires at least MIPS II. MIPS-I plus FP5 is incompatible; MIPS32r1/r2 controls are provisionally compatible.',[{'tag':4,'value':5}])
  add('mips32r2-little-recordless-gnu-unknown',obj,carrier(obj,gnu(order,[integer(4,1),integer(66,7)])),False,'Unknown GNU content remains explicit and unqualified.',[{'tag':4,'value':1},{'tag':66,'value':7}])
  for march in ['mips1','mips32r2']:
   source=objects[('little',march)]
   add(f'{march}-little-recordless-noreorder-zero',source,carrier(source,flags=inferred_flags(source)&~1),True,'Authored omission of NOREORDER declaration only; every instruction byte remains identical.')
  for name,extra in [('abi-on32',0x40),('32bitmode',0x100),('pic',2),('cpic',4),('eabi32',0x3000),('eabi64',0x4000),('fp64',0x200),('nan2008',0x400),('mips16',0x04000000),('micromips',0x02000000),('mdmx',0x08000000),('machine-4010',0x00820000),('unknown-low-bit',0x80)]:
   add('mips32r2-little-recordless-'+name,obj,carrier(obj,flags=flags|extra),False,'Authored incompatible or unqualified ELF flag; original compiler provenance and all code remain separately authenticated.')
  for name,arch in [('mips2',0x10000000),('mips64',0x60000000)]:
   add('mips32r2-little-recordless-other-isa-'+name,obj,carrier(obj,flags=(flags&0x0fffffff)|arch),False,'Header ISA is outside this inferred legacy lane. Code is unchanged; this is a metadata refusal, not an independently compiled ISA sample.')
  for name,kind in [('rel',1),('dyn',3)]:
   add('mips32r2-little-recordless-et-'+name,obj,carrier(obj,elf_type=kind),False,'Authored ELF type outside the ET_EXEC lane; carrier code remains unchanged.')
  for name,offset,value in [('osabi-3',7,3),('abi-version-1',8,1),('abi-version-3',8,3)]:
   data=bytearray(base);data[offset]=value
   add('mips32r2-little-recordless-'+name,obj,bytes(data),False,'Authored ELF identification declaration outside explicitly captured System V OSABI0/ABIVERSION0; code is unchanged.')
  facts=elf_facts(base);cut=facts['tables'][0]['offset']+2*40+17
  add('mips32r2-little-recordless-partial-section-table',obj,base[:cut],False,'Partial section table cannot establish absent modern/GNU declarations despite complete program headers.')
  data=bytearray(base);struct.pack_into(order+'I',data,28,len(data)-49);struct.pack_into(order+'H',data,44,2)
  add('mips32r2-little-recordless-partial-program-table',obj,bytes(data),False,'Partial program table cannot establish absent modern declarations despite complete section headers.')
  add('mips32r2-little-header-zero-modern-record',obj,carrier(obj,modern=True),False,'Original modern ABI record is present but carrier header ABI field remains0; this is not the recordless lane and must not trigger an inferred-o32 fallback.')
  source_paths=[OUT/name for name in ['controls.c','caller.S','build_fixtures.py','verify_producer.py','freeze_oracles.py']]
  receipt={'version':1,'status':'draft-awaiting-root-review','scope':'Independent inert legacy MIPS compiler/carrier/GNU byte facts; provisional upstream policy expectations are distinct from source facts.','target_executed':False,'provider_invoked':False,'source_linked_executables':False,'code_bytes_patched':False,'gnu_attributes_compiler_emitted':False,'binary_directory':str(scratch),'sources':[{'path':p.name,'bytes':len(p.read_bytes()),'sha256':sha(p.read_bytes()),'utf8':p.read_text()} for p in source_paths],'tool_versions':versions,'tool_availability':{'clang':str(LLVM/'clang'),'readelf':str(LLVM/'llvm-readelf'),'objdump':str(LLVM/'llvm-objdump'),'ld_lld_present':(LLVM/'ld.lld').exists(),'lld_present':(LLVM/'lld').exists(),'tools_installed_or_downloaded':False},'producer_variants':producer,'fixtures':fixtures,'claim_limits':['Original compiler objects explicitly declare o32; recordless carriers deliberately remove that header declaration and modern ABI records.','Carrier ABI field0 means unspecified, not an explicit original-source ABI; source compiler provenance does not prove upstream provider interpretation.','This corpus is integer-only; hard-float GNU declarations do not establish floating-point behavior.','No linking, relocation application, instruction patch, target execution, JVM, provider or original application recovery is performed.']}
  (OUT/'fixture-oracles-draft.json').write_text(json.dumps(receipt,indent=2)+'\n')
  print(json.dumps({'binary_directory':str(scratch),'fixtures':len(fixtures),'bytes':sum(f['bytes'] for f in fixtures),'provisional_positive':sum(f['expected_provider_admission'] is True for f in fixtures),'provisional_refused':sum(f['expected_provider_admission'] is False for f in fixtures)}))
 except Exception as error:
  failure={'status':'failed','binary_directory':str(scratch),'error':str(error),'completed_variants':[r['id'] for r in producer],'target_executed':False,'provider_invoked':False}
  index=1
  while (OUT/f'producer-attempt{index:02}.json').exists():index+=1
  (OUT/f'producer-attempt{index:02}.json').write_text(json.dumps(failure,indent=2)+'\n')
  raise
 finally:
  if not args.keep_binaries:shutil.rmtree(scratch)


if __name__=='__main__':main()

