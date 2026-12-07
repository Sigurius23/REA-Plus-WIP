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

def verify_profile(e,f):
 assert e['subject']['digest']['sha256']==f['sha256'] and e['subject']['architecture']=='mips'
 assert e['provider']['id']=='ghidra' and e['provider']['version']=='12.1.4'
 p=e['analysis_profile']['parameters'];assert p['mips_elf']['elf_class']==32 and p['mips_elf']['byte_order']==f['byte_order'] and p['mips_elf']['type']==2 and p['mips_elf']['flags']==f['e_flags']
 assert p['mips_elf']['identification']=={'os_abi':f['identification']['osAbi'],'abi_version':f['identification']['abiVersion']}
 verify_attributes(p['mips_gnu_attributes'],f)
 sources=f['abi_sources'];assert sources
 assert all(source['values']==sources[0]['values'] for source in sources)
 assert p['mips_elf']['abi_flags']==sources[0]['values']
 assert (p['language_id'],p['compiler_spec_id'],p['language_selection'],p['mips_abi_basis'],p['mips_support_lane'])==(f"MIPS:{'LE' if f['byte_order']=='little' else 'BE'}:32:default",'default','mips-older-elf-declarations-v1','explicit-o32-older-abi-flags-v1','elf32-exec-older-explicit-o32-hard-v1')
 assert any('ISA superset' in text and 'load-delay' in text for text in e['limitations'])
 assert 'mips_soft_float_module' not in p

