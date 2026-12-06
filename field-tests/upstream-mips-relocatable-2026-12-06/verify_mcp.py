"""Independent comparisons against compiler/byte readers; no REA+ imports."""
from pathlib import Path
import hashlib,json,re,sys
OUT=Path(__file__).resolve().parent;PLAN=Path(sys.argv[1]) if len(sys.argv)>1 else OUT/'matrix-attempt01.plan.json'
read=lambda p:json.loads(p.read_text());sha=lambda b:hashlib.sha256(b).hexdigest()
plan=read(PLAN);receipt=Path(plan['oracle_receipt']);assert sha(receipt.read_bytes())==plan['oracle_receipt_sha256']
j=read(receipt);fixtures={f['id']:f for f in j['fixtures']};producer=read(OUT/'producer-readback.json');assert producer['receipt_sha256']==plan['oracle_receipt_sha256'];facts={r['fixture']:r for r in producer['records']}
dest=Path(plan['output_dir']);summary=read(dest/'summary.json');assert summary['status']=='completed';lineage=summary['verifier_run']['process_lineage'];assert lineage['status']=='verified' and lineage['descendants']==[]
calls=read(dest/'invocations.json');assert len(calls)==len(plan['steps']);checks=[];semantics=[];inference_limits=[]
def verify_attributes(a,f):
 assert a['representation']['capacityBytes']==10485760 and 0<=a['representation']['retainedChargeBytes']<=10485760
 by_kind={t['kind']:t for t in a['tables']}
 for t in f['tables']:
  actual=by_kind[t['kind']];framing=40 if t['kind']=='section' else 32
  assert (actual['fileOffset'],actual['entryBytes'],actual['declared'],actual['examined'])==(t['offset'],framing,t['declared_entries'],t['available_complete_entries']),(f['id'],t,actual)
 if any(t['coverage']=='partial' for t in f['tables']):assert a['status']=='partial' and a['limitations']
 expected=facts[f['id']]['sources'];assert len(a['sources'])==len(expected),(f['id'],'sourcecount')
 for actual,e in zip(a['sources'],expected):
  offset=e['offset'];data=bytes.fromhex(e['hex'])
  assert (actual['origin']['kind'],actual['origin']['index'])==(e['origin']['kind'],e['origin']['index'])
  assert (actual['fileOffset'],actual['size'],actual['sourceBytes'],actual['sha256'],actual['sectionFlags'])==(offset,e['declared_bytes'],e['available_bytes'],e['sha256'],str(e['flags'])),f['id']
  if e['complete']:assert actual['capture']=={'kind':'complete','rawHex':e['hex']}
  else:
   assert actual['capture']['kind']=='source-range' and actual['parseStatus']=='partial' and actual['issues'];continue
  if e['compressed']:
   assert actual['parseStatus']=='partial' and actual['formatVersion'] is None and actual['vendors']==[] and any(i['kind']=='unqualified' and 'SHF_COMPRESSED' in i['reason'] for i in actual['issues']);continue
  layout=e['attributes']
  if layout['interpretation']=='malformed':
   assert actual['parseStatus']=='partial' and any(i['kind']=='malformed' for i in actual['issues']),f['id'];continue
  assert actual['formatVersion']==layout['format_version']
  if layout['interpretation']!='complete-A-layout':assert actual['issues'];continue
  assert len(actual['vendors'])==len(layout['vendors'])
  for vendor,ev in zip(actual['vendors'],layout['vendors']):
   assert (vendor['fileOffset'],vendor['byteLength'],vendor['name']['bytesHex'],vendor['bodyFileOffset'],vendor['bodyByteLength'])==(offset+ev['offset'],ev['size'],ev['name_hex'],offset+ev['body_offset'],ev['body_bytes'])
   if ev['name']!='gnu':
    assert vendor['subsections']==[]
    assert data[ev['body_offset']:ev['body_offset']+ev['body_bytes']].hex()==ev['opaque_payload_hex'];continue
   assert len(vendor['subsections'])==len(ev['subsections'])
   for scope,es in zip(vendor['subsections'],ev['subsections']):
    assert (scope['fileOffset'],scope['byteLength'],scope['tag']['unsignedDecimal'],scope['tag']['bytesHex'],scope['bodyFileOffset'],scope['bodyByteLength'])==(offset+es['offset'],es['size'],es['tag'],es['tag_hex'],offset+es['body_offset'],es['body_bytes'])
    if es['tag']!='1':
     assert scope['attributes'] is None
     assert data[es['body_offset']:es['body_offset']+es['body_bytes']].hex()==es['opaque_payload_hex'];continue
    assert len(scope['attributes'])==len(es['attributes'])
    for attr,ea in zip(scope['attributes'],es['attributes']):
     tag=int(ea['tag']);assert attr['mandatory'] is None
     assert (attr['fileOffset'],attr['byteLength'],attr['tag']['bytesHex'],attr['tag']['unsignedDecimal'])==(offset+ea['offset'],ea['end']-ea['offset'],ea['tag_hex'],str(tag) if tag<1<<64 else None)
     value=attr['value'];assert value['kind']==ea['kind'] and value['fileOffset']==offset+ea['value_offset']
     if ea['kind']=='integer':assert value['bytesHex']==ea['value_hex'] and value['unsignedDecimal']==(ea['value'] if int(ea['value'])<1<<64 else None)
     elif ea['kind']=='string':
      raw=bytes.fromhex(ea['value_hex']);assert value['bytesHex']==ea['value_hex'];assert value['ascii']==(raw.decode('ascii') if all(b<128 for b in raw) else None)
     else:
      assert ea['kind']=='compatibility'
      assert value['integer']['bytesHex']==ea['integer_hex'] and value['integer']['unsignedDecimal']==ea['value']
      assert value['string']['fileOffset']==offset+ea['string_offset'] and value['string']['bytesHex']==ea['string_hex']
      assert value['string']['ascii']==ea['string_ascii'] and value['byteLength']==ea['end']-ea['value_offset']

