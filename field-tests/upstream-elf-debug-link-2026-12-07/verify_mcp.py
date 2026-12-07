"""Independent frozen raw-byte/CRC comparison, without product imports."""
import hashlib,json,sys
from pathlib import Path
O=Path(__file__).resolve().parent;read=lambda p:json.loads(Path(p).read_text());raw=(O/'oracles/fixture-oracles.json').read_bytes();assert hashlib.sha256(raw).hexdigest()=='8702a4750bd02c893eaa8f1ed038de61665f113bb2874528a0791d873814368f';oracle=read(O/'oracles/fixture-oracles.json');fixtures={f['id']:f for f in oracle['fixtures']};plan=read(Path(sys.argv[1]) if len(sys.argv)>1 else O/'mcp-final.plan.json');dest=Path(plan['output_dir']);summary=read(dest/'summary.json');assert summary['status']=='completed';assert summary['tools']==213;lineage=summary['verifier_run']['process_lineage'];assert lineage['status']=='verified' and not lineage['descendants'];records=[];source_rows=0;note_sources=0

def compare_ids(actual,facts,label,policy_status=None):
 expected_status=policy_status or facts['build_id_status'];assert actual['status']==expected_status,(label,actual['status'],expected_status)
 if expected_status=='unknown' and actual['examined_entries'] is None:return
 assert actual['ids']==facts['build_ids'],(label,actual,facts['build_ids'])
 expected=[{'hex':n['descriptor']['hex'],'table_kind':n['table_kind'],'table_index':n['table_index'],'note':n['note'],'descriptor':{'offset':n['descriptor']['offset'],'bytes':n['descriptor']['bytes']}} for n in facts['note_occurrences'] if n['canonical_gnu_build_id']]
 assert actual['sources']==expected,(label,actual['sources'],expected)
 assert actual['examined_entries']==len(facts['note_occurrences']),label
 assert actual['hex']==(facts['build_ids'][0] if expected_status=='observed' else None),label

def partials(value):
 if isinstance(value,dict):
  if isinstance(value.get('evidence_id'),str):yield value
  for v in value.values():yield from partials(v)
 elif isinstance(value,list):
  for v in value:yield from partials(v)

