"""Independent compiler/carrier/attribute/DWARF readback; no producer or REA imports.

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
 return {'order':order,'elf_class':32,'byte_order':order,'elf_type':u16(16),'machine':u16(18),'e_flags':u32(36),'entry_point':u32(24),'tables':tables,'section_headers':sections,'program_headers':programs}

def section_payload(data,s):return data[s['offset']:s['offset']+s['size']]

def symbols(data,header):
 sections=header['section_headers'];table=next(s for s in sections if s['type']==2);strings=section_payload(data,sections[table['link']]);result=[]
 assert table['entsize']==16 and table['size']%16==0
 order=header['order']
 for p in range(table['offset'],table['offset']+table['size'],16):
  name=int.from_bytes(data[p:p+4],order);value=int.from_bytes(data[p+4:p+8],order);size=int.from_bytes(data[p+8:p+12],order);info=data[p+12];other=data[p+13];index=int.from_bytes(data[p+14:p+16],order)
  result.append({'name':strings[name:strings.index(0,name)].decode('utf8'),'value':value,'size':size,'info':info,'other':other,'section_index':index})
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

def dwarf(data,header,functions):
 """Independent narrow DWARF4 reader; no producer serializer is imported."""
 sections={s.get('name'):s for s in header['section_headers']}
 if '.debug_info' not in sections:
  assert '.debug_abbrev' not in sections
  return None
 abbreviation=section_payload(data,sections['.debug_abbrev']);info=section_payload(data,sections['.debug_info']);order=header['order']
 def leb(raw,p):
  value=0;shift=0
  while True:
   b=raw[p];p+=1;value|=(b&127)<<shift
   if b<128:return value,p
   shift+=7
 definitions={};p=0;all_attributes=[]
 while True:
  code,p=leb(abbreviation,p)
  if code==0:break
  tag,p=leb(abbreviation,p);children=abbreviation[p];p+=1;attrs=[]
  while True:
   attr,p=leb(abbreviation,p);form,p=leb(abbreviation,p)
   if (attr,form)==(0,0):break
   assert attr and form;attrs.append((attr,form));all_attributes.append(attr)
  definitions[code]=(tag,children,attrs)
 assert p==len(abbreviation)
 # Parameter/storage assignment must remain the consumer's decision.
 forbidden={0x02,0x40,0x36,0x4a,0x4b,0x4c,0x50,0x6e,0x7e}
 assert not forbidden.intersection(all_attributes),(forbidden.intersection(all_attributes))
 length=int.from_bytes(info[:4],order);assert length+4==len(info)
 assert int.from_bytes(info[4:6],order)==4 and info[6:10]==bytes(4) and info[10]==4
 p=11;nodes={};roots=[];parents=[]
 while p<len(info):
  start=p;code,p=leb(info,p)
  if not code:
   assert parents;parents.pop();continue
  tag,children,attrs=definitions[code];node={'offset':start,'tag':tag,'attributes':{},'children':[]}
  for attr,form in attrs:
   if form==8:
    q=info.index(0,p);value=info[p:q].decode('utf8');p=q+1
   elif form==0x19:value=True
   else:
    width={1:4,5:2,6:4,0x0b:1,0x13:4}[form];value=int.from_bytes(info[p:p+width],order);p+=width
   node['attributes'][attr]=value
  if parents:parents[-1]['children'].append(node)
  else:roots.append(node)
  nodes[start]=node
  if children:parents.append(node)
 assert not parents and len(roots)==1 and roots[0]['tag']==0x11
 def typename(reference):
  node=nodes[reference];attrs=node['attributes']
  if node['tag']==0x24:
   expected={'int':(4,5),'float':(4,4),'double':(8,4),'u64':(8,7)}
   assert (attrs[0x0b],attrs[0x3e])==expected[attrs[3]]
   return attrs[3]
  assert node['tag']==0x0f and attrs[0x0b]==4
  return typename(attrs[0x49])+'*'
 subprograms=[node for node in nodes.values() if node['tag']==0x2e]
 expected={f['name']:f for f in functions};readback=[]
 for node in subprograms:
  attrs=node['attributes'];function=expected.pop(attrs[3]);signature=function['source_signature']
  assert attrs[0x11]==function['address'] and attrs[0x12]==function['size']
  assert attrs[0x3f] is True and attrs[0x27] is True
  parameters=[]
  for param in node['children']:
   assert param['tag']==5
   a=param['attributes'];parameters.append({'name':a[3],'type':typename(a[0x49])})
  assert parameters==signature['parameters'] and typename(attrs[0x49])==signature['return_type']
  readback.append({'name':attrs[3],'address':attrs[0x11],'size':attrs[0x12],'return_type':typename(attrs[0x49]),'parameters':parameters})
 assert not expected
 return {'version':4,'subprograms':readback,'formal_parameter_count':sum(len(f['parameters']) for f in readback),'attribute_codes':sorted(set(all_attributes)),'parameter_locations_authored':False,'calling_convention_override_authored':False}


for source in receipt['sources']:
 data=(OUT/source['path']).read_bytes();assert len(data)==source['bytes'] and sha(data)==source['sha256'],source['path']
 assert data.decode('utf8')==source['utf8']
assert receipt['target_executed'] is False and receipt['source_linked_executables'] is False and receipt['gnu_attributes_compiler_emitted'] is False
variants={row['id']:row for row in receipt['producer_variants']};producer_checks=[]
for ident,row in variants.items():
 before=bytes.fromhex(row['original_object']['hex']);after=bytes.fromhex(row['carrier_input_object']['hex']);assert sha(before)==row['original_object']['sha256'] and sha(after)==row['carrier_input_object']['sha256']
 assert (scratch/(ident+'-original.o')).read_bytes()==before and (scratch/(ident+'-carrier-input.o')).read_bytes()==after
 original,assembled=elf(before),elf(after);a={s['name']:s for s in original['section_headers']};b={s['name']:s for s in assembled['section_headers']}
 assert original['e_flags']==assembled['e_flags']==row['flags']
 assert section_payload(before,a['.text'])==section_payload(after,b['.text'])
 relocs=[s for s in assembled['section_headers'] if s['type'] in (4,9) and s['size']];assert relocs==[]
 for s in original['section_headers']:
  if s['type'] in (4,9) and s['size']:assert original['section_headers'][s['info']]['name']=='.pdr'
 combined=(row['compiler_assembly']+'\n'+(OUT/'caller.S').read_text()).splitlines();removed={r['line']:r['text'] for r in row['removed_metadata_directives']}
 assert all(combined[index-1]==line and line.strip().split()[0] in ('.ent','.end') for index,line in removed.items())
 expected='\n'.join(line for index,line in enumerate(combined,1) if index not in removed)+'\n';assert row['assembled_source']==expected
 assert (scratch/(ident+'-carrier-input.s')).read_text()==expected
 producer_checks.append({'variant':ident,'exact_c_text_before_after_equal':True,'carrier_input_relocations':0,'source_header_flags_equal':True,'omitted_only_ent_end_metadata_directives':len(removed)})

debug_probes=[]
for probe in receipt['supplemental_compiler_debug_objects']:
 data=(scratch/probe['filename']).read_bytes();assert len(data)==probe['bytes'] and sha(data)==probe['sha256'] and data.hex()==probe['hex']
 facts=elf(data);relocations=[s for s in facts['section_headers'] if s['type'] in (4,9) and s['size']]
 assert any(facts['section_headers'][s['info']]['name']=='.debug_info' for s in relocations)
 debug_probes.append({'variant':probe['variant'],'sha256':probe['sha256'],'compiler_debug_relocations_present':True,'provider_input':False})

records=[];function_readbacks=0;gnu_sources=0;attribute_records=0;typed_controls=0
for fixture in receipt['fixtures']:
 data=(scratch/fixture['filename']).read_bytes();assert len(data)==fixture['bytes'] and sha(data)==fixture['sha256'] and data.hex()==fixture['hex'],fixture['id']
 facts=elf(data)
 for key in ['elf_class','byte_order','elf_type','machine','e_flags','entry_point','program_headers','section_headers','tables']:assert facts[key]==fixture[key],(fixture['id'],key)
 variant=variants[fixture['source_variant']];objdata=bytes.fromhex(variant['carrier_input_object']['hex']);obj=elf(objdata);obj_sections=obj['section_headers'];obj_symbols={s['name']:s for s in symbols(objdata,obj)}
 for function in fixture['functions']:
  symbol=obj_symbols[function['name']];source_section=obj_sections[symbol['section_index']];code=section_payload(objdata,source_section)[symbol['value']:symbol['value']+symbol['size']]
  assert data[function['file_offset']:function['file_offset']+function['size']]==code==bytes.fromhex(function['hex'])
  assert function['size']==symbol['size'] and function['instruction_sizes']==[4]*(function['size']//4) and function['instruction_count']==function['size']//4
  assert function['address']-function['file_offset']==0x10000
  if function['name'] in ('return42','add3'):
   words=[int.from_bytes(code[p:p+4],facts['order']) for p in range(0,len(code),4)];imm=42 if function['name']=='return42' else 3;rs=0 if function['name']=='return42' else 4
   assert any(w>>26==9 and (w>>21&31)==rs and (w>>16&31)==2 and (w&65535)==imm for w in words)
  function_readbacks+=1
 call=fixture['direct_call'];raw=data[call['source_address']-0x10000:call['source_address']-0x10000+4];word=int.from_bytes(raw,facts['order']);assert word>>26==1 and word>>21&31==0 and word>>16&31==17
 delta=word&65535;delta-=65536 if delta&32768 else 0
 assert call['source_address']+4+delta*4==call['target_address'] and call['source_address']+8==call['return_address']
 assert call['delay_slot_address']==call['source_address']+4 and data[call['delay_slot_address']-0x10000:call['delay_slot_address']-0x10000+4]==bytes(4)
 source_records=[]
 expected_gnu={(s['origin']['kind'],s['origin']['index']):s for s in fixture['sources']}
 for section in facts['section_headers']:
  if section['type']!=0x6ffffff5:continue
  source=expected_gnu.pop(('section',section['index']));payload=section_payload(data,section)
  assert source['offset']==section['offset'] and source['declared_bytes']==section['size'] and source['available_bytes']==len(payload)
  assert source['hex']==payload.hex() and source['sha256']==sha(payload) and source['flags']==section['flags'] and source['complete']==(len(payload)==section['size'])
  if source['compressed']:
   assert source['complete'] and section['flags']&0x800
   compression_type=int.from_bytes(payload[:4],facts['order']);decoded_size=int.from_bytes(payload[4:8],facts['order']);alignment=int.from_bytes(payload[8:12],facts['order']);decoded=zlib.decompress(payload[12:]);assert compression_type==1 and len(decoded)==decoded_size and alignment==1
   interpretation={'interpretation':'elf-zlib-compressed','compression_type':compression_type,'uncompressed_bytes':decoded_size,'uncompressed_sha256':sha(decoded),'uncompressed_hex':decoded.hex(),'decoded_attributes':attributes(decoded,facts['order'])}
  elif not source['complete']:interpretation={'interpretation':'truncated-source','format_version':payload[0] if payload else None}
  else:interpretation=attributes(payload,facts['order'])
  source_records.append({**source,'attributes':interpretation});gnu_sources+=1
  for vendor in interpretation.get('vendors',[]):
   for scope in vendor['subsections']:
    if scope['attributes'] is not None:attribute_records+=len(scope['attributes'])
 assert not expected_gnu
 expected_abi={(s['origin']['kind'],s['origin']['index']):s for s in fixture['abi_sources']}
 for kind,table in [('section',facts['section_headers']),('program',facts['program_headers'])]:
  for entry in table:
   if entry['type']!=(0x7000002a if kind=='section' else 0x70000003):continue
   source=expected_abi.pop((kind,entry['index']));payload=section_payload(data,entry);assert source['hex']==payload.hex() and source['sha256']==sha(payload) and source['available_bytes']==len(payload)
   values={'version':int.from_bytes(payload[:2],facts['order']),'isa_level':payload[2],'isa_revision':payload[3],'gpr_size':payload[4],'cpr1_size':payload[5],'cpr2_size':payload[6],'fp_abi':payload[7]}
   for p,key in [(8,'isa_extension'),(12,'ases'),(16,'flags1'),(20,'flags2')]:values[key]=int.from_bytes(payload[p:p+4],facts['order'])
   assert values==source['values']
 assert not expected_abi
 typed=dwarf(data,facts,fixture['functions']);assert (typed is not None)==fixture['authored_dwarf_types'];typed_controls+=typed is not None
 if typed:
  output=fixture['llvm_debug_info']['stdout']['text'];assert 'DW_TAG_subprogram' in output and 'DW_TAG_formal_parameter' in output and 'DW_AT_location' not in output and 'DW_AT_frame_base' not in output and 'DW_AT_calling_convention' not in output
 records.append({'fixture':fixture['id'],'sha256':fixture['sha256'],'table_coverage':fixture['tables'],'sources':source_records,'function_slice_readbacks':len(fixture['functions']),'direct_branch_and_delay_slot_verified':True,'authored_dwarf_readback':typed})
report={'status':'passed','receipt_path':str(RECEIPT),'receipt_sha256':sha(RECEIPT.read_bytes()),'fixture_files':len(records),'binary_bytes':sum(f['bytes'] for f in receipt['fixtures']),'function_slice_readbacks':function_readbacks,'gnu_sources':gnu_sources,'parsed_attribute_records':attribute_records,'typed_controls':typed_controls,'supplemental_compiler_debug_objects':debug_probes,'producer_variants':producer_checks,'records':records,'target_executed':False,'provider_invoked':False,'scope':'Independent byte/compiler/attribute/DWARF readback only; not production parser, provider or original application recovery'}
(OUT/'producer-readback.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps({key:value for key,value in report.items() if key not in ('records','producer_variants')}))
