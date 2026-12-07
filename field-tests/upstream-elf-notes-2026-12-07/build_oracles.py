"""Independent inert ELF-note producer, source facts and authored policy controls.

No product or upstream imports. Authored carriers are byte-format controls, not
linked programs. Four original Clang objects provide a separate real producer.
Only source/hex/receipts are kept in the repository; binaries stay in owned temp.
"""
from __future__ import annotations
import hashlib,json,struct,subprocess,tempfile,zlib
from pathlib import Path
OUT=Path(__file__).resolve().parent
LLVM=Path('/opt/homebrew/opt/llvm/bin')
SHA=lambda b:hashlib.sha256(b).hexdigest()
align=lambda n,a:(n+a-1)//a*a

def command(args,required=True):
 p=subprocess.run([str(x) for x in args],capture_output=True,timeout=40)
 row={'argv':[str(x) for x in args],'exit_code':p.returncode,'stdout':p.stdout.decode('utf8','backslashreplace'),'stderr':p.stderr.decode('utf8','backslashreplace')}
 if required and p.returncode:raise RuntimeError(json.dumps(row))
 return row

def note(owner,kind,desc,endian='little',alignment=4):
 order='<' if endian=='little' else '>';pad=8 if alignment==8 else 4
 start=align(12+len(owner),pad);end=align(start+len(desc),pad)
 raw=bytearray(end);struct.pack_into(order+'III',raw,0,len(owner),len(desc),kind)
 raw[12:12+len(owner)]=owner;raw[start:start+len(desc)]=desc
 return bytes(raw)

def common_notes(endian,alignment=4):
 order='<' if endian=='little' else '>';pack=lambda *x:struct.pack(order+'I'*len(x),*x)
 slots=lambda value:value+b'\0'*(64-len(value))
 descriptions=[
  (b'GNU\0',3,bytes.fromhex('0123456789abcdef1032547698badcfe55aa00ff')),
  (b'GNU\0',1,pack(0,6,8,1)),
  (b'GNU\0',4,b'gold 1.16\0\0'),
  (b'GNU\0',5,pack(0xc0000002,4,3)+bytes(4)),
  (b'Android\0',1,pack(35)+slots(b'r29-beta3')+slots(b'12345678')),
  (b'Android\0',1,pack(16)),
  (b'X\0',99,bytes(range(129))),
  (b'\xffX\0',0xdeadbeef,b'\0\x80\xff'),
  (b'GNU\0extra',3,b'NOT-A-CANONICAL-GNU-OWNER'),
  (b'GNU',3,b'UNTERMINATED-OWNER'),
  (b'',0,b''),
 ]
 return b''.join(note(*n,endian,alignment) for n in descriptions)

def core_notes(bits,endian,mips=False,malformed=False):
 order='<' if endian=='little' else '>';word='Q' if bits==64 else 'I';pack=lambda *x:struct.pack(order+word*len(x),*x)
 signal=struct.pack(order+'iii',11,0x1234,-7) if mips else struct.pack(order+'iii',11,-7,0x1234)
 auxv=pack(6,4096,9,0x123456789abc1000 if bits==64 else 0x8048123,0x60000000,0xfedcba9876543210 if bits==64 else 0xfedcba98,0,0)
 start=0x123456789abc0000 if bits==64 else 0x8048000
 files=pack(2,4096,start,start+4096,7,start+8192,start+12288,0)+b'/lib/oracle.so\0/lib/\xff.so\0'
 process=bytearray(136 if bits==64 else 124);process[0:4]=bytes([4,ord('R'),0,5])
 if bits==64:
  struct.pack_into(order+'QIIiiii',process,8,0x12345678,1001,1002,-1234,17,18,19);name_off,arg_off=40,56
 else:
  struct.pack_into(order+'IHHiiii',process,4,0x12345678,1001,1002,-1234,17,18,19);name_off,arg_off=28,44
 process[name_off:name_off+8]=b'vhs-demo';process[arg_off:arg_off+18]=b'vhs-demo --inspect'
 if malformed:
  auxv=auxv[:-8 if bits==64 else 4]
  files=files[:-1]
  process=process[:20]
 return b''.join(note(b'CORE\0',kind,desc,endian) for kind,desc in [(3,bytes(process)),(0x53494749,signal),(6,auxv),(0x46494c45,files)])