def find_attributes(value):
 result=[]
 if isinstance(value,dict):
  if 'mips_gnu_attributes' in value:result.append(value['mips_gnu_attributes'])
  for child in value.values():result.extend(find_attributes(child))
 elif isinstance(value,list):
  for child in value:result.extend(find_attributes(child))
 return result

variants={v['id']:v for v in j['producer_variants']};images={};names={};words={};function_bytes={};pseudo={};instruction_evidence={};coverage=[]
def value(label):return read(dest/(label+'.evidence.json'))['normalized_result']
def addr(image,section,offset):
 m=next(m for m in image['mappings'] if m['block']==section and m['source_file_index']==0)
 return hex(int(m['start'],16)+offset) if m['start'].startswith('0x') else m['start'].split(':')[0]+':'+hex(int(m['start'].split(':')[-1],16)+offset)
def verify_profile(e,f):
 p=e['analysis_profile']['parameters'];a=f['abi_sources'][0]['values'];soft=a['fp_abi']==3
 assert e['subject']['digest']['sha256']==f['sha256'] and e['subject']['architecture']=='mips' and e['provider']['id']=='ghidra' and e['provider']['version']=='12.1.4'
 assert p['mips_elf']['type']==1 and p['mips_elf']['flags']==f['e_flags'] and p['mips_elf']['abi_flags']==a and p['mips_elf']['identification']=={'os_abi':0,'abi_version':0}
 assert p['language_selection']=='mips-relocatable-elf-declarations-v1' and p['mips_abi_basis']=='explicit-o32-abi-flags-relocatable-v1' and p['mips_relocation_addresses']=='provider-assigned-analysis-coordinates-v1'
 assert p['language_id']==f"MIPS:{'LE' if f['byte_order']=='little' else 'BE'}:32:"+('REA-o32-soft' if soft else 'default') and p['compiler_spec_id']==('rea-o32-soft' if soft else 'default')
 assert p['mips_support_lane']==('elf32-rel-o32-arch32r2-soft-private-v1' if soft else 'elf32-rel-o32-arch32r2-standard-v1')
 assert ('mips_soft_float_module' in p)==soft
 assert any('provider-assigned analysis coordinates' in s for s in e['limitations']) and any('deferred or unresolved' in s for s in e['limitations'])
 verify_attributes(p['mips_gnu_attributes'],f)