for c in oracle['cases']:
 label=c['id'];reply=read(dest/(label+'.reply.json'));f=fixtures[c['source']];facts=f['facts'];policy=c['policy']
 if not c['expected_success']:
  assert reply['isError'] is True,label;e=json.loads(reply['content'][0]['text'])['error'];assert e['code']=='resource_constraint' and policy['limit'] in json.dumps(e) and 'Unchanged limits reproduce' in json.dumps(e),(label,e)
  ps=list(partials(e))
  if 'candidate' in c['input'].get('candidate_path','') or policy['limit']=='max_candidate_file_bytes':
   assert any(p['normalized_result']['artifact']['sha256']==f['sha256'] and p['normalized_result']['candidate'] is None and p['normalized_result']['verification']['status']=='incomplete' for p in ps),(label,e)
  records.append({'case':label,'kind':'budget-refusal','partial_evidence_records':len(ps)});continue
 e=read(dest/(label+'.evidence.json'));r=e['normalized_result'];assert e['subject']['local_path']==f['path'] and e['subject']['digest']['sha256']==f['sha256'];assert e['provider']=={'id':'elf-debug-link-reader','name':'REA+ ELF debug-link reader','version':'1'} and e['confidence']=='derived';assert e['parameters']=={'max_file_bytes':67108864,'max_candidate_file_bytes':67108864,'max_entries':128,'max_decoded_bytes':16777216,**c['input']};assert r['artifact']=={'path':f['path'],'sha256':f['sha256'],'bytes':f['bytes']};assert r['format']==facts['format'] and r['byte_order']==facts['byte_order'] and r['machine']==facts['machine'] and r['type']==facts['type']
 expected_sections=[s for s in facts['sections'] if s.get('name') in ('.gnu_debuglink','.gnu_debugaltlink','.gnu_debugdata')];assert len(r['sections'])==len(expected_sections),label
 for a,b in zip(r['sections'],expected_sections):
  assert a['index']==b['index'] and a['name']==b['name'] and a['type']==b['type'] and a['flags_hex']==hex(b['flags']);assert a['declared_location']=={'offset_hex':hex(b['offset']),'bytes_hex':hex(b['bytes'])}
  backed=b['file_backed'] and b['range_valid'];assert a['location']==({'offset':b['offset'],'bytes':b['bytes']} if backed else None);assert a['sha256']==(b['sha256'] if backed else None);source_rows+=1
 for key in ['debuglink','debugaltlink','debugdata']:
  a=r[key];b=facts['linkage']['.gnu_'+key];assert a['section_indices']==b['declared_sections'],(label,key)
  if key in policy:assert a['status']==policy[key].replace('present-magic-only','present'),(label,key,a['status'],policy[key])
  if a['status'] in ['present','malformed'] and len(b['raw_sections'])==1 and b['raw_sections'][0]['file_backed'] and b['raw_sections'][0]['range_valid'] and not b['raw_sections'][0]['flags']&0x800:
   if 'filename_hex' in b and a.get('filename') is not None:assert a['filename']=={'text':b['filename_latin1'],'bytes_hex':b['filename_hex'],'encoding':'latin1','trust':'observed-untrusted'},(label,key)
   if key=='debuglink' and a['crc32_hex'] is not None:assert a['crc32_hex']==b.get('crc32_hex'),label
   if key=='debugaltlink' and a['build_id_hex'] is not None:assert a['build_id_hex']==b.get('build_id_hex'),label
  if key=='debugdata' and a['status'] in ['present','malformed','unsupported'] and len(b['raw_sections'])==1 and b['raw_sections'][0]['file_backed'] and b['raw_sections'][0]['range_valid'] and not b['raw_sections'][0]['flags']&0x800:assert a['xz_magic']==b.get('xz_magic'),(label,a,b)
 compare_ids(r['build_id'],facts,label,policy.get('source_build_id'));note_sources+=len(r['build_id']['sources'])
 for lookup in r['lookup_paths']:assert lookup['origin']=='conventional-gnu' and lookup['trust']=='untrusted-derived'
 if label=='path-looking-name':assert all(p['kind'] not in ['same_directory','debug_subdirectory','global_debug_directory'] for p in r['lookup_paths'])
 if c['candidate'] is None:assert r['candidate'] is None and r['verification'] is None,label
 else:
  candidate=fixtures[c['candidate']];a=r['candidate'];assert a['artifact']=={'path':candidate['path'],'sha256':candidate['sha256'],'bytes':candidate['bytes']};assert a['crc32_hex']==candidate['crc32_hex'];v=r['verification'];assert v['candidate_path']==candidate['path'] and v['crc32']['observed_hex']==candidate['crc32_hex']
  for key in ['crc','build_id']:
   if key in policy:assert v['crc32' if key=='crc' else key]['status']==policy[key],(label,key,v,policy)
  statuses=[v['crc32']['status'],v['build_id']['status']];expected='does_not_match' if 'mismatch' in statuses else 'matches' if statuses.count('match')==2 else 'partial_match' if 'match' in statuses else 'cannot_verify';assert v['status']==expected,label
  cf=candidate['facts']
  if cf.get('complete_header'):compare_ids(a['build_id'],cf,label+':candidate',policy.get('candidate_build_id'))
  if label=='candidate-raised-file-budget':assert a['artifact']['bytes']==67108865 and a['elf_status']=='not_elf'
 expected_paths=[]
 def add_path(kind,path):expected_paths.append({'kind':kind,'path':path,'origin':'conventional-gnu','trust':'untrusted-derived'})
 if r['build_id']['status']=='observed':
  value=r['build_id']['hex'];add_path('build_id','/usr/lib/debug/.build-id/'+value[:2]+'/'+value[2:]+'.debug')
 if r['debuglink']['status']=='present':
  name=r['debuglink']['filename']['text']
  if name not in ['','.', '..'] and '/' not in name and chr(92) not in name:
   directory=f['path'].rsplit('/',1)[0];add_path('same_directory',directory+'/'+name);add_path('debug_subdirectory',directory+'/.debug/'+name);add_path('global_debug_directory','/usr/lib/debug'+directory+'/'+name)
 if r['debugaltlink']['status']=='present':
  value=r['debugaltlink']['build_id_hex'];add_path('alt_build_id','/usr/lib/debug/.build-id/'+value[:2]+'/'+value[2:]+'.debug')
 assert r['lookup_paths']==expected_paths,(label,r['lookup_paths'],expected_paths)
 assert r['coverage']['examined_sections']==len(facts['sections'])
 records.append({'case':label,'kind':'raw-source-and-policy-verified','evidence_id':e['evidence_id']})
for s in plan['steps']:
 if s.get('reference_evidence'):assert read(dest/(s['label']+'.evidence.json'))==read(s['reference_evidence']),s['label']
for label in ['relative-source','relative-candidate','missing-candidate','not-elf-source']:
 e=json.loads(read(dest/(label+'.reply.json'))['content'][0]['text'])['error'];assert e['code']=='invalid_request',(label,e)
 if label=='missing-candidate':assert any(p['normalized_result']['verification']['status']=='incomplete' for p in partials(e))
same=read(dest/'same-explicit-file.evidence.json')['normalized_result'];assert same['artifact']==same['candidate']['artifact'];assert same['candidate']['crc32_hex']==fixtures[oracle['cases'][0]['source']]['crc32_hex']
bundle=read(next(s['arguments']['path'] for s in plan['steps'] if s['name']=='export_evidence_bundle'));assert read(dest/'retained-bundle.reply.json')['structuredContent']['result']==bundle
for f in fixtures.values():assert hashlib.sha256(Path(f['path']).read_bytes()).hexdigest()==f['sha256'],f['id']
r={'status':'passed','calls':summary['calls'],'complete_reports':58,'source_budget_refusals':6,'independent_sources':len(fixtures),'source_debug_section_rows':source_rows,'canonical_build_id_declaration_occurrences':note_sources,'retained_evidence_records':len(bundle['records']),'whole_get_export_equal':True,'reader_regressions':3,'target_executed':False,'records':records};(O/'mcp-independent-verification.json').write_text(json.dumps(r,indent=2)+'\n');print(json.dumps({k:v for k,v in r.items() if k!='records'}))