def carrier(bits,endian,ownership='both',payload=None,alignment=4,*,machine=None,elf_type=2,osabi=0,abi_version=0,extended=False,compression=False,section_name_compression=False):
 order='<' if endian=='little' else '>';wide=bits==64
 eh,ph,sh=(64,56,64) if wide else (52,32,40)
 program=ownership in ('program','both');section=ownership in ('section','both')
 logical_payload=common_notes(endian,alignment) if payload is None else payload
 stored=logical_payload
 if compression:
  stored=(struct.pack(order+'IIQQ',1,0,len(stored),4) if wide else struct.pack(order+'III',1,len(stored),4))+zlib.compress(stored)
 note_offset=align(eh+(ph if program else 0),8)
 names=b'\0.note.oracle\0.shstrtab\0';names_offset=note_offset+len(stored)
 raw_names=names
 if section_name_compression:
  raw_names=(struct.pack(order+'IIQQ',1,0,len(names),1) if wide else struct.pack(order+'III',1,len(names),1))+zlib.compress(names)
 shoff=align(names_offset+len(raw_names),8) if section else 0
 data=bytearray((shoff+3*sh) if section else (note_offset+len(stored)))
 data[note_offset:note_offset+len(stored)]=stored
 if section:data[names_offset:names_offset+len(raw_names)]=raw_names
 ident=b'\x7fELF'+bytes([2 if wide else 1,1 if endian=='little' else 2,1,osabi,abi_version])+bytes(7)
 machine=machine if machine is not None else (62 if wide and endian=='little' else 21 if wide else 3 if endian=='little' else 8)
 values=(elf_type,machine,1,0,eh if program else 0,shoff,0,eh,ph,1 if program else 0,sh,3 if section else 0,2 if section else 0)
 data[:eh]=ident+struct.pack(order+('HHIQQQIHHHHHH' if wide else 'HHIIIIIHHHHHH'),*values)
 if program:
  args=(4,4,note_offset,0x10000+note_offset,0x10000+note_offset,len(stored),len(stored),alignment) if wide else (4,note_offset,0x10000+note_offset,0x10000+note_offset,len(stored),len(stored),4,alignment)
  struct.pack_into(order+('IIQQQQQQ' if wide else 'IIIIIIII'),data,eh,*args)
 if section:
  sections=[(0,0,0,0,0,0,0,0,0,0),(1,7,0x800 if compression else 0,0,note_offset,len(stored),0,0,alignment,0),(names.index(b'.shstrtab'),3,0x800 if section_name_compression else 0,0,names_offset,len(raw_names),0,0,1,0)]
  for index,values in enumerate(sections):struct.pack_into(order+('IIQQQQIIQQ' if wide else 'IIIIIIIIII'),data,shoff+index*sh,*values)
 if extended:
  assert section
  if wide:
   struct.pack_into(order+'HH',data,56,0xffff if program else 0,sh)
   struct.pack_into(order+'HH',data,60,0,0xffff)
   struct.pack_into(order+'QII',data,shoff+32,3,2,1 if program else 0)
  else:
   struct.pack_into(order+'H',data,44,0xffff if program else 0)
   struct.pack_into(order+'HH',data,48,0,0xffff)
   struct.pack_into(order+'III',data,shoff+20,3,2,1 if program else 0)
 return bytes(data)