for step,call in zip(plan['steps'],calls):
 label=step['label'];o=step['oracle'];f=fixtures[o['fixture']];cat=o['category'];assert call['label']==label and call['name']==step['name'] and call['arguments']==step['arguments'] and call['thrown'] is None
 if not step['expect_success']:
  reply=read(dest/call['reply']);assert reply['isError'] is True;error=json.loads(reply['content'][0]['text'])['error'];assert error['code'] in ['target_unavailable','capability_unavailable']
  for a in find_attributes(error):verify_attributes(a,f)
  checks.append({'label':label,'kind':'typed-refusal','error_code':error['code']});continue
 if not call.get('evidence_id'):continue
 e=read(dest/(label+'.evidence.json'));verify_profile(e,f);r=e['normalized_result'];key=f['id']
 if cat=='image':
  assert r['status']=='unsupported';image=r['observations'];images[key]=image
  assert len(image['source_files'])==1 and image['source_files'][0]['original_sha256']==f['sha256'] and image['source_files'][0]['size']==f['bytes'];assert image['source_files'][0]['modified_sha256']!=f['sha256']
  assert image['language_id']==e['analysis_profile']['parameters']['language_id'] and image['compiler_spec_id']==e['analysis_profile']['parameters']['compiler_spec_id']
 elif cat=='names':names[key]=r
 elif cat=='relocation-word':
  assert r['complete'] and r['returned_bytes']==4;words[key,o['relocation_id']]=int.from_bytes(bytes.fromhex(r['bytes_hex']),f['byte_order'])
 elif cat=='function-bytes':function_bytes[key,o['function']]=r
 elif cat=='pseudo':
  assert isinstance(r,str) and r.strip() and e['raw_result']['value']==r;pseudo[key,o['function']]=r
  if o['function']=='rel_pow_bits':assert re.search(r'powf\(1\.5,2\.5\)',r) and not re.search(r'\bin_f\d+\b',r),(key,r)
 elif cat=='instructions':instruction_evidence[key,o['function']]=r
 elif cat=='offset':assert r['file_offset']==o['expected_offset']
 elif cat=='documents':assert len(r)==1 and isinstance(r[0],str)
 elif cat=='replay-instructions':
  old=read(dest/'mips32r2-little-soft-rel-cache-instructions.evidence.json');assert any('Loaded from a local REA+ analysis snapshot' in s for s in e['limitations'])
  for k in ['subject','provider','analysis_profile','operation','parameters','raw_result','normalized_result','locations']:assert e[k]==old[k],k
 checks.append({'label':label,'kind':cat,'evidence_id':e['evidence_id']})
