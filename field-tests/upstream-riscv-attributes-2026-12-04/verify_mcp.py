"""Independent source/metadata comparisons; imports no REA+ production code."""
from pathlib import Path
import hashlib,json,re,struct,sys
OUT=Path(__file__).resolve().parent
PLAN=Path(sys.argv[1]) if len(sys.argv)>1 else OUT/'matrix-attempt04.plan.json'
plan=json.loads(PLAN.read_text());dest=Path(plan['output_dir']);receipt=Path(plan['oracle_receipt'])
sha=lambda b:hashlib.sha256(b).hexdigest()
assert sha(receipt.read_bytes())==plan['oracle_receipt_sha256']
oracle=json.loads(receipt.read_text());fixtures={f['id']:f for f in oracle['fixtures']}
read=lambda p:json.loads(p.read_text())
summary=read(dest/'summary.json');assert summary['status']=='completed',summary
calls=read(dest/'invocations.json');assert len(calls)==len(plan['steps'])
assert summary['verifier_run']['process_lineage']['status']=='verified'
assert summary['verifier_run']['process_lineage']['descendants']==[]
checks=[];inference_limits=[];semantic_checks=[]

def source_oracle(f):
 if 'source_oracle' in f:return f['source_oracle']
 data=bytes.fromhex(f['hex']);little=data[5]==1;order='<' if little else '>';bits=32 if data[4]==1 else 64
 header=struct.unpack_from(order+('16sHHIIIIIHHHHHH' if bits==32 else '16sHHIQQQIHHHHHH'),data)
 tables=[];sources=[]
 for kind,offset,stride,count,fmt in [('program',header[5],header[9],header[10],'IIIIIIII' if bits==32 else 'IIQQQQQQ'),('section',header[6],header[11],header[12],'IIIIIIIIII' if bits==32 else 'IIQQQQIIQQ')]:
  size=struct.calcsize(order+fmt);available=min(count,max(0,(len(data)-offset)//size))
  tables.append({'kind':kind,'offset':offset,'entry_bytes':size,'declared_entries':count,'available_complete_entries':available,'coverage':'complete' if available==count else 'partial'})
  for index in range(available):
   row=struct.unpack_from(order+fmt,data,offset+index*stride)
   if row[0 if kind=='program' else 1]!=0x70000003:continue
   start=row[(1 if bits==32 else 2) if kind=='program' else 4];length=row[(4 if bits==32 else 5) if kind=='program' else 5]
   b=data[start:start+length]
   assert b.hex()==f['attributes_oracle']['hex']
   sources.append({'origin':{'kind':kind,'index':index},'offset':start,'declared_bytes':length,'available_bytes':len(b),'complete':len(b)==length,'sha256':sha(b),'hex':b.hex(),'attributes':f['attributes_oracle'],'syntax':'complete'})
 return {'tables':tables,'sources':sources}

def uleb_end(data,offset):
 while data[offset]&128:offset+=1
 return offset+1

def verify_attributes(observed,f):
 expected=source_oracle(f)
 assert observed['representation']['capacityBytes']==10485760
 assert 0<=observed['representation']['retainedChargeBytes']<=10485760
 by_kind={t['kind']:t for t in observed['tables']}
 for t in expected['tables']:
  actual=by_kind[t['kind']]
  # entryBytes is the parser's ELF framing width, not e_*entsize. An
  # absent table may legitimately declare entsize=0 and has no framed entries.
  framing_bytes=struct.calcsize(('<' if f['byte_order']=='little' else '>')+('IIIIIIII' if f['elf_class']==32 else 'IIQQQQQQ') if t['kind']=='program' else ('<' if f['byte_order']=='little' else '>')+('IIIIIIIIII' if f['elf_class']==32 else 'IIQQQQIIQQ'))
  assert (actual['fileOffset'],actual['entryBytes'],actual['declared'],actual['examined'])==(t['offset'],framing_bytes,t['declared_entries'],t['available_complete_entries']),(f['id'],t,actual)
  if t['available_complete_entries']:assert t['entry_bytes']==framing_bytes
 if any(t['coverage']=='partial' for t in expected['tables']):
  assert observed['status']=='partial' and observed['limitations']
 keyed={(s['origin']['kind'],s['origin']['index']):s for s in observed['sources']}
 assert len(keyed)==len(observed['sources'])==len(expected['sources']),f['id']
 for s in expected['sources']:
  a=keyed[(s['origin']['kind'],s['origin']['index'])];offset=s['offset'];data=bytes.fromhex(s['hex'])
  assert (a['fileOffset'],a['size'],a['sourceBytes'],a['sha256'])==(offset,s['declared_bytes'],s['available_bytes'],s['sha256']),f['id']
  if s['complete']:
   assert a['capture']=={'kind':'complete','rawHex':s['hex']}
  else:
   assert a['capture']['kind']=='source-range' and a['parseStatus']=='partial' and a['issues']
   continue
  if s['syntax']=='malformed':
   assert a['formatVersion']==(data[0] if data else None)
   assert a['parseStatus']=='partial' and any(issue['kind']=='malformed' for issue in a['issues']),(f['id'],a)
   continue
  layout=s['attributes'];assert a['formatVersion']==layout['format_version']
  if layout['interpretation']!='complete-A-layout':
   assert a['issues'];continue
  assert len(a['vendors'])==len(layout['vendors'])
  for vendor,expected_vendor in zip(a['vendors'],layout['vendors']):
   assert (vendor['fileOffset'],vendor['byteLength'],vendor['name']['bytesHex'])==(offset+expected_vendor['offset'],expected_vendor['size'],expected_vendor['name_hex'])
   if expected_vendor['name']!='riscv':
    assert vendor['subsections']==[]
    assert data[vendor['bodyFileOffset']-offset:vendor['bodyFileOffset']-offset+vendor['bodyByteLength']].hex()==expected_vendor['opaque_payload_hex'];continue
   assert len(vendor['subsections'])==len(expected_vendor['subsections'])
   for scope,es in zip(vendor['subsections'],expected_vendor['subsections']):
    assert (scope['fileOffset'],scope['byteLength'],scope['tag']['unsignedDecimal'])==(offset+es['offset'],es['size'],es['tag'])
    if es['tag']!='1':
     assert scope['attributes'] is None
     assert data[scope['bodyFileOffset']-offset:scope['bodyFileOffset']-offset+scope['bodyByteLength']].hex()==es['opaque_payload_hex'];continue
    assert len(scope['attributes'])==len(es['attributes'])
    for attr,e in zip(scope['attributes'],es['attributes']):
     assert attr['fileOffset']==offset+e['offset'] and attr['byteLength']==e['end']-e['offset']
     tag=int(e['tag']);assert attr['mandatory']==(tag%128<64)
     assert attr['tag']['unsignedDecimal']==(str(tag) if tag<1<<64 else None)
     assert attr['tag']['bytesHex']==data[e['offset']:e['value_offset']].hex()
     value=attr['value'];assert value['kind']==e['kind'] and value['fileOffset']==offset+e['value_offset']
     if e['kind']=='integer':
      assert value['unsignedDecimal']==(e['value'] if int(e['value'])<1<<64 else None)
      assert value['bytesHex']==data[e['value_offset']:e['end']].hex()
     else:
      b=bytes.fromhex(e['value_hex']);assert value['bytesHex']==e['value_hex']
      assert value['ascii']==(b.decode('ascii') if all(x<128 for x in b) else None)

def find_attributes(value):
 found=[]
 if isinstance(value,dict):
  if 'riscv_attributes' in value:found.append(value['riscv_attributes'])
  for v in value.values():found.extend(find_attributes(v))
 elif isinstance(value,list):
  for v in value:found.extend(find_attributes(v))
 return found

def verify_profile(e,f):
 assert e['subject']['digest']['sha256']==f['sha256']
 p=e['analysis_profile']['parameters'];assert e['provider']['id']=='ghidra'
 assert e['provider']['version']=='12.1.4'
 assert p['language_id']==f['language_id'] and p['compiler_spec_id']==f['compiler_spec_id']
 verify_attributes(p['riscv_isa_attributes'],f)
 if f['elf_class']==32 and f['e_flags']&6==0:
  module=p['riscv_soft_float_module'];assert module['language_id']=='RISCV:LE:32:REA-ilp32' and module['compiler_spec_id']=='rea-ilp32'
  assert module['policy']=='owned-readonly-decoder-module-stock12.1.4-v1'
  content={k:v for k,v in module.items() if k not in ['installation_root','sha256']}
  assert sha(json.dumps(content,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode())==module['sha256']
 else:assert 'riscv_soft_float_module' not in p

for step,call in zip(plan['steps'],calls):
 label=step['label'];spec=step['oracle'];category=spec['category'];f=fixtures[spec['fixture']]
 assert call['name']==step['name'] and call['thrown'] is None,label
 reply=read(dest/call['reply'])
 if not step['expect_success']:
  assert reply['isError'] is True,label
  error=json.loads(reply['content'][0]['text'])['error'];attrs=find_attributes(error)
  assert attrs,(label,error)
  for attr in attrs:verify_attributes(attr,f)
  checks.append({'label':label,'kind':'typed-refusal','error_code':error['code'],'raw_attribute_diagnostics_verified':True});continue
 assert not call['is_error'],label
 if not call.get('evidence_id'):continue
 e=read(dest/(label+'.evidence.json'));verify_profile(e,f);r=e['normalized_result']
 if category in ['instructions','replay-instructions']:
  fn=next(fn for fn in f['functions'] if fn['name']==spec['function'])
  assert r['procedure']['address']==hex(fn['address']) and r['procedure']['body']['total_bytes']==fn['size'],label
  expected=[];address=fn['address']
  for width in fn['instruction_sizes']:expected.append(address);address+=width
  assert [int(line.split(':',1)[0],16) for line in r['instructions']]==expected,label
  if fn['name']=='call_add3':
   fact=f['direct_call'];line=next(line for line in r['instructions'] if int(line.split(':',1)[0],16)==fact['source_address'])
   assert fact['target_address'] in [int(v,16) for v in re.findall(r'0x([0-9a-fA-F]+)',line)],label
  if category=='replay-instructions':
   assert any('Loaded from a local REA+ analysis snapshot' in x for x in e['limitations']),label
   old=read(dest/'rv32-soft-cache-instructions.evidence.json')
   for key in ['subject','provider','analysis_profile','operation','parameters','raw_result','normalized_result','locations']:assert e[key]==old[key],key
 elif category=='pseudo':
  assert isinstance(r,str) and r.strip() and e['raw_result']['value']==r,label
  name=spec['function']
  if name=='return42':assert re.search(r'return\s+(?:0x2a|42)\s*;',r),label
  elif name=='return_u64_constant':assert '0x1122334455667788' in r,label
  elif name=='add_double':assert 'double' in r and '+' in r and 'return ' in r,label;semantic_checks.append(label)
  elif name=='choose_double':assert ('if ' in r or '?' in r) and 'return ' in r,label;semantic_checks.append(label)
  elif name=='stack_pair':assert 'stack' in r and '+' in r,label;semantic_checks.append(label)
  elif name=='call_add3':assert 'add3(' in r,label
  elif name=='add3':assert '+ 3' in r and 'return ' in r,label
  elif name=='store_double':assert '*' in r and '=' in r,label;semantic_checks.append(label)
  elif name=='memory_add_u64':assert '*' in r and '+' in r,label;semantic_checks.append(label)
  if re.match(r'\s*void\s',r) and name in ['add_u64','memory_add_u64','store_double','call_add3']:
   inference_limits.append({'label':label,'source_oracle_function':name,'observed_void_return':True,'raw_provider_text_equals_normalized':True})
 elif category=='image':
  assert r['status']=='unsupported',label
  o=r['observations'];assert o['language_id']==f['language_id'] and o['compiler_spec_id']==f['compiler_spec_id']
  assert len(o['source_files'])==1 and o['source_files'][0]['size']==f['bytes']
  assert o['source_files'][0]['original_sha256']==o['source_files'][0]['modified_sha256']==f['sha256']
 elif category=='bytes':assert r=={'address':hex(f['text_address']),'requested_bytes':f['text_bytes'],'returned_bytes':f['text_bytes'],'bytes_hex':f['text_hex'],'complete':True},label
 elif category=='offset':assert r['file_offset']==spec['expected_offset'],label
 elif category=='documents':assert len(r)==1 and isinstance(r[0],str)
 else:raise AssertionError(category)
 checks.append({'label':label,'kind':category,'evidence_id':e['evidence_id']})
for f in fixtures.values():
 data=Path(oracle['binary_directory'],f['filename']).read_bytes();assert len(data)==f['bytes'] and sha(data)==f['sha256']
snapshot=read(OUT/'rv32-soft-attempt04.snapshot.json');assert len(snapshot['entries'])>=1
report={'status':'passed','calls':len(calls),'successful':summary['successful'],'refusals':summary['errors'],
 'evidence_records':sum(bool(c.get('evidence_id')) for c in calls),'independent_source_readbacks':len(fixtures),
 'snapshot':{'primitive_entries':len(snapshot['entries']),'workflow_entries':len(snapshot['workflow_entries']),'evidence_records':len(snapshot['evidence_bundle']['records']),'public_cache_replay_observed':True},
 'source_scoped_pseudocode_checks':semantic_checks,'unresolved_return_type_inference':inference_limits,
 'complete_original_prototype_or_runtime_recovery_claimed':False,'target_executed':False,'owned_descendants':[],'checks':checks}
(dest/'independent-verification.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps({k:v for k,v in report.items() if k not in ['checks','source_scoped_pseudocode_checks','unresolved_return_type_inference']}))
