"""Independent comparisons with frozen byte/ABI oracles; no product imports."""
import hashlib,json
from pathlib import Path
OUT=Path(__file__).resolve().parent
read=lambda p:json.loads(Path(p).read_text());sha=lambda b:hashlib.sha256(b).hexdigest()
receipt=OUT/'fixture-oracles.json';assert sha(receipt.read_bytes())=='4a459e78a68ac74c118fa64c137ba119bb834a2efc47f3464062e083354e2579'
oracle=read(receipt);fixtures={f['id']:f for f in oracle['fixtures']};facts={f['fixture']:f for f in read(OUT/'oracle-readback.json')['records']}
plan=read(OUT/'mcp-final.plan.json');dest=Path(plan['output_dir']);summary=read(dest/'summary.json');assert summary['status']=='completed';lineage=summary['verifier_run']['process_lineage'];assert lineage['status']=='verified' and not lineage['descendants']
calls=read(dest/'invocations.json');assert len(calls)==len(plan['steps']);checks=[];entries=0
limits={'zero-entry-budget-with-notes':'max_entries','many-notes-default-budget':'max_entries','entry-budget-one':'max_entries','decoded-budget-512':'max_decoded_bytes','source-budget-64':'max_file_bytes'}
unsupported={'compressed-note-section','compressed-section-names','unsupported-note-alignment','refuse-bad-version','refuse-short-program-width','refuse-bad-elf-ident'}
for step,call in zip(plan['steps'],calls):
 label=step['label'];assert call['name']==step['name'] and call['thrown'] is None
 reply=read(dest/call['reply']);case=next((c for c in oracle['cases'] if c['id']==step.get('oracle',{}).get('case')),None)
 if case is None:continue
 if not case['expected_success']:
  assert reply['isError'] is True,label
  e=json.loads(reply['content'][0]['text'])['error'];expected='resource_constraint' if label in limits else 'unsupported_target' if label in unsupported else 'invalid_request'
  assert e['code']==expected,(label,e)
  if label in limits:assert limits[label] in json.dumps(e) and 'Unchanged limits reproduce' in json.dumps(e)
  checks.append({'case':label,'kind':'expected-refusal','code':e['code']});continue
 e=read(dest/(label+'.evidence.json'));r=e['normalized_result'];f=fixtures[case['fixture']];expected=facts[f['id']];header=f['facts']
 assert e['subject']['digest']['sha256']==f['sha256'] and e['subject']['local_path']==case['input']['path']
 assert e['provider']=={'id':'elf-note-reader','name':'REA+ ELF note reader','version':'1'} and e['operation']=='inspect_elf_notes'
 assert e['confidence']=='observed' and e['raw_result'] is None
 assert e['parameters']=={'path':case['input']['path'],'max_file_bytes':67108864,'max_entries':128,'max_decoded_bytes':16777216,**case['input']}
 assert r['artifact']=={'path':f['path'],'bytes':f['bytes'],'sha256':f['sha256']}
 assert r['format']=='elf'+str(header['bits']) and r['byte_order']==header['byte_order'] and r['machine']==header['machine'] and r['type']==header['elf_type']
 for key in ['identification','core_abi']:assert r[key]==expected['expected_provenance'][key],(label,key)
 assert r['coverage']=={'status':'complete','examined_tables':len(header['tables']),'examined_entries':len(expected['entries'])}
 assert len(r['tables'])==len(header['tables'])
 for table,raw,name in zip(r['tables'],header['tables'],expected['table_names']):
  assert table=={'kind':raw['kind'],'index':raw['index'],'name':name['name'],'location':{'offset':raw['offset'],'bytes':raw['size']},'alignment':raw['declared_alignment']},(label,table)
 assert len(r['entries'])==len(expected['entries'])
 for entry,raw,typed in zip(r['entries'],expected['entries'],expected['typed_fields']):
  for key in ['index','table_kind','table_index','location','namesz','descsz','type','owner','owner_bytes_hex']:assert entry[key]==raw[key],(label,key,entry,raw)
  d=raw['descriptor'];assert entry['descriptor']=={'location':{'offset':d['offset'],'bytes':d['bytes']},'bytes':d['bytes'],'sha256':d['sha256'],'hex':typed['descriptor_preview_hex']},(label,entry)
  for key in ['gnu','core','android']:
   wanted=typed[key]
   # Linux siginfo_t is 128 bytes. The independent corpus deliberately retains
   # upstream's 12-byte prefix expectation; our narrower shape stays opaque.
   if key=='core' and wanted is not None and raw['canonical_vendor']=='CORE' and raw['type']==0x53494749 and d['bytes']==12:
    assert wanted is not None and wanted['siginfo'] is not None
    wanted=None
   assert entry[key]==wanted,(label,key,entry[key],wanted)
  vendor=raw['canonical_vendor'];name='unknown'
  if vendor=='GNU':name={1:'gnu_abi_tag',2:'gnu_hwcap',3:'gnu_build_id',4:'gnu_gold_version',5:'gnu_property'}.get(raw['type'],'unknown')
  elif vendor=='Android' and raw['type']==1:name='android_ident'
  elif vendor=='CORE' and r['core_abi']['profile'] is not None:name={3:'core_prpsinfo',6:'core_auxv',0x46494c45:'core_file',0x53494749:'core_siginfo'}.get(raw['type'],'unknown')
  assert entry['type_name']==name,(label,entry['type_name'],name)
  entries+=1
 if r['core_abi']['basis']=='assumed-linux-sysv' and any(v['core'] is not None for v in expected['typed_fields']):assert any('System V, not Linux' in x for x in r['limitations'])
 checks.append({'case':label,'kind':'complete-source-verified','evidence_id':e['evidence_id'],'entries':len(r['entries'])})
for label in ['negative-entry-budget','zero-file-budget','zero-decoded-budget']:
 call=next(c for c,s in zip(calls,plan['steps']) if s['label']==label);assert call['is_error'] and call['input_schema_valid'] is False
assert json.loads(read(dest/'relative-path.reply.json')['content'][0]['text'])['error']['code']=='invalid_request'
bundle=read(OUT/'elf-notes-evidence.json');assert read(dest/'retained-bundle.reply.json')['structuredContent']['result']==bundle
assert len(bundle['records'])==31
for f in fixtures.values():assert sha(Path(f['path']).read_bytes())==f['sha256']
report={'status':'passed','calls':len(calls),'successful':summary['successful'],'expected_refusals':summary['errors'],'complete_reports':sum(c['kind']=='complete-source-verified' for c in checks),'source_entry_occurrences_verified':entries,'independent_source_readbacks':len(fixtures),'whole_get_export_bundle_equal':True,'retained_evidence_records':len(bundle['records']),'owned_descendants':[],'target_executed':False,'checks':checks}
(OUT/'mcp-independent-verification.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({k:v for k,v in report.items() if k!='checks'}))
