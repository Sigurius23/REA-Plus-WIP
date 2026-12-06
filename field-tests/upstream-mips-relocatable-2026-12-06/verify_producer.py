"""Independent compiler/carrier/attribute readback; no producer or REA imports.

This implementation reads byte offsets directly, rather than importing the
producer's struct-based ELF serializer/reader. It never invokes a provider,
executes target code or applies a relocation.
"""
from pathlib import Path
import hashlib,json,sys,zlib
OUT=Path(__file__).resolve().parent
RECEIPT=Path(sys.argv[1]) if len(sys.argv)>1 else OUT/('fixture-oracles.json' if (OUT/'fixture-oracles.json').exists() else 'fixture-oracles-draft.json')
sha=lambda data:hashlib.sha256(data).hexdigest()
receipt=json.loads(RECEIPT.read_text());scratch=Path(receipt['binary_directory'])


def elf(data):
 assert data[:4]==b'\x7fELF' and data[4]==1 and data[5] in (1,2)
 order='little' if data[5]==1 else 'big'
 def u16(p):return int.from_bytes(data[p:p+2],order)
 def u32(p):return int.from_bytes(data[p:p+4],order)
 assert len(data)>=52 and u16(18)==8 and u32(20)==1 and u16(40)==52
 shoff,shstride,shcount,names_index=u32(32),u16(46),u16(48),u16(50)
 phoff,phstride,phcount=u32(28),u16(42),u16(44)
 sections=[];programs=[];tables=[]
 for kind,offset,stride,count,width in [('section',shoff,shstride,shcount,40),('program',phoff,phstride,phcount,32)]:
  available=min(count,max(0,(len(data)-offset)//width)) if stride==width else 0
  tables.append({'kind':kind,'offset':offset,'entry_bytes':stride,'declared_entries':count,'available_complete_entries':available,'coverage':'complete' if available==count else 'partial'})
  for index in range(available):
   p=offset+index*stride
   if kind=='section':sections.append({'index':index,'header_offset':p,'name_offset':u32(p),'type':u32(p+4),'flags':u32(p+8),'address':u32(p+12),'offset':u32(p+16),'size':u32(p+20),'link':u32(p+24),'info':u32(p+28),'alignment':u32(p+32),'entsize':u32(p+36)})
   else:programs.append({'index':index,'header_offset':p,'type':u32(p),'offset':u32(p+4),'address':u32(p+8),'physical_address':u32(p+12),'size':u32(p+16),'memory_size':u32(p+20),'flags':u32(p+24),'alignment':u32(p+28)})
 if names_index<len(sections):
  names=data[sections[names_index]['offset']:sections[names_index]['offset']+sections[names_index]['size']]
  for section in sections:
   try:section['name']=names[section['name_offset']:names.index(0,section['name_offset'])].decode('utf8')
   except (ValueError,UnicodeDecodeError):section['name']=None
 return {'order':order,'elf_class':32,'byte_order':order,'elf_type':u16(16),'machine':u16(18),'identification':{'osAbi':data[7],'abiVersion':data[8]},'e_flags':u32(36),'entry_point':u32(24),'tables':tables,'section_headers':sections,'program_headers':programs}

def section_payload(data,s):return data[s['offset']:s['offset']+s['size']]

def symbols(data,header):
 sections=header['section_headers'];table=next(s for s in sections if s['type']==2);strings=section_payload(data,sections[table['link']]);result=[]
 assert table['entsize']==16 and table['size']%16==0
 order=header['order']
 for p in range(table['offset'],table['offset']+table['size'],16):
  name=int.from_bytes(data[p:p+4],order);value=int.from_bytes(data[p+4:p+8],order);size=int.from_bytes(data[p+8:p+12],order);info=data[p+12];other=data[p+13];index=int.from_bytes(data[p+14:p+16],order)
  result.append({'name_offset':name,'name':strings[name:strings.index(0,name)].decode('utf8'),'value':value,'size':size,'info':info,'other':other,'section_index':index})
 return result

def attributes(data,order):
 """Independent OAv1 GNU framing and exact tag/value byte readback."""
 result={'format_version':data[0] if data else None,'vendors':[],'interpretation':'complete-A-layout'}
 def fail(message):raise ValueError(message)
 def word(p,end):
  if p+4>end:fail('truncated32-bit length')
  return int.from_bytes(data[p:p+4],order)
 def uleb(p,end):
  start=p;value=0;shift=0
  while p<end:
   b=data[p];p+=1;value|=(b&127)<<shift
   if b<128:return p,value,data[start:p].hex()
   shift+=7
  fail('unterminated ULEB128')
 def ntbs(p,end):
  q=data.find(b'\0',p,end)
  if q<0:fail('unterminated NTBS')
  return q+1,data[p:q]
 if not data:return {**result,'interpretation':'malformed','error':'missing format byte'}
 if data[0]!=65:return {**result,'interpretation':'opaque-format','opaque_payload_hex':data[1:].hex()}
 p=1
 try:
  while p<len(data):
   start=p;length=word(p,len(data));end=start+length
   if length<5 or end>len(data):fail('vendor extent outside source')
   next_name,name=ntbs(p+4,end)
   vendor={'offset':start,'size':length,'name_hex':name.hex(),'name':name.decode('ascii') if all(b<128 for b in name) else None,'body_offset':next_name,'body_bytes':end-next_name,'subsections':[]}
   result['vendors'].append(vendor);p=next_name
   if name!=b'gnu':vendor['opaque_payload_hex']=data[p:end].hex();p=end;continue
   while p<end:
    scope_start=p;after_tag,scope_tag,scope_tag_hex=uleb(p,end);length=word(after_tag,end);scope_end=scope_start+length;body_start=after_tag+4
    if length<body_start-scope_start or scope_end>end:fail('scope extent outside vendor')
    scope={'offset':scope_start,'size':length,'tag':str(scope_tag),'tag_hex':scope_tag_hex,'body_offset':body_start,'body_bytes':scope_end-body_start,'attributes':[] if scope_tag==1 else None};vendor['subsections'].append(scope);p=body_start
    if scope_tag!=1:scope['opaque_payload_hex']=data[p:scope_end].hex();p=scope_end;continue
    while p<scope_end:
     start=p;p,tag,tag_hex=uleb(p,scope_end);value_offset=p;record={'offset':start,'tag':str(tag),'tag_hex':tag_hex,'value_offset':value_offset}
     if tag==32:
      integer_end,value,value_hex=uleb(p,scope_end);string_offset=integer_end;p,string_value=ntbs(integer_end,scope_end)
      record.update({'kind':'compatibility','value':str(value),'integer_hex':value_hex,'integer_end':integer_end,'string_offset':string_offset,'string_hex':string_value.hex(),'string_ascii':string_value.decode('ascii') if all(b<128 for b in string_value) else None})
     elif tag&1:
      p,value=ntbs(p,scope_end);record.update({'kind':'string','value_hex':value.hex(),'ascii':value.decode('ascii') if all(b<128 for b in value) else None})
     else:
      p,value,value_hex=uleb(p,scope_end);record.update({'kind':'integer','value':str(value),'value_hex':value_hex})
     record['end']=p;record['size']=p-start;scope['attributes'].append(record)
    p=scope_end
   p=end
 except (ValueError,IndexError) as error:result.update({'interpretation':'malformed','error':str(error),'examined_position':p})
 return result

for source in receipt['sources']:
 data=(OUT/source['path']).read_bytes();assert len(data)==source['bytes'] and sha(data)==source['sha256'],source['path']
 assert data.decode('utf8')==source['utf8']
assert receipt['target_executed'] is False and receipt['source_linked_executables'] is False and receipt['gnu_attributes_compiler_emitted'] is False
variants={row['id']:row for row in receipt['producer_variants']};# Read relocation entries directly; deliberately do not import the producer.
def rels(data,h):
 result=[];ss=h['section_headers'];syms=symbols(data,h);order=h['order']
 for table in ss:
  if table['type']!=9:continue
  assert table['entsize']==8 and table['size']%8==0
  target=ss[table['info']]
  for index,p in enumerate(range(table['offset'],table['offset']+table['size'],8)):
   off=int.from_bytes(data[p:p+4],order);info=int.from_bytes(data[p+4:p+8],order);kind=info&255;symbol=info>>8;site=target['offset']+off;word=int.from_bytes(data[site:site+4],order)
   assert off+4<=target['size'] and target['type']!=8 and symbol<len(syms)
   result.append({'entry_file_offset':p,'entry_index':index,'relocation_section':table['name'],'target_section_index':table['info'],'offset':off,'type':kind,'symbol_index':symbol,'symbol_name':syms[symbol]['name'],'site_file_offset':site,'site_hex':data[site:site+4].hex(),'site_word':word,'target_allocated':bool(target['flags']&2)})
 return result
variants={v['id']:v for v in receipt['producer_variants']};producer_checks=[]
for v in variants.values():
 b=bytes.fromhex(v['original_object']['hex']);assert sha(b)==v['original_object']['sha256'] and len(b)==v['original_object']['bytes'];assert Path(scratch/v['filename']).read_bytes()==b
 h=elf(b);assert h['elf_type']==1 and h['e_flags']==0x70001001 and h['identification']=={'osAbi':0,'abiVersion':0}
 syms=[{'index':i,**s} for i,s in enumerate(symbols(b,h))];assert syms==v['symbols']
 rr=rels(b,h);assert len(rr)==len(v['relocations'])
 for a,e in zip(rr,v['relocations']):
  for key,value in a.items():assert e[key]==value,(v['id'],key)
  assert e['type_name'] in v['readelf']['stdout']['text'],(v['id'],e['type_name'])
 pending={};resolved={};pairs=[]
 for i,r in enumerate(rr):
  key=(r['relocation_section'],r['symbol_index']);word=r['site_word']
  if r['type']==5:pending.setdefault(key,[]).append((i,r))
  if r['type']!=6:continue
  highs=pending.pop(key,None)
  if highs:resolved[key]=highs
  else:highs=resolved.get(key,[])
  for hi,high in highs:
   lo=word&65535;lo=lo-65536 if lo&32768 else lo;addend=((high['site_word']&65535)<<16)+lo;addend=(addend+2**31)%2**32-2**31
   pairs.append({'high_relocation_id':hi,'low_relocation_id':i,'symbol_index':r['symbol_index'],'combined_in_place_addend_signed32':addend})
 assert not pending and pairs==v['hi_lo_pairs']
 for f in v['functions']:
  symbol=next(s for s in syms if s['name']==f['name']);s=h['section_headers'][symbol['section_index']];raw=b[s['offset']+symbol['value']:s['offset']+symbol['value']+symbol['size']]
  assert f['file_offset']==s['offset']+symbol['value'] and f['section_offset']==symbol['value'] and f['size']==symbol['size'] and raw.hex()==f['hex']
  assert f['name'] in v['objdump']['stdout']['text'] and f['instruction_count']==len(raw)//4
 producer_checks.append({'variant':v['id'],'original_compiler_object_sha256':sha(b),'source_symbols':len(syms),'relocations':len(rr),'paired_high_low_relations':len(pairs),'linked_or_executed':False})
records=[];function_slices=0;gnu_count=0;relocation_count=0
for f in receipt['fixtures']:
 data=Path(scratch/f['filename']).read_bytes();assert len(data)==f['bytes'] and sha(data)==f['sha256'] and data.hex()==f['hex'];h=elf(data)
 for key in ['elf_class','byte_order','elf_type','machine','identification','e_flags','entry_point','program_headers','section_headers','tables']:assert h[key]==f[key],(f['id'],key)
 v=variants[f['source_variant']];base=bytes.fromhex(v['original_object']['hex'])
 if f['baseline_is_direct_compiler_object']:assert data==base
 for fn in f['functions']:
  code=data[fn['file_offset']:fn['file_offset']+fn['size']];assert code.hex()==fn['hex'] and code==base[fn['file_offset']:fn['file_offset']+fn['size']];function_slices+=1
 if 'relocation_mutation' in f:
  mutation=f['relocation_mutation'];pos=mutation['entry_file_offset'];info=int.from_bytes(data[pos+4:pos+8],h['order']);assert info&255==mutation['replacement_type'] and info>>8==mutation['symbol_index'];assert data[:pos+4]==base[:pos+4] and data[pos+8:]==base[pos+8:]
 if not any(t['coverage']=='partial' for t in h['tables']):relocation_count+=len(rels(data,h))
 attrs=[]
 for s in f['sources']:
  raw=data[s['offset']:s['offset']+s['declared_bytes']];assert raw.hex()==s['hex'] and sha(raw)==s['sha256'];gnu_count+=1
  attrs.append({**s,'attributes':attributes(raw,h['order'])})
 records.append({'fixture':f['id'],'sha256':sha(data),'sources':attrs,'function_slices':len(f['functions']),'all_source_code_bytes_equal_compiler':True})
for s in receipt['sources']:
 b=Path(OUT/s['path']).read_bytes();assert len(b)==s['bytes'] and sha(b)==s['sha256'] and b.decode()==s['utf8']
report={'status':'passed','receipt_sha256':sha(RECEIPT.read_bytes()),'fixture_files':len(records),'function_slice_readbacks':function_slices,'gnu_sources':gnu_count,'relocation_readbacks':relocation_count,'producer_variants':producer_checks,'records':records,'target_executed':False,'provider_invoked':False,'scope':'Independent byte-offset, symbol, REL in-place addend and exact compiler-code readback; no engine placement or applied-relocation claims'}
(OUT/'producer-readback.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({k:v for k,v in report.items() if k not in ['records','producer_variants']}))
