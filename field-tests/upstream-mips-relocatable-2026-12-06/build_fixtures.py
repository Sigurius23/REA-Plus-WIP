"""Independent actual MIPS ET_REL producer; no REA+ imports or target runs.

Baseline objects are direct Clang -c outputs, with no linking or reassembly.
Negative metadata variants keep every original allocated section byte unchanged.
GNU attribute bytes in metadata variants are explicitly authored, not compiler
emitted. No relocation is applied by this producer.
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


RELOCATIONS={2:'R_MIPS_32',4:'R_MIPS_26',5:'R_MIPS_HI16',6:'R_MIPS_LO16'}
FUNCTIONS={
 'rel_leaf':'Multiplies signed input by5 and adds the two source global words; signed-overflow limits apply.',
 'rel_far':'Adds input, a global carry control, a local volatile word and an indexed local string byte.',
 'rel_pow_bits':'Calls undefined powf(1.5f,2.5f), legally copies float representation to unsigned32, and XORs input bits. No runtime result is claimed.',
 'rel_entry':'Writes indexed BSS and combines direct local/external calls, external data, indirect callback, float bitcast and shared-low control.',
 'rel_multi_hi':'Assembly returns a target address using two HI16 relocations followed by one LO16 for the same symbol.',
 'rel_shared_lo':'Assembly sums two words using a shared HI16 and two LO16 address references.',
 'rel_carry_probe':'Assembly forms rel_carry_padding+0x8000, guaranteeing a signed in-place low-half addend; final loaded carry depends on observed symbol placement.',
}


def source_facts(data):
 obj=parse_object(data);sections=[]
 for s in obj['sections']:
  sections.append({key:value for key,value in s.items() if key!='data'}|{'payload_hex':s['data'].hex(),'payload_sha256':sha(s['data']),'file_backed':s['type']!=8,'allocated':bool(s['flags']&2)})
 symbols=[{'index':index,**symbol} for index,symbol in enumerate(obj['symbols'])]
 relocations=[]
 for table in obj['sections']:
  if table['type']!=9:continue
  assert table['entsize']==8 and table['size']%8==0
  target=obj['sections'][table['info']]
  for index,offset in enumerate(range(table['offset'],table['offset']+table['size'],8)):
   site,info=struct.unpack_from(obj['order']+'II',data,offset);typ=info&255;symbol=symbols[info>>8]
   assert site+4<=target['size'] and target['type']!=8
   file_offset=target['offset']+site;raw=data[file_offset:file_offset+4];word=int.from_bytes(raw,'little' if obj['order']=='<' else 'big');low=word&65535;signed=low-65536 if low&32768 else low
   parts={'word_unsigned':word}
   if typ==2:parts['addend_unsigned32']=word
   elif typ==4:parts['jump_field_shifted']=((word&0x3ffffff)<<2)
   elif typ==5:parts['high_immediate']=low
   elif typ==6:parts.update({'low_immediate':low,'signed_low_immediate':signed})
   relocations.append({'id':len(relocations),'relocation_section':table['name'],'relocation_section_index':table['index'],'entry_index':index,'entry_file_offset':offset,'target_section':target['name'],'target_section_index':target['index'],'target_allocated':bool(target['flags']&2),'offset':site,'type':typ,'type_name':RELOCATIONS.get(typ,'UNQUALIFIED_'+str(typ)),'symbol_index':symbol['index'],'symbol_name':symbol['name'],'symbol_value':symbol['value'],'symbol_section_index':symbol['section_index'],'site_file_offset':file_offset,'site_word':word,'site_hex':raw.hex(),'in_place_addend_parts':parts})
 pending={};resolved={};pairs=[];use_counts={}
 for r in relocations:
  key=(r['relocation_section_index'],r['symbol_index'])
  if r['type']==5:pending.setdefault(key,[]).append(r)
  if r['type']!=6:continue
  highs=pending.pop(key,None)
  if highs:resolved[key]=highs
  else:highs=resolved.get(key,[])
  for high in highs:
   combined=((high['site_word']&65535)<<16)+r['in_place_addend_parts']['signed_low_immediate']
   combined=(combined+0x80000000)%0x100000000-0x80000000
   pairs.append({'high_relocation_id':high['id'],'low_relocation_id':r['id'],'symbol_index':r['symbol_index'],'combined_in_place_addend_signed32':combined})
   use_counts[high['id']]=use_counts.get(high['id'],0)+1
 assert not pending,[(key,[r['id'] for r in rows]) for key,rows in pending.items()]
 functions=[]
 for symbol in symbols:
  if symbol['name'] not in FUNCTIONS:continue
  section=obj['sections'][symbol['section_index']];raw=section['data'][symbol['value']:symbol['value']+symbol['size']]
  assert symbol['info']&15==2 and len(raw)==symbol['size']>0 and len(raw)%4==0
  functions.append({'name':symbol['name'],'symbol_index':symbol['index'],'section_index':section['index'],'section_name':section['name'],'section_offset':symbol['value'],'file_offset':section['offset']+symbol['value'],'size':symbol['size'],'hex':raw.hex(),'instruction_sizes':[4]*(len(raw)//4),'instruction_count':len(raw)//4,'semantics':FUNCTIONS[symbol['name']]})
 assert len(functions)==len(FUNCTIONS)
 lows={}
 for p in pairs:lows[p['low_relocation_id']]=lows.get(p['low_relocation_id'],0)+1
 allocated=[r for r in relocations if r['target_allocated']]
 coverage={'types':sorted(set(r['type'] for r in allocated)),'multiple_hi16_one_lo':any(n>1 for n in lows.values()),'shared_hi16_multiple_lo':any(n>1 for n in use_counts.values()),'signed_in_place_low_half':any(r['type']==6 and r['site_word']&32768 for r in allocated),'allocated_relocations':len(allocated),'nonallocated_relocations':len(relocations)-len(allocated),'undefined_symbols':[s['name'] for s in symbols if s['name'] and s['section_index']==0],'bss_bytes':sum(s['size'] for s in sections if s['type']==8),'pending_hi16':0}
 assert set(coverage['types'])=={2,4,5,6} or set(coverage['types'])=={2,5,6}
 assert all(coverage[key] for key in ['multiple_hi16_one_lo','shared_hi16_multiple_lo','signed_in_place_low_half'])
 assert {'external_step','external_input','powf'}<=set(coverage['undefined_symbols']) and coverage['bss_bytes']>=16
 return {'object_sections':sections,'symbols':symbols,'relocations':relocations,'hi_lo_pairs':pairs,'functions':functions,'source_coverage':coverage}


def compile_variant(scratch,endian,fp,longcalls=False):
 label={'mfp32':'hard','mfpxx':'fpxx','msoft-float':'soft'}[fp]
 ident=f'mips32r2-{endian}-{label}'+('-longcalls' if longcalls else '')+'-rel'
 path=scratch/(ident+'.o');assembly=scratch/(ident+'.s');target='mipsel-linux-gnu' if endian=='little' else 'mips-linux-gnu'
 common=[LLVM/'clang','--target='+target,'-march=mips32r2','-mabi=32','-'+fp,'-mno-abicalls','-fno-pic','-G0','-O1','-fno-builtin','-fno-ident','-fno-unwind-tables','-fno-asynchronous-unwind-tables']+(['-mlong-calls'] if longcalls else [])
 commands=[run(common+['-c',OUT/'controls.c','-o',path]),run(common+['-S',OUT/'controls.c','-o',assembly])]
 data=path.read_bytes();facts=source_facts(data)
 record={'id':ident,'filename':path.name,'byte_order':endian,'march':'mips32r2','fp_option':fp,'long_calls':longcalls,'commands':commands,'compiler_assembly':assembly.read_text(),'original_object':{'bytes':len(data),'sha256':sha(data),'hex':data.hex()},'readelf':run([LLVM/'llvm-readelf','-h','-S','-s','-r','-A',path]),'objdump':run([LLVM/'llvm-objdump','-dr',path]),**facts}
 return data,record


def patch_abi(data,**changes):
 order='<' if data[5]==1 else '>';facts=elf_facts(data);section=next(s for s in facts['section_headers'] if s['type']==0x7000002a);data=bytearray(data)
 positions={'version':(0,'H'),'isa_revision':(3,'B'),'gpr_size':(4,'B'),'cpr1_size':(5,'B'),'cpr2_size':(6,'B'),'fp_abi':(7,'B'),'flags1':(16,'I'),'flags2':(20,'I')}
 for key,value in changes.items():
  offset,form=positions[key];struct.pack_into(order+form,data,section['offset']+offset,value)
 return bytes(data)


def append_gnu(data,payload):
 """Append authored metadata/new declaration table; original code stays in place."""
 facts=elf_facts(data);order='<' if data[5]==1 else '>';table=facts['tables'][0];sections=facts['section_headers'];names_index=int.from_bytes(data[50:52],'little' if order=='<' else 'big');names=sections[names_index]
 strings=data[names['offset']:names['offset']+names['size']];name_offset=len(strings);strings+=b'.gnu.attributes\0'
 result=bytearray(data);gnu_offset=align(len(result),4);result+=bytes(gnu_offset-len(result))+payload;strings_offset=len(result);result+=strings;shoff=align(len(result),4);result+=bytes(shoff-len(result))
 headers=bytearray(data[table['offset']:table['offset']+len(sections)*40]);struct.pack_into(order+'II',headers,names_index*40+16,strings_offset,len(strings))
 result+=headers+struct.pack(order+'IIIIIIIIII',name_offset,0x6ffffff5,0,0,gnu_offset,len(payload),0,0,1,0)
 struct.pack_into(order+'I',result,32,shoff);struct.pack_into(order+'H',result,48,len(sections)+1)
 return bytes(result)


def main():
 ap=argparse.ArgumentParser();ap.add_argument('--keep-binaries',action='store_true');args=ap.parse_args();scratch=Path(tempfile.mkdtemp(prefix='rea-mips-relocatable-oracles-'));variants=[];originals={};fixtures=[]
 try:
  versions={name:run([LLVM/name,'--version']) for name in ['clang','llvm-readelf','llvm-objdump']}
  for endian in ['little','big']:
   for fp in ['mfp32','msoft-float','mfpxx']:
    data,row=compile_variant(scratch,endian,fp);variants.append(row);originals[row['id']]=data
  data,row=compile_variant(scratch,'little','msoft-float',True);variants.append(row);originals[row['id']]=data
  def add(ident,variant,data,expected,note,recipe=None):
   assert not any(f['id']==ident for f in fixtures),ident
   path=scratch/(ident+'.o');path.write_bytes(data);base=originals[variant['id']]
   for s in variant['object_sections']:
    if s['allocated'] and s['file_backed']:assert data[s['offset']:s['offset']+s['size']]==base[s['offset']:s['offset']+s['size']]
   facts=elf_facts(data)
   fixtures.append({'id':ident,'filename':path.name,'bytes':len(data),'sha256':sha(data),'hex':data.hex(),'expected_provider_admission':expected,'policy_note':note,**facts,'source_variant':variant['id'],'baseline_is_direct_compiler_object':data==base,'all_original_allocated_bytes_unchanged':True,'authored_attribute_recipe':recipe,'functions':variant['functions'],'llvm_readelf':run([LLVM/'llvm-readelf','-h','-S','-s','-r','-A',path],require=False),'llvm_objdump':run([LLVM/'llvm-objdump','-dr',path],require=False)})
  for variant in variants:add(variant['id'],variant,originals[variant['id']],True,'Actual direct Clang ELF32 ET_REL output; no linker, reassembly, wrapper, or patch.')
  hard=variants[0];soft=variants[1];hard_data=originals[hard['id']];soft_data=originals[soft['id']];order='<'
  data=bytearray(hard_data);flags=int.from_bytes(data[36:40],'little');struct.pack_into('<I',data,36,flags&~1)
  add('mips32r2-little-hard-rel-noreorder-zero',hard,bytes(data),True,'Only authored ELF NOREORDER declaration differs; source code remains exact.')
  for variant,value,label in [(hard,1,'hard-matching'),(soft,3,'soft-matching'),(soft,0,'soft-neutral')]:
   add('mips32r2-little-rel-gnu-'+label,variant,append_gnu(originals[variant['id']],gnu(order,[integer(4,value)])),True,'Authored GNU FP declaration agrees with modern record, or FP0 declares no floating-point use and is neutral; no ABI is inferred from FP0.',[{'tag':4,'value':value}])
  for name,extra in [('unknown-low-bit',0x80),('pic',2),('fp64-header',0x200),('nan2008',0x400)]:
   data=bytearray(hard_data);struct.pack_into('<I',data,36,flags|extra);add('mips32r2-little-rel-'+name,hard,bytes(data),False,'Authored unqualified ELF flag with exact original allocated bytes.')
  for name,value in [('abi-zero',flags&~0xf000),('other-isa',(flags&0x0fffffff)|0x50000000)]:
   data=bytearray(hard_data);struct.pack_into('<I',data,36,value);add('mips32r2-little-rel-'+name,hard,bytes(data),False,'Authored missing explicit o32 or mismatched ISA declaration; not an original compiler ABI/ISA sample.')
  for key,value in [('version',1),('gpr_size',2),('cpr1_size',1),('cpr2_size',1),('fp_abi',6),('flags1',2),('flags2',1),('isa_revision',1)]:
   # ABI metadata is deliberately mutated, so exact preservation applies to
   # allocated CODE/DATA and all other sections, not this authored record.
   data=patch_abi(soft_data,**{key:value});ident=f'mips32r2-little-rel-abi-record-{key}-{value}'
   path=scratch/(ident+'.o');path.write_bytes(data);facts=elf_facts(data)
   fixtures.append({'id':ident,'filename':path.name,'bytes':len(data),'sha256':sha(data),'hex':data.hex(),'expected_provider_admission':False,'policy_note':'Authored incompatible modern ABI metadata; original compiler object is separately retained, and every original code/data byte remains exact.',**facts,'source_variant':soft['id'],'baseline_is_direct_compiler_object':False,'all_original_allocated_bytes_unchanged':False,'authored_abi_changes':{key:value},'authored_attribute_recipe':None,'functions':soft['functions'],'llvm_readelf':run([LLVM/'llvm-readelf','-h','-S','-s','-r','-A',path],require=False),'llvm_objdump':run([LLVM/'llvm-objdump','-dr',path],require=False)})
  data=bytearray(hard_data);struct.pack_into('<H',data,16,3);add('mips32r2-little-rel-et-dyn',hard,bytes(data),False,'Authored ET_DYN declaration outside relocatable/static-import lane.')
  for name,offset,value in [('osabi-3',7,3),('abi-version-1',8,1),('abi-version-3',8,3)]:
   data=bytearray(hard_data);data[offset]=value;add('mips32r2-little-rel-'+name,hard,bytes(data),False,'Authored ELF identification declaration outside captured OSABI0/ABIVERSION0.')
  facts=elf_facts(hard_data);cut=facts['tables'][0]['offset']+2*40+17
  add('mips32r2-little-rel-partial-section-table',hard,hard_data[:cut],False,'Partial section table cannot establish complete modern/GNU declaration coverage.')
  abi=next(s for s in facts['section_headers'] if s['type']==0x7000002a)
  data=bytearray(hard_data);struct.pack_into('<I',data,abi['header_offset']+4,1)
  add('mips32r2-little-rel-no-modern-record-type',hard,bytes(data),False,'Modern metadata bytes remain physically present but their section is authored PROGBITS, not a declared ABI record; ET_REL cannot use a recordless fallback.')
  data=bytearray(hard_data);struct.pack_into('<I',data,abi['header_offset']+8,abi['flags']|0x800)
  add('mips32r2-little-rel-compressed-abi',hard,bytes(data),False,'Authored compressed section declaration cannot be reinterpreted as ordinary ABI bytes.')
  for variant,value,label in [(hard,3,'hard-soft'),(soft,1,'soft-hard')]:
   add('mips32r2-little-rel-gnu-conflict-'+label,variant,append_gnu(originals[variant['id']],gnu(order,[integer(4,value)])),False,'Authored GNU FP declaration conflicts with modern compiler ABI record.',[{'tag':4,'value':value}])
  add('mips32r2-little-rel-gnu-unknown',hard,append_gnu(hard_data,gnu(order,[integer(4,1),integer(66,7)])),False,'Unknown GNU content remains opaque and unqualified.',[{'tag':4,'value':1},{'tag':66,'value':7}])
  data=bytearray(append_gnu(hard_data,gnu(order,[integer(4,1)])));s=next(s for s in elf_facts(data)['section_headers'] if s['type']==0x6ffffff5);struct.pack_into('<II',data,s['header_offset']+16,len(data)-2,16)
  add('mips32r2-little-rel-partial-gnu-source',hard,bytes(data),False,'Declared GNU source extends beyond file; available bytes cannot establish compatibility.')
  # Supplemental metadata-only defects: observe incomplete provider relocation
  # outcomes without changing any allocated source code/data bytes.
  for kind in ['deferred','unsupported']:
   data=bytearray(hard_data)
   relocation=next(r for r in hard['relocations'] if r['type']==6 and r['symbol_name']=='rel_multi_hi_value') if kind=='deferred' else next(r for r in hard['relocations'] if r['type']==2 and r['target_allocated'])
   replacement=0 if kind=='deferred' else 255
   struct.pack_into('<I',data,relocation['entry_file_offset']+4,(relocation['symbol_index']<<8)|replacement)
   add('mips32r2-little-rel-'+kind+'-relocation',hard,bytes(data),True,'Authored relocation metadata defect; admitted for incomplete observations, not qualified successful linking.')
   fixtures[-1].update({'expected_incomplete_relocations':True,'expected_kind':kind,'relocation_mutation':{'entry_file_offset':relocation['entry_file_offset'],'original_type':relocation['type'],'replacement_type':replacement,'symbol_index':relocation['symbol_index'],'symbol_name':relocation['symbol_name'],'target_section_index':relocation['target_section_index'],'offset':relocation['offset']}})
  assert len({f['id'] for f in fixtures})==len(fixtures)==len({f['filename'] for f in fixtures})
  sources=[OUT/name for name in ['controls.c','build_fixtures.py','verify_producer.py','freeze_oracles.py']]
  receipt={'version':1,'status':'draft-awaiting-root-review','scope':'Independent actual Clang MIPS ELF32 ET_REL file/symbol/REL-addend facts; provider placements and relocated memory are explicitly absent.','target_executed':False,'provider_invoked':False,'source_linked_executables':False,'baselines_are_direct_compiler_outputs':True,'relocations_applied':False,'code_bytes_patched':False,'gnu_attributes_compiler_emitted':False,'binary_directory':str(scratch),'sources':[{'path':p.name,'bytes':len(p.read_bytes()),'sha256':sha(p.read_bytes()),'utf8':p.read_text()} for p in sources],'tool_versions':versions,'producer_variants':variants,'fixtures':fixtures,'undefined_symbol_source_roles':{'external_step':'code: int(int)','external_input':'data: int','powf':'code: float(float,float)'},'relocation_formulas_for_later_observed_placement':{'R_MIPS_32':'loaded_word = (S + unsigned_in_place_word) mod2^32','R_MIPS_26':'loaded_jump_field = ((S + (original_field <<2)) >>2) &0x03ffffff; opcode retained; region validity uses actual P','R_MIPS_HI16_LO16':'A = sign32((original_hi_imm <<16) + sign16(original_lo_imm)); V=(S+A) mod2^32; loaded_hi=((V+0x8000)>>16)&0xffff; loaded_lo=V&0xffff. LO resolves outstanding same-symbol HI sites; later LO may reuse resolved HI.'},'claim_limits':['Original object bytes and SHA are file evidence; future loader-relocated memory and modified-file digest must be reported separately.','No engine section placements, EXTERNAL locations, applied-relocation statuses, imported prototypes, loaded bytes or runtime powf result are asserted by this oracle.','powf source signature and legal bitcast are author facts; external prototype/storage import must be checked through the real provider later.','Allocated relocation coverage is distinct from nonallocated .pdr/debug metadata. Baselines are entirely unmodified; negative authored ABI mutations preserve every original code/data byte.']}
  (OUT/'fixture-oracles-draft.json').write_text(json.dumps(receipt,indent=2)+'\n')
  print(json.dumps({'binary_directory':str(scratch),'fixtures':len(fixtures),'provisional_positive':sum(f['expected_provider_admission'] is True for f in fixtures),'provisional_refused':sum(f['expected_provider_admission'] is False for f in fixtures),'variants':len(variants)}))
 except Exception as error:
  index=1
  while (OUT/f'producer-attempt{index:02}.json').exists():index+=1
  (OUT/f'producer-attempt{index:02}.json').write_text(json.dumps({'status':'failed','binary_directory':str(scratch),'error':str(error),'completed_variants':[v['id'] for v in variants],'target_executed':False,'provider_invoked':False},indent=2)+'\n')
  raise
 finally:
  if not args.keep_binaries:shutil.rmtree(scratch)


if __name__=='__main__':main()
