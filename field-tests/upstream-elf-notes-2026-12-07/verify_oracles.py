"""Independent direct-offset ELF reader; no producer/product/upstream imports."""
from __future__ import annotations
import hashlib,json,sys
from pathlib import Path
OUT=Path(__file__).resolve().parent
SHA=lambda b:hashlib.sha256(b).hexdigest()

def read_elf(data):
 if len(data)<16 or data[:4]!=bytes([127,69,76,70]) or data[4] not in(1,2) or data[5] not in(1,2):return {'parse_status':'invalid-ident'}
 bits=32 if data[4]==1 else 64;order='little' if data[5]==1 else'big';wide=bits==64
 def integer(at,width):return int.from_bytes(data[at:at+width],order)
 eh=64 if wide else 52;pw=56 if wide else 32;sw=64 if wide else 40
 if len(data)<eh:return {'parse_status':'truncated-header'}
 po=integer(32 if wide else 28,8 if wide else 4);so=integer(40 if wide else 32,8 if wide else 4)
 ps=integer(54 if wide else 42,2);ss=integer(58 if wide else 46,2)
 rawp=integer(56 if wide else 44,2);raws=integer(60 if wide else 48,2);rawn=integer(62 if wide else 50,2)
 pc,sc,ni=rawp,raws,rawn
 if so and ss>=sw and so+sw<=len(data):
  if raws==0:sc=integer(so+(32 if wide else 20),8 if wide else 4)
  if rawn==65535:ni=integer(so+(40 if wide else 24),4)
  if rawp==65535:pc=integer(so+(44 if wide else 28),4)
 headers=[];tables=[];notes=[];issues=[]
 for kind,start,stride,count,width in [('program',po,ps,pc,pw),('section',so,ss,sc,sw)]:
  if stride<width or count>100000 or start>len(data) or count>(len(data)-start)//max(1,stride):issues.append('table-bounds');continue
  for index in range(count):
   at=start+stride*index;typ=integer(at if kind=='program' else at+4,4)
   if kind=='program':
    flags=integer(at+(4 if wide else 24),4);offset=integer(at+(8 if wide else 4),8 if wide else 4);size=integer(at+(32 if wide else 16),8 if wide else 4);alignment=integer(at+(48 if wide else 28),8 if wide else 4)
    row={'kind':kind,'index':index,'header_offset':at,'type':typ,'offset':offset,'size':size,'declared_alignment':alignment,'flags':flags}
   else:
    flags=integer(at+8,8 if wide else 4);offset=integer(at+(24 if wide else 16),8 if wide else 4);size=integer(at+(32 if wide else 20),8 if wide else 4);alignment=integer(at+(48 if wide else 32),8 if wide else 4)
    row={'kind':kind,'index':index,'header_offset':at,'name_offset':integer(at,4),'type':typ,'offset':offset,'size':size,'declared_alignment':alignment,'flags':flags}
   headers.append(row)
   if typ==(4 if kind=='program' else 7):tables.append(row)
 for table in tables:
  start,length=table['offset'],table['size'];pad=8 if table['declared_alignment']==8 else 4
  if table['kind']=='section' and table['flags']&2048:issues.append('compressed');continue
  if start>len(data) or length>len(data)-start:issues.append('range');continue
  cursor=start;end=start+length
  while end-cursor>=12:
   namesz=integer(cursor,4);descsz=integer(cursor+4,4);typ=integer(cursor+8,4)
   desc_rel=(12+namesz+pad-1)&~(pad-1);extent=(desc_rel+descsz+pad-1)&~(pad-1)
   if extent>end-cursor:issues.append('note-bounds');break
   raw_owner=data[cursor+12:cursor+12+namesz];desc=data[cursor+desc_rel:cursor+desc_rel+descsz]
   display=raw_owner.partition(b'\x00')[0].decode('latin1');vendor={b'GNU\0':'GNU',b'CORE\0':'CORE',b'Android\0':'Android'}.get(raw_owner)
   notes.append({'index':len(notes),'table_kind':table['kind'],'table_index':table['index'],'location':{'offset':cursor,'bytes':extent},'namesz':namesz,'descsz':descsz,'type':typ,'owner':display,'owner_bytes_hex':raw_owner.hex(),'canonical_vendor':vendor,'descriptor':{'offset':cursor+desc_rel,'bytes':len(desc),'hex':desc.hex(),'sha256':SHA(desc)}})
   cursor+=extent
  if any(data[cursor:end]):issues.append('tail')
 return {'parse_status':'complete' if not issues else'qualified-or-malformed-control','bits':bits,'byte_order':order,'machine':integer(18,2),'elf_type':integer(16,2),'header_version':integer(20,4),'identification':{'osAbi':data[7],'abiVersion':data[8]},'e_flags':integer(48 if wide else 36,4),'header_size':integer(52 if wide else 40,2),'program_offset':po,'program_width':ps,'program_count':pc,'raw_program_count':rawp,'section_offset':so,'section_width':ss,'section_count':sc,'raw_section_count':raws,'section_name_index':ni,'raw_section_name_index':rawn,'headers':headers,'tables':tables,'entries':notes}