def facts(data):
 """Struct-based producer facts. Independent verification uses direct offsets."""
 if len(data)<16 or data[:4]!=b'\x7fELF' or data[4] not in(1,2) or data[5] not in(1,2):return {'parse_status':'invalid-ident'}
 wide=data[4]==2;order='<' if data[5]==1 else '>';bits=64 if wide else 32;eh,ph,sh=(64,56,64) if wide else(52,32,40)
 if len(data)<eh:return {'parse_status':'truncated-header'}
 v=struct.unpack_from(order+('HHIQQQIHHHHHH' if wide else 'HHIIIIIHHHHHH'),data,16)
 kind,machine,version,entry,phoff,shoff,flags,ehsize,phsize,rawph,shsize,rawsh,rawnames=v
 phnum,shnum,names_index=rawph,rawsh,rawnames
 section0=None
 if shoff and shsize>=sh and shoff+sh<=len(data):
  section0=struct.unpack_from(order+('IIQQQQIIQQ' if wide else 'IIIIIIIIII'),data,shoff)
  if rawsh==0:shnum=section0[5]
  if rawnames==0xffff:names_index=section0[6]
  if rawph==0xffff:phnum=section0[7]
 headers=[];tables=[];limitations=[]
 for table,start,stride,count,width in [('program',phoff,phsize,phnum,ph),('section',shoff,shsize,shnum,sh)]:
  if count>100000 or stride<width or start>len(data) or count>(len(data)-start)//max(1,stride):
   limitations.append('invalid-'+table+'-table');continue
  for index in range(count):
   at=start+index*stride
   if table=='program':
    q=struct.unpack_from(order+('IIQQQQQQ' if wide else 'IIIIIIII'),data,at)
    t,off,size,alignment=(q[0],q[2],q[5],q[7]) if wide else(q[0],q[1],q[4],q[7]);row={'kind':table,'index':index,'header_offset':at,'type':t,'offset':off,'size':size,'declared_alignment':alignment,'flags':q[1] if wide else q[6]}
   else:
    q=struct.unpack_from(order+('IIQQQQIIQQ' if wide else 'IIIIIIIIII'),data,at);t,off,size,alignment=q[1],q[4],q[5],q[8];row={'kind':table,'index':index,'header_offset':at,'name_offset':q[0],'type':t,'offset':off,'size':size,'declared_alignment':alignment,'flags':q[2]}
   headers.append(row)
   if t==(4 if table=='program' else 7):tables.append(row)
 entries=[]
 for table in tables:
  off,size=table['offset'],table['size'];a=8 if table['declared_alignment']==8 else 4
  if table['kind']=='section' and table['flags']&0x800:
   limitations.append('compressed-note-source');continue
  if off>len(data) or size>len(data)-off:limitations.append('note-range-out-of-file');continue
  relative=0
  while relative+12<=size:
   at=off+relative;namesz,descsz,kind=struct.unpack_from(order+'III',data,at)
   desc=align(12+namesz,a);next_offset=align(desc+descsz,a)
   if next_offset>size-relative:limitations.append('truncated-note-entry');break
   owner=data[at+12:at+12+namesz];payload=data[at+desc:at+desc+descsz]
   entries.append({'index':len(entries),'table_kind':table['kind'],'table_index':table['index'],'location':{'offset':at,'bytes':next_offset},'namesz':namesz,'descsz':descsz,'type':kind,'owner':owner.split(b'\0',1)[0].decode('latin1'),'owner_bytes_hex':owner.hex(),'canonical_vendor':{b'GNU\0':'GNU',b'CORE\0':'CORE',b'Android\0':'Android'}.get(owner),'descriptor':{'offset':at+desc,'bytes':descsz,'hex':payload.hex(),'sha256':SHA(payload)}})
   relative+=next_offset
  if relative<size and any(data[off+relative:off+size]):limitations.append('nonzero-note-tail')
 return {'parse_status':'complete' if not limitations else'qualified-or-malformed-control','bits':bits,'byte_order':'little' if order=='<' else'big','machine':machine,'elf_type':v[0],'header_version':version,'identification':{'osAbi':data[7],'abiVersion':data[8]},'e_flags':flags,'header_size':ehsize,'program_offset':phoff,'program_width':phsize,'program_count':phnum,'raw_program_count':rawph,'section_offset':shoff,'section_width':shsize,'section_count':shnum,'raw_section_count':rawsh,'section_name_index':names_index,'raw_section_name_index':rawnames,'headers':headers,'tables':tables,'entries':entries,'limitations':limitations}

