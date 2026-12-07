"""Independent ELF debug-link carrier/producer facts; no product imports.

All binaries stay under owned temporary storage. The receipt contains small
sources as hex, or an exact prefix-plus-zero-tail recipe for a sparse control.
Compiler/objcopy only produce inert object data; no linking or execution.
"""
import hashlib,json,os,struct,subprocess,tempfile,zlib
from pathlib import Path
O=Path(__file__).resolve().parent
LLVM=Path('/opt/homebrew/opt/llvm/bin')
SHA=lambda b:hashlib.sha256(b).hexdigest()
ALIGN=lambda x,a:(x+a-1)//a*a
ID=bytes(range(1,21));OTHER=bytes(range(21,41));XZ=b'\xfd7zXZ\x00'


def command(args,required=False):
 p=subprocess.run([str(x) for x in args],capture_output=True,timeout=45)
 r={'argv':[str(x) for x in args],'exit_code':p.returncode,'stdout':p.stdout.decode('utf8','backslashreplace'),'stderr':p.stderr.decode('utf8','backslashreplace')}
 if required and p.returncode:raise RuntimeError(json.dumps(r))
 return r


def note(desc=ID,owner=b'GNU\0',kind=3,little=True):
 order='<' if little else '>';raw=bytearray(ALIGN(12+len(owner),4)+ALIGN(len(desc),4));struct.pack_into(order+'III',raw,0,len(owner),len(desc),kind);raw[12:12+len(owner)]=owner;start=ALIGN(12+len(owner),4);raw[start:start+len(desc)]=desc;return bytes(raw)


def link(name,crc,little=True,pad_byte=0,trailer=b''):
 n=name+b'\0';n+=bytes([pad_byte])*(ALIGN(len(n),4)-len(n));return n+struct.pack('<I' if little else '>I',crc)+trailer


def carrier(bits=64,little=True,sections=None,notes=None,extended=False,names=True,program=True):
 """Authored ET_REL format carrier, not a linker-produced executable."""
 order='<' if little else '>';wide=bits==64;eh,ph,sh=(64,56,64) if wide else (52,32,40);sections=list(sections or [])
 if notes is not None:sections.append({'name':'.note.gnu.build-id','type':7,'body':notes,'alignment':4})
 machine=(62 if wide else 3) if little else (21 if wide else 20)
 has_program=program and notes is not None
 cursor=ALIGN(eh+(ph if has_program else 0),8);data=bytearray(cursor);records=[]
 for index,s in enumerate(sections,1):
  body=s.get('body',b'');kind=s.get('type',1);alignment=s.get('alignment',1);cursor=ALIGN(cursor,max(1,alignment));data+=bytes(cursor-len(data));offset=cursor
  if kind!=8:data+=body;cursor+=len(body)
  records.append({'index':index,'name':s['name'],'type':kind,'flags':s.get('flags',0),'offset':offset,'size':s.get('size',len(body)),'alignment':alignment,'body_hex':None if kind==8 else body.hex()})
 if sections:
  name_bytes=b'\0';names_offsets={}
  for s in records:names_offsets[s['index']]=len(name_bytes);name_bytes+=s['name'].encode('ascii')+b'\0'
  names_offset=cursor;data+=name_bytes;cursor+=len(name_bytes);names_index=len(records)+1
  records.append({'index':names_index,'name':'.shstrtab','type':3,'flags':0,'offset':names_offset,'size':len(name_bytes),'alignment':1,'body_hex':name_bytes.hex()})
  names_offsets[names_index]=name_bytes.index(b'.shstrtab') if b'.shstrtab' in name_bytes else len(name_bytes)
  if b'.shstrtab' not in name_bytes:
   data+=b'.shstrtab\0';records[-1]['size']+=10;records[-1]['body_hex']=(name_bytes+b'.shstrtab\0').hex();cursor+=10
  shoff=ALIGN(cursor,8);data+=bytes(shoff-len(data));data+=bytes(sh*(len(records)+1))
 else:names_index=0;shoff=0
 ident=b'\x7fELF'+bytes([2 if wide else 1,1 if little else 2,1,0,0])+bytes(7);data[:eh]=ident+struct.pack(order+('HHIQQQIHHHHHH' if wide else 'HHIIIIIHHHHHH'),1,machine,1,0,eh if has_program else 0,shoff,0,eh,ph,1 if has_program else 0,sh,len(records)+1 if records else 0,names_index if names else 0)
 if has_program:
  n=next(r for r in records if r['type']==7)
  args=(4,4,n['offset'],0,0,n['size'],n['size'],4) if wide else (4,n['offset'],0,0,n['size'],n['size'],4,4)
  struct.pack_into(order+('IIQQQQQQ' if wide else 'IIIIIIII'),data,eh,*args)
 for r in records:
  values=(names_offsets[r['index']],r['type'],r['flags'],0,r['offset'],r['size'],0,0,r['alignment'],0)
  struct.pack_into(order+('IIQQQQIIQQ' if wide else 'IIIIIIIIII'),data,shoff+r['index']*sh,*values)
 if extended:
  assert records
  struct.pack_into(order+'H',data,60 if wide else 48,0);struct.pack_into(order+'H',data,62 if wide else 50,0xffff if names else 0)
  if wide:struct.pack_into(order+'QI',data,shoff+32,len(records)+1,names_index if names else 0)
  else:struct.pack_into(order+'II',data,shoff+20,len(records)+1,names_index if names else 0)
  if has_program:
   struct.pack_into(order+'H',data,56 if wide else 44,0xffff);struct.pack_into(order+'I',data,shoff+(44 if wide else 28),1)
 return bytes(data)