def decoded_fields(entry,header):
 raw=bytes.fromhex(entry['descriptor']['hex']);order=header['byte_order'];wide=header['bits']==64;size=8 if wide else 4
 def u(at,width=4):return int.from_bytes(raw[at:at+width],order)
 def i(at):return int.from_bytes(raw[at:at+4],order,signed=True)
 result={'gnu':None,'core':None,'android':None,'descriptor_preview_hex':raw.hex() if len(raw)<=64 else None}
 vendor=entry['canonical_vendor'];typ=entry['type']
 if vendor=='GNU':
  gnu={'build_id_hex':None,'abi_tag':None,'gold_version':None}
  if typ==3 and raw:gnu['build_id_hex']=raw.hex()
  if typ==1 and len(raw)==16:gnu['abi_tag']={'os':u(0),'os_name':{0:'linux',1:'hurd',2:'solaris',3:'freebsd',4:'netbsd',5:'syllable',6:'nacl'}.get(u(0)),'major':u(4),'minor':u(8),'subminor':u(12)}
  if typ==4:gnu['gold_version']=raw.rstrip(b'\0').decode('latin1')
  result['gnu']=gnu
 if vendor=='Android' and typ==1:
  if len(raw)==4:result['android']={'android_api':u(0),'ndk_version':None,'ndk_build_number':None}
  elif len(raw)>=132:
   slots=[raw[4:68],raw[68:132]];texts=[]
   for slot in slots:
    at=slot.find(b'\0')
    if at<0 or any(slot[at+1:]):break
    texts.append(slot[:at].decode('latin1'))
   if len(texts)==2:result['android']={'android_api':u(0),'ndk_version':texts[0],'ndk_build_number':texts[1]}
 qualified=header['identification']['osAbi'] in(0,3) and header['identification']['abiVersion']==0 and order=='little' and ((wide and header['machine']==62) or(not wide and header['machine']==3))
 if vendor=='CORE' and qualified:
  core={'prpsinfo':None,'siginfo':None,'file':None,'auxv':None}
  if typ==3 and len(raw)>=(136 if wide else 124):
   base=24 if wide else 12;name=40 if wide else 28;args=56 if wide else 44
   core['prpsinfo']={'state':raw[0],'pid':i(base),'ppid':i(base+4),'pgrp':i(base+8),'sid':i(base+12),'uid':u(16 if wide else 8,4 if wide else 2),'gid':u(20 if wide else 10,4 if wide else 2),'filename':raw[name:name+16].split(b'\0',1)[0].decode('latin1'),'psargs':raw[args:args+80].split(b'\0',1)[0].decode('latin1')}
  elif typ==0x53494749 and len(raw)>=12:core['siginfo']={'signo':i(0),'errno':i(4),'code':i(8)}
  elif typ==6 and len(raw)>=size*2 and len(raw)%(size*2)==0:
   values=[];terminated=False
   for at in range(0,len(raw),2*size):
    tag=u(at,size);value=u(at+size,size)
    if tag>0xffffffff:break
    if tag==0:
     terminated=not any(raw[at+2*size:]);break
    values.append({'type':tag,'type_name':{6:'AT_PAGESZ',9:'AT_ENTRY'}.get(tag),'value':hex(value)})
   if terminated:core['auxv']=values
  elif typ==0x46494c45 and len(raw)>=2*size:
   count,page=u(0,size),u(size,size);offset=2*size+count*3*size
   if count<=0xffffffff and 0<page<=0xffffffff and offset<=len(raw):
    paths=raw[offset:].split(b'\0');values=[]
    if len(paths)>=count+1 and not any(b for tail in paths[count:] for b in tail):
     for index in range(count):
      at=2*size+index*3*size;path=paths[index]
      values.append({'start_address':hex(u(at,size)),'end_address':hex(u(at+size,size)),'file_offset_pages':hex(u(at+2*size,size)),'path':path.decode('latin1'),'path_hex':path.hex()})
     core['file']={'count':count,'page_size':page,'mappings':values}
  if any(value is not None for value in core.values()):result['core']=core
 return result