for f in j['fixtures']:
 if not f['expected_provider_admission']:continue
 key=f['id'];v=variants[f['source_variant']];image=images[key];original=bytes.fromhex(f['hex'])
 if f.get('expected_incomplete_relocations'):
  mutation=f['relocation_mutation'];rs=[r for r in v['relocations'] if r['type']==5 and r['symbol_index']==mutation['symbol_index']] if f['expected_kind']=='deferred' else [r for r in v['relocations'] if r['entry_file_offset']==mutation['entry_file_offset']]
  states=[]
  for r in rs:
   address=addr(image,r['target_section'],r['offset']);observed=next(x for x in image['relocations'] if x['address']==address);assert observed['type']==(5 if f['expected_kind']=='deferred' else mutation['replacement_type']);assert words[key,r['id']]==r['site_word']
   assert observed['status']==('PARTIAL' if f['expected_kind']=='deferred' else 'UNSUPPORTED'),observed;states.append(observed['status'])
  coverage.append({'fixture':key,'qualification':'incomplete-relocation-observation','original_words_retained':len(rs),'provider_statuses':states,'all_relocations_applied_claimed':False});continue
 if not f['baseline_is_direct_compiler_object']:continue
 blocks={m['block']:m for m in image['mappings']};syms={s['index']:s for s in v['symbols']};sections={s['index']:s for s in v['object_sections']};rs={r['id']:r for r in v['relocations']};patched=bytearray(original);observed_rows={r['address']:r for r in image['relocations']};computed={};types={};pairs=0;carry=0;externals=set()
 def symbol_address(index):
  s=syms[index]
  if s['section_index']==0:
   external=blocks['EXTERNAL'];lo=int(external['start'],16);hi=int(external['end'],16)
   found=[n for n in names[key] if not n['symbol']['external'] and n['value'].removeprefix('<EXTERNAL>::')==s['name'] and n['address'].startswith('0x') and lo<=int(n['address'],16)<=hi];assert len(found)==1,(key,s,found);externals.add(s['name']);return int(found[0]['address'],16)
  if s['section_index']==0xfff1:return s['value']
  section=sections[s['section_index']];return int(blocks[section['name']]['start'],16)+s['value']
 for s in sections.values():
  if not s['allocated'] or not s['size']:continue
  block=blocks[s['name']];assert block['length']==s['size'] and int(block['start'],16)%max(1,s['alignment'])==0
  if s['type']==8:assert block['file_offset'] is None
  else:assert block['source_file_index']==0 and block['file_offset']==s['offset']
 for r in rs.values():
  address=addr(image,r['target_section'],r['offset']);reported=observed_rows[address];assert reported['type']==r['type'] and reported['values'][0]==r['symbol_index'];S=symbol_address(r['symbol_index']);word=r['site_word'];kind=r['type'];expected=None
  if reported['original_bytes_hex'] is not None:assert reported['original_bytes_hex']==r['site_hex']
  if kind==2:expected=(S+word)&0xffffffff
  elif kind==4:
   A=(word&0x3ffffff)<<2
   if syms[r['symbol_index']]['info']>>4!=0 and A&0x8000000:A-=1<<28
   V=(S+A)&0xffffffff;P=int(address,16);assert V%4==0;expected=(word&0xfc000000)|((V>>2)&0x3ffffff);assert (((P+4)&0xf0000000)|((expected&0x3ffffff)<<2))==V,(key,r,'Jump region/alignment mismatch')
  if kind in [2,4]:
   assert reported['status']=='APPLIED';computed[r['id']]=expected
 for pair in v['hi_lo_pairs']:
  high=rs[pair['high_relocation_id']];low=rs[pair['low_relocation_id']];V=(symbol_address(pair['symbol_index'])+pair['combined_in_place_addend_signed32'])&0xffffffff
  hi=(high['site_word']&0xffff0000)|(((V+0x8000)>>16)&65535);lo=(low['site_word']&0xffff0000)|(V&65535)
  if high['id'] in computed:assert computed[high['id']]==hi
  computed[high['id']]=hi;computed[low['id']]=lo
  assert observed_rows[addr(image,high['target_section'],high['offset'])]['status']=='PARTIAL' and observed_rows[addr(image,low['target_section'],low['offset'])]['status']=='APPLIED'
  signed=lo&65535;signed=signed-65536 if signed&32768 else signed;assert (((hi&65535)<<16)+signed)&0xffffffff==V
  pairs+=1;carry+=bool(V&32768)
 for r in rs.values():
  expected=computed[r['id']];raw=expected.to_bytes(4,f['byte_order']);reported=observed_rows[addr(image,r['target_section'],r['offset'])]
  if reported['memory_bytes_hex'] is not None:assert reported['memory_bytes_hex']==raw.hex(),(key,r,reported,raw.hex())
  if r['target_allocated']:
   assert words[key,r['id']]==expected,(key,r,hex(words[key,r['id']]),hex(expected));types[str(r['type'])]=types.get(str(r['type']),0)+1
  patched[r['site_file_offset']:r['site_file_offset']+4]=raw
 for fn in f['functions']:
  expected=patched[fn['file_offset']:fn['file_offset']+fn['size']].hex();actual=function_bytes[key,fn['name']];assert actual['complete'] and actual['bytes_hex']==expected,(key,fn['name']);ins=instruction_evidence[key,fn['name']];entry=int(addr(image,fn['section_name'],fn['section_offset']),16)
  assert ins['procedure']['body']['total_bytes']==fn['size'] and [int(line.split(':',1)[0],16) for line in ins['instructions']]==list(range(entry,entry+fn['size'],4))
 expected_modified=sha(patched);assert expected_modified==image['source_files'][0]['modified_sha256'],(key,'Unaccounted modified FileBytes',expected_modified,image['source_files'][0]['modified_sha256'])
 assert pairs and carry and {'external_step','external_input','powf'}<=externals
 coverage.append({'fixture':key,'qualification':'ordinary32-bit-REL-formulas','allocated_relocation_types':types,'verified_hi_lo_relations':pairs,'signed_low_carry_relations':carry,'external_placeholders_checked':sorted(externals),'source_and_modified_file_hashes_distinct':True,'entire_modified_FileBytes_independently_recomputed':True,'complete_decoded_jump_destination_checked':True,'runtime_bindings_claimed':False})
for f in j['fixtures']:
 data=Path(j['binary_directory'],f['filename']).read_bytes();assert len(data)==f['bytes'] and sha(data)==f['sha256']
snapshot=read(Path(plan['snapshot']));assert len(snapshot['entries'])==1 and not snapshot['workflow_entries']
report={'status':'passed','calls':len(calls),'successful':summary['successful'],'refusals':summary['errors'],'evidence_records':sum(bool(c.get('evidence_id')) for c in calls),'independent_source_readbacks':len(j['fixtures']),'snapshot':{'evidence_records':len(snapshot['evidence_bundle']['records']),'primitive_entries':1,'workflow_entries':0,'public_cache_replay_observed':True},'coverage':coverage,'complete_prototype_or_runtime_recovery_claimed':False,'target_executed':False,'owned_descendants':[],'checks':checks}
(dest/'independent-verification.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({k:v for k,v in report.items() if k not in ['checks','coverage']}))