def readback(data):
 """Independent struct reader: physical framing, raw names, sections and notes."""
 if data[:4]!=b'\x7fELF':return {'format':'not_elf','complete_header':False,'sections':[],'note_occurrences':[],'build_ids':[]}
 bits={1:32,2:64}.get(data[4]) if len(data)>4 else None;little={1:True,2:False}.get(data[5]) if len(data)>5 else None
 if bits is None or little is None or len(data)<(64 if bits==64 else 52):return {'format':'malformed_elf','complete_header':False,'sections':[],'note_occurrences':[],'build_ids':[]}
 wide=bits==64;order='<' if little else '>';u16=lambda at:struct.unpack_from(order+'H',data,at)[0];u32=lambda at:struct.unpack_from(order+'I',data,at)[0];u64=lambda at:struct.unpack_from(order+'Q',data,at)[0];word=u64 if wide else u32
 shoff=word(40 if wide else 32);phoff=word(32 if wide else 28);shsize=u16(58 if wide else 46);phsize=u16(54 if wide else 42);shnum=u16(60 if wide else 48);phnum=u16(56 if wide else 44);names=u16(62 if wide else 50)
 if shoff and shsize and shoff+shsize<=len(data):
  if shnum==0:shnum=word(shoff+(32 if wide else 20))
  if names==0xffff:names=u32(shoff+(40 if wide else 24))
  if phnum==0xffff:phnum=u32(shoff+(44 if wide else 28))
 if shoff+shnum*shsize>len(data):return {'format':'malformed_elf','complete_header':True,'reason':'section_table_out_of_range','sections':[],'note_occurrences':[],'build_ids':[]}
 sections=[]
 for i in range(shnum):
  a=shoff+i*shsize;offset=word(a+(24 if wide else 16));size=word(a+(32 if wide else 20));kind=u32(a+4);r={'index':i,'name_offset':u32(a),'type':kind,'flags':word(a+8),'offset':offset,'bytes':size,'alignment':word(a+(48 if wide else 32)),'file_backed':kind!=8,'range_valid':kind==8 or offset+size<=len(data)}
  r['body_hex']=data[offset:offset+size].hex() if r['range_valid'] and kind!=8 else None;r['sha256']=SHA(bytes.fromhex(r['body_hex'])) if r['body_hex'] is not None else None;sections.append(r)
 names_complete=bool(shnum==0 or names and names<len(sections) and sections[names]['type']==3 and sections[names]['range_valid'] and not (sections[names]['flags']&0x800))
 namebuf=bytes.fromhex(sections[names]['body_hex']) if names_complete and shnum else None
 for s in sections:
  s['name_hex']=None;s['name']=None
  if namebuf is not None:
   at=s['name_offset'];end=namebuf.find(b'\0',at)
   if at<len(namebuf) and end>=at:s['name_hex']=namebuf[at:end].hex();s['name']=namebuf[at:end].decode('latin1')
   else:names_complete=False
 tables=[]
 for i in range(phnum):
  a=phoff+i*phsize
  if a+phsize>len(data):continue
  if u32(a)!=4:continue
  offset=word(a+(8 if wide else 4));size=word(a+(32 if wide else 16));tables.append({'kind':'program','index':i,'offset':offset,'bytes':size,'compressed':False})
 for s in sections:
  if s['type']==7:tables.append({'kind':'section','index':s['index'],'offset':s['offset'],'bytes':s['bytes'],'compressed':bool(s['flags']&0x800)})
 notes=[];notes_complete=True
 for table in tables:
  at=table['offset'];end=at+table['bytes']
  if table['compressed'] or end>len(data):notes_complete=False;continue
  while at<end:
   if end-at<12:
    if any(data[at:end]):notes_complete=False
    break
   namesz,descsz,kind=struct.unpack_from(order+'III',data,at);desc=ALIGN(at+12+namesz,4);following=ALIGN(desc+descsz,4)
   if at+12+namesz>end or desc+descsz>end or following>end:notes_complete=False;break
   owner=data[at+12:at+12+namesz];body=data[desc:desc+descsz]
   notes.append({'table_kind':table['kind'],'table_index':table['index'],'note':{'offset':at,'bytes':following-at},'owner_bytes_hex':owner.hex(),'type':kind,'descriptor':{'offset':desc,'bytes':descsz,'hex':body.hex(),'sha256':SHA(body)},'canonical_gnu_build_id':owner==b'GNU\0' and kind==3})
   at=following
 ids=list(dict.fromkeys(n['descriptor']['hex'] for n in notes if n['canonical_gnu_build_id'] and n['descriptor']['bytes']>0))
 empty_ids=[i for i,n in enumerate(notes) if n['canonical_gnu_build_id'] and n['descriptor']['bytes']==0]
 linkage={}
 for name in ('.gnu_debuglink','.gnu_debugaltlink','.gnu_debugdata'):
  found=[s for s in sections if s['name']==name];entry={'declared_sections':[s['index'] for s in found],'names_complete':names_complete,'raw_sections':found}
  if len(found)==1 and found[0]['file_backed'] and found[0]['range_valid'] and not(found[0]['flags']&0x800):
   s=found[0];body=bytes.fromhex(s['body_hex'])
   if name=='.gnu_debugdata':entry['xz_magic']=body.startswith(XZ) if len(body)>=6 else None
   else:
    nul=body.find(b'\0');entry['name_terminated']=nul>=0;entry['filename_hex']=body[:nul].hex() if nul>=0 else None;entry['filename_latin1']=body[:nul].decode('latin1') if nul>=0 else None
    if nul>=0 and name=='.gnu_debugaltlink':entry['build_id_hex']=body[nul+1:].hex() or None
    elif nul>=0:
     pos=ALIGN(nul+1,4);entry['crc_offset']=s['offset']+pos;entry['crc32_hex']=f'{struct.unpack_from(order+"I",body,pos)[0]:08x}' if pos+4<=len(body) else None;entry['alignment_padding_hex']=body[nul+1:pos].hex();entry['trailing_bytes_hex']=body[pos+4:].hex() if pos+4<=len(body) else None
  linkage[name]=entry
 return {'format':'elf'+str(bits),'bits':bits,'byte_order':'little' if little else 'big','machine':u16(18),'type':u16(16),'complete_header':True,'section_names_complete':names_complete,'sections':sections,'note_tables':tables,'note_occurrences':notes,'note_framing_complete':notes_complete,'build_ids':ids,'empty_gnu_build_id_declarations':empty_ids,'build_id_status':'unknown' if not notes_complete or empty_ids else 'absent' if not ids else 'observed' if len(ids)==1 else 'conflict','linkage':linkage}