def main():
 path=Path(sys.argv[1]) if len(sys.argv)>1 else OUT/('fixture-oracles.json' if (OUT/'fixture-oracles.json').exists() else'fixture-oracles-draft.json')
 receipt=json.loads(path.read_text());records=[];total_entries=0;aliases=0
 for source in receipt['sources']:
  p=OUT/source['path'];data=p.read_bytes();assert SHA(data)==source['sha256'] and len(data)==source['bytes'] and data.decode()==source['utf8']
 for f in receipt['fixtures']:
  data=Path(f['path']).read_bytes();assert len(data)==f['bytes'] and SHA(data)==f['sha256'] and data.hex()==f['hex']
  independent=read_elf(data);expected=f['facts']
  for key in independent:assert independent[key]==expected[key],(f['id'],key)
  typed=[{'source_index':e['index'],**decoded_fields(e,independent)} for e in independent.get('entries',[])]
  total_entries+=len(typed)
  seen=set()
  for e in independent.get('entries',[]):
   key=(e['location']['offset'],e['location']['bytes'])
   aliases+=key in seen;seen.add(key)
  if f['origin']=='original-clang-object':
   assert f['llvm_readelf']['exit_code']==0
   notes=independent['entries'];assert len(notes)==2 and all(e['canonical_vendor']=='GNU' for e in notes)
   assert notes[0]['descriptor']['hex']=='0123456789abcdef1032547698badcfe55aa00ff'
   assert typed[1]['gnu']['abi_tag']=={'os':0,'os_name':'linux','major':6,'minor':8,'subminor':1}
  provenance=None
  if 'bits' in independent:
   identity=independent['identification'];qualified=identity['osAbi'] in(0,3) and identity['abiVersion']==0 and independent['byte_order']=='little' and ((independent['bits']==32 and independent['machine']==3) or(independent['bits']==64 and independent['machine']==62))
   provenance={'identification':{'os_abi':identity['osAbi'],'abi_version':identity['abiVersion']},'core_abi':{'profile':('linux-i386' if independent['bits']==32 else'linux-x86_64') if qualified else None,'basis':('declared-linux' if identity['osAbi']==3 else'assumed-linux-sysv') if qualified else'unqualified'}}
  table_names=[]
  if 'bits' in independent:
   names_header=next((h for h in independent['headers'] if h['kind']=='section' and h['index']==independent['section_name_index'] and h['type']==3),None)
   names=(data[names_header['offset']:names_header['offset']+names_header['size']] if names_header is not None and not names_header['flags']&2048 else None)
   for table in independent['tables']:
    name=None
    if table['kind']=='section' and names is not None:
     start=table['name_offset'];end=names.find(b'\0',start)
     if 0<=start<len(names) and end>=start:name=names[start:end].decode('latin1')
    table_names.append({'kind':table['kind'],'index':table['index'],'name':name})
  records.append({'fixture':f['id'],'sha256':f['sha256'],'entries':independent.get('entries',[]),'typed_fields':typed,'expected_provenance':provenance,'table_names':table_names})
 report={'status':'passed','receipt_path':str(path),'receipt_sha256':SHA(path.read_bytes()),'fixture_files':len(records),'source_entry_occurrences':total_entries,'repeated_physical_alias_occurrences':aliases,'original_compiler_objects':sum(f['origin']=='original-clang-object' for f in receipt['fixtures']),'records':records,'product_modules_imported':False,'target_executed':False}
 (OUT/'oracle-readback.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({k:v for k,v in report.items() if k!='records'}))

if __name__=='__main__':main()