for step,call in zip(plan['steps'],calls):
 label=step['label'];o=step['oracle'];f=fixtures[o['fixture']];category=o['category'];assert call['name']==step['name'] and call['thrown'] is None,label
 reply=read(dest/call['reply'])
 if not step['expect_success']:
  assert reply['isError'] is True,label
  error=json.loads(reply['content'][0]['text'])['error']
  if category=='function-unavailable':
   assert error['code']=='invalid_request' and 'No procedure exists' in json.dumps(error),label
   checks.append({'label':label,'kind':'observed-function-unavailable','error_code':error['code']});continue
  attrs=find_attributes(error)
  if 'partial-program-table' in f['id']:
   assert error['code']=='target_unavailable' and 'program header table' in json.dumps(error),label
  else:
   assert attrs,(label,error)
   for a in attrs:verify_attributes(a,f)
  checks.append({'label':label,'kind':'typed-refusal','error_code':error['code'],'raw_attribute_diagnostics_verified':bool(attrs),'encoded_fixed_record_refusal':'modern-compressed' in f['id']});continue
 assert not call['is_error'],label
 if not call.get('evidence_id'):continue
 e=read(dest/(label+'.evidence.json'));verify_profile(e,f);r=e['normalized_result']
 fn=next((x for x in f['functions'] if x['name']==o.get('function')),None)
 if category in ['instructions','replay-instructions']:
  assert r['procedure']['address']==hex(fn['address']) and r['procedure']['body']['total_bytes']==fn['size'],label
  assert [int(line.split(':',1)[0],16) for line in r['instructions']]==list(range(fn['address'],fn['address']+fn['size'],4)),label
  if fn['name']=='call_add3':
   direct=f['direct_call'];line=next(line for line in r['instructions'] if int(line.split(':',1)[0],16)==direct['source_address'])
   assert direct['target_address'] in [int(v,16) for v in re.findall(r'0x([0-9a-fA-F]+)',line)],(label,line)
  if fn['name']=='add_double':
   # Independently decoded source words: JR ra followed by ADD.D f0,f12,f14
   # in its architectural delay slot. This is stronger than pseudocode presence.
   raw=bytes.fromhex(fn['hex']);order=f['byte_order']
   assert [int.from_bytes(raw[p:p+4],order) for p in (0,4)]==[0x03e00008,0x462e6000]
   assert r['instructions']==[hex(fn['address'])+': jr ra',hex(fn['address']+4)+': _add.D f0, f12, f14']
  if category=='replay-instructions':
   assert any('Loaded from a local REA+ analysis snapshot' in x for x in e['limitations'])
   old=read(dest/'little-mips32-mfp32-cache-instructions.evidence.json')
   for key in ['subject','provider','analysis_profile','operation','parameters','raw_result','normalized_result','locations']:assert e[key]==old[key],key
 elif category=='native-instruction':
  offset=o['instruction_offset'];assert r['status']=='decoded' and r['procedure'] is None
  assert r['address']==hex(fn['address']+offset) and r['bytes']==fn['hex'][offset*2:(offset+4)*2] and r['length']==4
  assert r['architecture']=='MIPS:LE:32:default'
  if offset==0:assert r['flow']['kind']=='return'
  else:assert any(c['kind']=='immediate' and c['value']=='0x2a' for operand in r['operands'] for c in operand['components'])
 elif category=='procedures':assert r==[],label
 elif category=='pseudo':
  assert isinstance(r,str) and r.strip() and e['raw_result']['value']==r,label
  name=fn['name']
  if name=='return42':assert re.search(r'return\s+(?:0x2a|42)\s*;',r),label
  elif name in ['add3','add3_asm']:assert '+ 3' in r and 'return ' in r,label
  elif name=='memory_add7':assert '*' in r and '+ 7' in r and '=' in r,label;semantics.append(label)
  elif name=='abs_value':
   # Clang's source control is recovered as the standard sign-mask expression,
   # rather than a source-level branch. Verify that concrete arithmetic form.
   assert all(token in r for token in ['return ', '^', '>> 0x1f', '-']),label
   for signed in [-2147483647,-1024,-1,0,1,7,2147483647]:
    bits=signed&0xffffffff;mask=(signed>>31)&0xffffffff
    assert ((bits^mask)-mask)&0xffffffff==abs(signed)
   semantics.append(label)
  elif name=='stack_pair':assert 'stack' in r and '+' in r,label;semantics.append(label)
  elif name=='add_double':assert 'double' in r and '+' in r and 'return ' in r,label;semantics.append(label)
  elif name=='choose_double':assert ('if ' in r or '?' in r) and 'return ' in r,label;semantics.append(label)
  elif name=='store_double':assert '*' in r and '=' in r,label;semantics.append(label)
  elif name=='call_add3':assert 'add3_asm(' in r,label
  if re.match(r'\s*void\s',r):inference_limits.append({'label':label,'raw_provider_text_equals_normalized':True,'source_function':name})
 elif category=='image':
  assert r['status']=='unsupported',label
  actual=r['observations'];assert actual['language_id']==f"MIPS:{'LE' if f['byte_order']=='little' else 'BE'}:32:default" and actual['compiler_spec_id']=='default'
  assert len(actual['source_files'])==1 and actual['source_files'][0]['size']==f['bytes']
  assert actual['source_files'][0]['original_sha256']==actual['source_files'][0]['modified_sha256']==f['sha256']
 elif category=='bytes':assert r=={'address':hex(fn['address']),'requested_bytes':fn['size'],'returned_bytes':fn['size'],'bytes_hex':fn['hex'],'complete':True},label
 elif category=='offset':assert r['file_offset']==o['expected_offset'],label
 elif category=='documents':assert len(r)==1 and isinstance(r[0],str)
 else:raise AssertionError(category)
 checks.append({'label':label,'kind':category,'evidence_id':e['evidence_id']})
for f in fixtures.values():
 data=Path(j['binary_directory'],f['filename']).read_bytes();assert len(data)==f['bytes'] and sha(data)==f['sha256']
snapshot=read(Path(plan['snapshot']));assert len(snapshot['entries'])>=1
report={'status':'passed','calls':len(calls),'successful':summary['successful'],'refusals':summary['errors'],'evidence_records':sum(bool(c.get('evidence_id')) for c in calls),'independent_source_readbacks':len(fixtures),'source_scoped_pseudocode_checks':semantics,'unresolved_return_type_inference':inference_limits,'snapshot':{'primitive_entries':len(snapshot['entries']),'workflow_entries':len(snapshot['workflow_entries']),'evidence_records':len(snapshot['evidence_bundle']['records']),'public_cache_replay_observed':True},'complete_original_prototype_or_runtime_recovery_claimed':False,'target_executed':False,'owned_descendants':[],'checks':checks}
(dest/'independent-verification.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({k:v for k,v in report.items() if k not in ['checks','source_scoped_pseudocode_checks','unresolved_return_type_inference']}))