def main():
 dest=Path(tempfile.mkdtemp(prefix='rea-elf-debug-link-oracles-',dir='/private/tmp'));fixtures=[];cases=[];commands=[]
 def add(name,data,origin='authored-format-carrier',recipe=None):
  path=dest/name
  if recipe is None:path.write_bytes(data);sha=SHA(data);crc=f'{zlib.crc32(data):08x}';size=len(data);facts=readback(data)
  else:
   prefix=bytes.fromhex(recipe['prefix_hex']);size=len(prefix)+recipe['tail_zero_bytes']
   with path.open('xb') as f:f.write(prefix);f.truncate(size)
   h=hashlib.sha256();c=0
   with path.open('rb') as f:
    while chunk:=f.read(1024*1024):h.update(chunk);c=zlib.crc32(chunk,c)
   sha=h.hexdigest();crc=f'{c:08x}';facts={'format':'not_elf','complete_header':False,'sections':[],'note_occurrences':[],'build_ids':[]}
  fixture={'id':name,'path':str(path),'bytes':size,'sha256':sha,'crc32_hex':crc,'origin':origin,'facts':facts}
  if recipe is None:fixture['hex']=data.hex()
  else:fixture['recipe']=recipe
  fixtures.append(fixture);return fixture
 def case(ident,source,candidate=None,input_overrides=None,policy=None,expected_success=True):
  inp={'path':source['path'],**(input_overrides or {})}
  if candidate:inp['candidate_path']=candidate['path']
  row={'id':ident,'source':source['id'],'candidate':candidate['id'] if candidate else None,'input':inp,'expected_success':expected_success,'policy':policy or {}}
  if candidate:
   expected=source['facts'].get('linkage',{}).get('.gnu_debuglink',{}).get('crc32_hex');ids=source['facts'].get('build_ids',[]);candidateids=candidate['facts'].get('build_ids',[])
   row['comparison_facts']={'debuglink_expected_crc32_hex':expected,'candidate_whole_crc32_hex':candidate['crc32_hex'],'crc_equal':None if expected is None else expected==candidate['crc32_hex'],'source_build_ids':ids,'candidate_build_ids':candidateids,'single_build_id_equal':ids[0]==candidateids[0] if len(ids)==1 and len(candidateids)==1 else None}
  cases.append(row);return row
 for bits,little in ((32,True),(32,False),(64,True),(64,False)):
  stem=f'authored-{bits}-'+('le' if little else 'be');candidate=add(stem+'.debug',carrier(bits,little,[{'name':'.debug_info','body':b'caller-authored-debug-info-not-real-dwarf'},{'name':'.symtab','body':bytes(24)}],note(little=little)))
  src=add(stem+'.elf',carrier(bits,little,[{'name':'.gnu_debuglink','body':link(candidate['id'].encode(),int(candidate['crc32_hex'],16),little)},{'name':'.gnu_debugaltlink','body':b'alt.dwz\0'+OTHER},{'name':'.gnu_debugdata','body':XZ+b'opaque-not-an-xz-stream'}],note(little=little)))
  case(stem,src,candidate,policy={'debuglink':'present','debugaltlink':'present','debugdata':'present-magic-only','crc':'match','build_id':'match'})
 cand=fixtures[4] # authored64 LE candidate
 def source(ident,sections=None,notes=note(),**opts):return add(ident+'.elf',carrier(64,True,sections,notes,**opts))
 d=lambda body,**extra:{'name':'.gnu_debuglink','body':body,**extra}
 a=lambda body,**extra:{'name':'.gnu_debugaltlink','body':body,**extra}
 g=lambda body,**extra:{'name':'.gnu_debugdata','body':body,**extra}
 crc=int(cand['crc32_hex'],16);valid=link(b'carrier.debug',crc)
 case('extended-numbering',source('extended-numbering',[d(valid)],extended=True),cand,policy={'debuglink':'present','crc':'match','build_id':'match'})
 for ident,sections,policy in [
  ('nonzero-alignment-padding',[d(link(b'ab',crc,pad_byte=0x9a))],{'debuglink':'present','padding':'not-required-zero'}),
  ('debuglink-extra-trailer',[d(link(b'ab',crc,trailer=b'EXTRA'))],{'debuglink':'malformed','basis':'GNU binutils warns when CRC is not at section end'}),
  ('debuglink-empty-name',[d(link(b'',crc))],{'debuglink':'malformed','crc_retained':True}),
  ('debuglink-no-name-terminator',[d(b'unterminated')],{'debuglink':'malformed'}),
  ('debuglink-truncated-crc',[d(b'a\0\0\0\x12\x34')],{'debuglink':'malformed'}),
  ('duplicate-debuglink',[d(valid),d(link(b'other.debug',0x12345678))],{'debuglink':'malformed'}),
  ('duplicate-debugaltlink',[a(b'a\0'+ID),a(b'b\0'+OTHER)],{'debugaltlink':'malformed'}),
  ('duplicate-debugdata',[g(XZ),g(XZ+b'2')],{'debugdata':'malformed'}),
  ('compressed-debuglink',[d(valid,flags=0x800)],{'debuglink':'unsupported','compression':'SHF_COMPRESSED marker; no decoder claim'}),
  ('compressed-debugaltlink',[a(b'a\0'+ID,flags=0x800)],{'debugaltlink':'unsupported'}),
  ('compressed-debugdata',[g(XZ+b'raw',flags=0x800)],{'debugdata':'unsupported'}),
  ('nobits-debuglink',[d(valid,type=8)],{'debuglink':'malformed','file_backed':False}),
  ('nobits-debugaltlink',[a(b'a\0'+ID,type=8)],{'debugaltlink':'malformed','file_backed':False}),
  ('nobits-debugdata',[g(XZ,type=8)],{'debugdata':'malformed','file_backed':False}),
  ('debugaltlink-immediate-unaligned-id',[a(b'ab\0'+ID)],{'debugaltlink':'present','build_id_immediately_follows_nul':True}),
  ('debugaltlink-missing-build-id',[a(b'a\0')],{'debugaltlink':'malformed','filename_retained':True}),
  ('debugaltlink-empty-name',[a(b'\0'+ID)],{'debugaltlink':'malformed','build_id_retained':True}),
  ('debugdata-short-magic',[g(XZ[:5])],{'debugdata':'malformed'}),
  ('debugdata-wrong-magic',[g(b'NOT-XZ-DATA')],{'debugdata':'unsupported'}),
  ('path-looking-name',[d(link(b'../../do-not-open/candidate.debug',crc))],{'debuglink':'present','lookup_paths':'omit-directory-derived-strings','automatic_candidate_open':False}),
  ('latin1-name',[d(link(b'\xffa.debug',crc))],{'debuglink':'present','filename_encoding':'latin1-projection-not-declared-encoding'}),
  ('long-name-5000',[d(link(b'x'*5000,crc))],{'debuglink':'present','not_a_format_maximum':'4096'}),
  ('long-alt-build-id-300',[a(b'alt.dwz\0'+bytes(range(256))+bytes(range(44)))],{'debugaltlink':'present','not_a_format_maximum':'256'}),
 ]:
  case(ident,source(ident,sections),policy=policy)
 case('absent-named-link-sections',source('absent-named-link-sections',[]),policy={'debuglink':'absent','debugaltlink':'absent','debugdata':'absent'})
 case('section-names-unavailable',source('section-names-unavailable',[d(valid)],names=False),policy={'debuglink':'unknown','gnu_build_id':'observed-from-PT_NOTE'})
 conflicting=source('conflicting-build-ids',[d(valid)],note(ID)+note(OTHER));case('conflicting-build-ids',conflicting,cand,policy={'build_id':'unavailable','source_build_id':'conflict','crc':'match'})
 noncanon=source('noncanonical-note-owners',[d(valid)],note(OTHER,b'GNU')+note(OTHER,b'GNU\0extra')+note(ID));case('noncanonical-note-owners',noncanon,cand,policy={'source_build_id':'observed','selected_build_id':ID.hex(),'noncanonical_owners_do_not_select_decoder':True})
 same=source('duplicate-identical-note-ids',[d(valid)],note(ID)+note(ID));case('duplicate-identical-note-ids',same,cand,policy={'source_build_id':'observed','ids_count':1,'all_sources_retained':True})
 longid=source('long-gnu-build-id-300',[],note(bytes(range(256))+bytes(range(44))));case('long-gnu-build-id-300',longid,policy={'source_build_id':'observed','not_a_format_maximum':'256'})
 raw=add('raw-candidate.debug',b'NOT-ELF\0caller selected inert candidate\xff\0')
 rawsrc=source('raw-candidate-crc-match',[d(link(b'raw.debug',int(raw['crc32_hex'],16)))]);case('raw-candidate-crc-match',rawsrc,raw,policy={'crc':'match','build_id':'unavailable','candidate_format':'not_elf'})
 case('raw-candidate-crc-mismatch',source('raw-candidate-crc-mismatch',[d(link(b'raw.debug',int(raw['crc32_hex'],16)^1))]),raw,policy={'crc':'mismatch','build_id':'unavailable'})
 diff=add('different-id-candidate.debug',carrier(64,True,[{'name':'.debug_info','body':b'debug'}],note(OTHER)))
 case('crc-match-id-mismatch',source('crc-match-id-mismatch',[d(link(b'diff.debug',int(diff['crc32_hex'],16)))]),diff,policy={'crc':'match','build_id':'mismatch','verification':'mismatch'})
 case('crc-mismatch-id-match',source('crc-mismatch-id-match',[d(link(b'same.debug',crc^1))]),cand,policy={'crc':'mismatch','build_id':'match','verification':'mismatch'})
 case('build-id-only-match',source('build-id-only-match',[]),cand,policy={'crc':'unavailable','build_id':'match'})
 noid=add('no-id-candidate.debug',carrier(64,True,[{'name':'.debug_info','body':b'debug'}],None,program=False));case('no-comparable-identity',source('no-comparable-identity',[],None),noid,policy={'crc':'unavailable','build_id':'unavailable'})
 cc=add('conflicting-candidate.debug',carrier(64,True,[],note(ID)+note(OTHER)));case('candidate-conflicting-ids',source('candidate-conflicting-ids',[d(link(b'conflict.debug',int(cc['crc32_hex'],16)))]),cc,policy={'crc':'match','build_id':'unavailable','candidate_build_id':'conflict'})
 malformed=add('malformed-elf-candidate.debug',b'\x7fELF\x02\x01\x01'+bytes(17));case('malformed-elf-candidate',source('malformed-elf-candidate',[d(link(b'malformed.debug',int(malformed['crc32_hex'],16)))]),malformed,policy={'crc':'match','build_id':'unavailable','candidate_format':'malformed_elf'})
 empty=source('zero-note-absence',[],None);case('zero-note-budget-absence',empty,input_overrides={'max_entries':0},policy={'source_build_id':'absent'})
 case('zero-note-budget-with-note',fixtures[5],input_overrides={'max_entries':0},expected_success=False,policy={'error':'resource_constraint','limit':'max_entries'})
 many=source('notes-300',[],b''.join(note(b'\x00',b'X\0',99) for _ in range(300)),program=False);case('default-entry-budget',many,expected_success=False,policy={'error':'resource_constraint','limit':'max_entries'});case('raised-entry-budget',many,input_overrides={'max_entries':300},policy={'source_build_id':'absent','note_occurrences':300})
 case('source-file-budget',fixtures[5],input_overrides={'max_file_bytes':64},expected_success=False,policy={'error':'resource_constraint','limit':'max_file_bytes'})
 case('decoded-budget-512',fixtures[5],input_overrides={'max_decoded_bytes':512},expected_success=False,policy={'error':'resource_constraint','limit':'max_decoded_bytes'})
 case('candidate-file-budget',fixtures[5],cand,{'max_candidate_file_bytes':cand['bytes']-1},expected_success=False,policy={'error':'resource_constraint','limit':'max_candidate_file_bytes'})
 case('candidate-exact-file-budget',fixtures[5],cand,{'max_candidate_file_bytes':cand['bytes']},policy={'crc':'match','build_id':'match'})
 # Empty canonical IDs are declarations, not observed absence; valid peers do not erase them.
 for ident,payload in [('empty-gnu-build-id',note(b'')),('empty-plus-valid-gnu-build-id',note(b'')+note(ID)),('one-byte-gnu-build-id',note(b'\xab')),('two-byte-gnu-build-id',note(b'\xab\xcd'))]:
  case(ident,source(ident,[],payload),policy={'source_build_id':'unknown' if ident.startswith('empty-') else 'observed','empty_id_is_not_absence':True,'minimum_build_id_length_not_imposed':True})
 badnotes=source('malformed-note-framing',[d(valid)],note(ID)+b'\x01');case('malformed-note-framing',badnotes,cand,policy={'source_build_id':'unknown','debuglink':'present','crc':'match'})
 # A compressed SHT_NOTE declaration cannot be skipped in favor of its PT alias.
 encoded=bytearray(carrier(64,True,[d(valid)],note(ID)));shoff=struct.unpack_from('<Q',encoded,40)[0];struct.pack_into('<Q',encoded,shoff+2*64+8,0x800)
 cf=add('compressed-build-id-note.elf',bytes(encoded));case('compressed-build-id-note',cf,cand,policy={'source_build_id':'unknown','debuglink':'present','crc':'match'})
 budgetsrc=source('candidate-note-budget',[d(link(b'notes-300.debug',int(many['crc32_hex'],16)))])
 case('candidate-default-entry-budget',budgetsrc,many,policy={'crc':'match','build_id':'unavailable','candidate_build_id':'unknown','candidate_note_budget_is_not_source_failure':True})
 case('candidate-raised-entry-budget',budgetsrc,many,{'max_entries':300},policy={'crc':'match','build_id':'unavailable','candidate_build_id':'absent'})
 # Sparse control exceeds the default candidate budget without a giant receipt.
 big=add('sparse-candidate.debug',None,recipe={'prefix_hex':b'RAW-SPARSE'.hex(),'tail_zero_bytes':67108865-len(b'RAW-SPARSE')})
 bigsrc=source('sparse-candidate-link',[d(link(b'sparse-candidate.debug',int(big['crc32_hex'],16)))])
 case('candidate-default-file-budget',bigsrc,big,expected_success=False,policy={'error':'resource_constraint','limit':'max_candidate_file_bytes','source_only_partial_evidence':True})
 case('candidate-raised-file-budget',bigsrc,big,{'max_candidate_file_bytes':67108865},policy={'crc':'match','build_id':'unavailable','candidate_format':'not_elf','complete_candidate_bytes':67108865})
 # Four installed-producer cases have full debug information and actual objcopy CRC insertion.
 source=O/'oracle.c'
 for target,bits,little,stem in [('i386-unknown-linux-gnu',32,True,'producer-32-le'),('powerpc-unknown-linux-gnu',32,False,'producer-32-be'),('x86_64-unknown-linux-gnu',64,True,'producer-64-le'),('powerpc64-unknown-linux-gnu',64,False,'producer-64-be')]:
  obj=dest/(stem+'.o');dbg=dest/(stem+'.debug');image=dest/(stem+'.elf')
  commands.append(command([LLVM/'clang','--target='+target,'-g','-O0','-c',source,'-o',obj],True));commands.append(command([LLVM/'llvm-objcopy','--only-keep-debug',obj,dbg],True));commands.append(command([LLVM/'llvm-objcopy','--add-gnu-debuglink='+str(dbg),obj,image],True))
  c=add(dbg.name,dbg.read_bytes(),'clang-object-then-objcopy-only-keep-debug');s=add(image.name,image.read_bytes(),'clang-object-then-objcopy-add-gnu-debuglink');case(stem,s,c,policy={'debuglink':'present','crc':'match','build_id':'match','compiler':'Clang23.1.6','linked':False})
 for f in fixtures:
  if f['origin']!='authored-format-carrier' or f['id'] in ['authored-32-le.elf','authored-32-be.elf','authored-64-le.elf','authored-64-be.elf','debuglink-extra-trailer.elf','nonzero-alignment-padding.elf','section-names-unavailable.elf','long-gnu-build-id-300.elf']:
   f['llvm_readelf']=command([LLVM/'llvm-readelf','--file-header','--section-headers','--notes','--hex-dump=.gnu_debuglink',f['path']])
 # Independent consistency assertions over actual source bytes, not product results.
 for f in fixtures:
  b=Path(f['path']).read_bytes();assert SHA(b)==f['sha256'];assert f'{zlib.crc32(b):08x}'==f['crc32_hex']
  if f['facts'].get('format','').startswith('elf'):
   for s in f['facts']['sections']:
    if s['body_hex'] is not None:assert SHA(bytes.fromhex(s['body_hex']))==s['sha256']
 for c in cases:
  if c['id'].startswith('producer-'):
   f=next(f for f in fixtures if f['id']==c['source']);cand=next(f for f in fixtures if f['id']==c['candidate']);assert c['comparison_facts']['crc_equal'] is True;assert c['comparison_facts']['single_build_id_equal'] is True;assert f['facts']['bits']==int(c['id'].split('-')[1]);assert f['facts']['byte_order']==('little' if c['id'].endswith('le') else 'big')
 receipt={'version':1,'scope':'Independent ELF separate debug linkage/explicit candidate facts','binary_directory':str(dest),'target_executed':False,'product_imported':False,'source_linked':False,'tool_versions':[command([LLVM/'clang','--version']),command([LLVM/'llvm-objcopy','--version']),command([LLVM/'llvm-readelf','--version'])],'sources':[{'path':str(source),'sha256':SHA(source.read_bytes()),'text':source.read_text()}],'compiler_commands':commands,'fixtures':fixtures,'cases':cases,'policy_pending_parent_confirmation':True,'claim_limits':['Authored carriers are byte-format controls, not linker-produced executables.','Real producer cases are original source-built ET_REL objects; no linking, loading, target execution or runtime recovery.','XZ bytes establish magic only, never stream validity or decompression.','CRC and build-ID comparisons establish declaration consistency, not collision-resistant authenticity or debug-file usability.','Candidate paths are explicit; source names must never cause implicit reads.']}
 (O/'fixture-oracles-draft-attempt02.json').write_text(json.dumps(receipt,indent=2,ensure_ascii=True)+'\n');print(json.dumps({'fixtures':len(fixtures),'cases':len(cases),'draft_receipt':str(O/'fixture-oracles-draft-attempt02.json'),'binary_directory':str(dest),'producer_cases':4}))

if __name__=='__main__':main()