def main():
 directory=Path(tempfile.mkdtemp(prefix='rea-elf-note-oracles-'));fixtures=[];cases=[];producer=[]
 def add(ident,data,accepted=True,note='',overrides=None,origin='authored-carrier'):
  path=directory/(ident+'.elf');path.write_bytes(data);observed=facts(data)
  fixtures.append({'id':ident,'filename':path.name,'path':str(path),'bytes':len(data),'sha256':SHA(data),'hex':data.hex(),'origin':origin,'facts':observed,'llvm_readelf':command([LLVM/'llvm-readelf','-h','-l','-S','-n',path],required=False)})
  cases.append({'id':ident,'fixture':ident,'input':{'path':str(path),**(overrides or{})},'expected_success':accepted,'policy_note':note})
 for bits,endian in [(32,'little'),(32,'big'),(64,'little'),(64,'big')]:
  add(f'{bits}-{endian}-aliases',carrier(bits,endian),note='Authored same physical notes declared by PT_NOTE and SHT_NOTE; preserve both source occurrences.')
 for ownership in ['program','section','none']:
  add('64-little-'+ownership,carrier(64,'little',ownership),note='Authored carrier ownership declaration; orphan bytes in none do not become observed notes.')
 for alignment in [0,1,8]:add('64-little-alignment-'+str(alignment),carrier(64,'little','both',alignment=alignment),note='Declared alignment0/1 normalizes4;8 uses8 relative to each note header.')
 for bits,endian in[(32,'little'),(64,'big')]:add(f'{bits}-{endian}-extended',carrier(bits,endian,extended=True),note='Extended phnum/shnum/shstrndx decoded from sectionzero; small extended values are explicit authored declarations.')
 for bits in[32,64]:
  add(f'{bits}-little-linux-core',carrier(bits,'little',payload=core_notes(bits,'little'),elf_type=4,osabi=3),note='Authored little-endian i386/x86_64 Linux CORE profiles; source bytes/fields independent of actual process execution.')
 add('64-little-sysv-core-assumption',carrier(64,'little',payload=core_notes(64,'little'),elf_type=4,osabi=0),note='SYSV/unspecified OSABI0 does not declare Linux; typed x86_64 CORE layout is an explicit analysis assumption, not origin proof.')
 add('32-big-mips-core-opaque',carrier(32,'big',payload=core_notes(32,'big',mips=True),elf_type=4,machine=8,osabi=3),note='MIPS CORE payload shapes are authored but not a qualified x86 CORE profile; retain opaque descriptors.')
 for name,osabi,version in [('alien-osabi',9,0),('alien-abi-version',3,1)]:
  add('64-little-core-'+name,carrier(64,'little',payload=core_notes(64,'little'),elf_type=4,osabi=osabi,abi_version=version),note='Canonical CORE owner does not establish a qualified Linux ABI; typed fields remain unavailable.')
 add('64-little-core-opaque-payloads',carrier(64,'little',payload=core_notes(64,'little',malformed=True),elf_type=4,osabi=3),note='Structurally complete ELF notes carry short/malformed CORE payloads; retain raw descriptors without fabricating decoded fields.')
 add('64-little-noncanonical-owners',carrier(64,'little',payload=b''.join(note(owner,3,b'owner-probe') for owner in [b'GNU\0suffix',b'GNU',b'GNU\0\0',b'GNU\0EVIL\0',b'CORE\0x',b'Android\0tail',b'\xffX\0',b''])),note='Display prefixes do not establish canonical vendor NTBS identity, including extra zero bytes inside namesz.')
 add('64-little-large-gnu-buildid',carrier(64,'little',payload=note(b'GNU\0',3,bytes(range(129)))),note='A129-byte canonical GNU build-id has fulltyped hex even when generic descriptor preview is unavailable above64 bytes.')
 invalid_android=struct.pack('<I',35)+b'v\0x'+bytes(61)+b'build\0'+bytes(58)
 assert len(invalid_android)==132
 add('64-little-android-nonzero-slot-tail',carrier(64,'little',payload=note(b'Android\0',1,invalid_android)),note='Nonzero bytes after NUL within a fixed Android slot leave its typed interpretation unavailable.')
 add('32-little-x32-core-opaque',carrier(32,'little',payload=core_notes(32,'little'),elf_type=4,machine=62,osabi=3),note='ELF32/machine62 may declare another ABI; it does not establish qualified i386 or ELF64 x86_64 CORE layout.')
 add('64-big-x86-core-opaque',carrier(64,'big',payload=core_notes(64,'big'),elf_type=4,machine=62,osabi=3),note='Big-endian machine62 header does not establish the qualified little-endian Linux x86_64 CORE layout.')
 add('zero-entry-budget-empty',carrier(64,'little','none'),overrides={'max_entries':0},note='Zero caller entry budget admits fully examined absence of declared note tables.')
 add('zero-entry-budget-with-notes',carrier(64,'little'),accepted=False,overrides={'max_entries':0},note='Zero caller entry budget refuses a declared note occurrence before decoding.')
 tiny=note(b'X\0',99,b'')
 add('many-notes-raised-budget',carrier(64,'little','program',payload=tiny*300),overrides={'max_entries':300},note='Caller-raised entry budget admits300 structural occurrences; no fixed256-entry byte-format cap.')
 add('many-notes-default-budget',carrier(64,'little','program',payload=tiny*300),accepted=False,note='Default128 note-entry budget is exceeded.')
 add('entry-budget-one',carrier(64,'little'),accepted=False,overrides={'max_entries':1},note='PT/SHT aliases each count as source occurrences; caller budget1 is insufficient.')
 add('decoded-budget-512',carrier(64,'little'),accepted=False,overrides={'max_decoded_bytes':512},note='Retained decoded representation exceeds caller512-byte budget before expansion.')
 add('source-budget-64',carrier(64,'little'),accepted=False,overrides={'max_file_bytes':64},note='Caller source-byte budget is below actual file size.')
 add('compressed-note-section',carrier(64,'little','section',compression=True),accepted=False,note='Encoded SHT_NOTE bytes are retained source facts; ordinary file offsets cannot be invented for decoded descriptors.')
 add('compressed-section-names',carrier(32,'little','section',section_name_compression=True),accepted=False,note='Initial framing lane leaves compressed section names explicitly unqualified.')
 add('unsupported-note-alignment',carrier(64,'little',alignment=16),accepted=False,note='Alignment16 is an authored unqualified declaration, not guessed to4.')
 base=carrier(64,'little');basefacts=facts(base);noteoff=basefacts['tables'][0]['offset'];shoff=basefacts['section_offset']
 for name,mutate in [
  ('bad-elf-ident',lambda b:b.__setitem__(4,3)),
  ('bad-version',lambda b:struct.pack_into('<I',b,20,2)),
  ('short-program-width',lambda b:struct.pack_into('<H',b,54,55)),
  ('program-table-past-eof',lambda b:struct.pack_into('<Q',b,32,len(b)-8)),
  ('note-range-past-eof',lambda b:struct.pack_into('<Q',b,64+32,len(b))),
  ('namesz-overrun',lambda b:struct.pack_into('<I',b,noteoff,0xffffffff)),
  ('descsz-overrun',lambda b:struct.pack_into('<I',b,noteoff+4,0xffffffff)),
  ('extended-nonnull-sectionzero',lambda b:(struct.pack_into('<H',b,60,0),struct.pack_into('<I',b,shoff+4,1),struct.pack_into('<Q',b,shoff+32,3))),
 ]:
  b=bytearray(base);mutate(b);add('refuse-'+name,bytes(b),False,'Explicit malformed header/range control; no partial success claimed.')
 add('refuse-truncated-fixed-header',base[:40],False,'ELF64 fixed header is incomplete.')
 add('refuse-truncated-section-table',base[:-1],False,'Declared section table is incomplete.')
 add('refuse-nonzero-note-tail',carrier(64,'little','program',payload=note(b'GNU\0',3,b'abcd')+b'\0\x01'),False,'Non-zero bytes outside a complete note cannot disappear as padding.')
 add('zero-note-tail',carrier(64,'little','program',payload=note(b'GNU\0',3,b'abcd')+bytes(7)),note='Zero table tail below a note-header width is retained padding, not a note.')
 versions={name:command([LLVM/name,'--version']) for name in ['clang','llvm-readelf']}
 for target,ident in [('i386-linux-gnu','compiler-elf32-le'),('x86_64-linux-gnu','compiler-elf64-le'),('mips-linux-gnu','compiler-elf32-be'),('powerpc64-linux-gnu','compiler-elf64-be')]:
  path=directory/(ident+'.o');run=command([LLVM/'clang','--target='+target,'-c',OUT/'compiler-notes.S','-o',path],required=False);producer.append(run)
  if run['exit_code']==0:add(ident,path.read_bytes(),origin='original-clang-object',note='Original compiler-produced note-only relocatable ELF, not linked/reassembled/patched; no target execution.')
  else:raise RuntimeError('Installed compiler could not produce '+ident+': '+json.dumps(run))
 source_paths=[OUT/'compiler-notes.S',OUT/'build_oracles.py',OUT/'verify_oracles.py']
 receipt={'version':1,'scope':'Independent ELF note source facts and separately authored admission expectations; no product/upstream imports','binary_directory':str(directory),'target_executed':False,'provider_invoked':False,'source_linked_executables':False,'tools_installed_or_downloaded':False,'tool_versions':versions,'compiler_commands':producer,'sources':[{'path':str(p.relative_to(OUT)),'bytes':len(p.read_bytes()),'sha256':SHA(p.read_bytes()),'utf8':p.read_text()} for p in source_paths],'fixtures':fixtures,'cases':cases,'claim_limits':['Authored carriers are byte-format controls; they do not prove a linked load layout or historical process state.','Unknown/noncanonical owners and unqualified CORE ABI declarations preserve raw bytes instead of typed vendor facts.','Expected admission is qualified policy separate from independent ELF bytes and LLVM observations.']}
 assert len({f['id'] for f in fixtures})==len(fixtures)
 p=OUT/'fixture-oracles-draft.json';assert not p.exists();p.write_text(json.dumps(receipt,indent=2)+'\n')
 print(json.dumps({'fixtures':len(fixtures),'accepts':sum(c['expected_success'] for c in cases),'binary_directory':str(directory),'draft_sha256':SHA(p.read_bytes())}))

if __name__=='__main__':main()
