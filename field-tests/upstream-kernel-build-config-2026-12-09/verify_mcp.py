"""Independent physical gzip/coordinate/page verification; imports no product modules."""
from pathlib import Path
import hashlib,json,re,struct,zlib
O=Path(__file__).resolve().parent; read=lambda p:json.loads(Path(p).read_text());sha=lambda b:hashlib.sha256(b).hexdigest()
assert sha((O/'oracles.json').read_bytes())=='9826ac3fd27c18cf5b7cfb2fdb87893c7553b4dbdee8b1a4612e9484b768ce10'
j=read(O/'oracles.json');plan=read(O/'mcp-final.plan.json');D=Path(plan['output_dir']);summary=read(D/'summary.json')
assert summary['status']=='completed' and summary['tools']==217 and not summary['verifier_run']['process_lineage']['descendants']
fixtures={f['path']:f for f in j['fixtures']};records=[];spans=members=rows=0
def span(b,loc):
 global spans
 assert 0<=loc['offset']<=len(b)-loc['bytes'];spans+=1
 return b[loc['offset']:loc['offset']+loc['bytes']]
def options(data):
 text=data.decode('utf-8-sig');result=[]
 for line in text.split('\n'):
  line=line.removesuffix('\r')
  if not line.strip():continue
  if line.startswith('#'):
   m=re.fullmatch(r'# (CONFIG_[A-Za-z0-9_]+) is not set',line)
   if m:result.append([m[1],'not_set',None])
   continue
  name,value=line.split('=',1)
  if value in ['y','m']:kind=value
  elif value.startswith('"'):kind='string';value=json.loads(value)
  else:kind='number'
  result.append([name,kind,value])
 return result
def walk(v,file,inner):
 if isinstance(v,dict):
  if isinstance(v.get('offset'),int) and isinstance(v.get('bytes'),int):
   b=file if v.get('space','file')=='file'else inner
   assert b is not None
   span(b,v)
  for c in v.values():walk(c,file,inner)
 elif isinstance(v,list):
  for c in v:walk(c,file,inner)
for c in j['cases']:
 b=Path(c['input']['path']).read_bytes();f=fixtures[c['input']['path']];assert sha(b)==f['sha256']and len(b)==f['bytes']
 reply=read(D/(c['id']+'.reply.json'))
 if not c['expected_success']:
  assert reply['isError'] is True
  error=json.loads(reply['content'][0]['text'])['error'];assert error['code']=='resource_constraint'
  if c['id']not in ['file-budget','sparse-default-budget']:
   partial=error['details']['partial_observation'];assert partial['predicate_type']=='rea.kernel-config-source-read'
   assert partial['normalized_result']['inventory_status']=='unavailable'and partial['subject']['digest']['sha256']==sha(b)
  else:assert 'partial_observation'not in error.get('details',{})
  records.append({'case':c['id'],'expected_capacity_refusal':True});continue
 ev=read(D/(c['id']+'.evidence.json'));r=ev['normalized_result'];e=c['expected'];inner=None
 assert ev['subject']['digest']['sha256']==sha(b)
 assert r['artifact']=={'path':c['input']['path'],'sha256':sha(b),'bytes':len(b)}
 assert r['profile']=='linux-ikconfig-gzip-v1'
 if 'status'in e:assert r['config']['status']==e['status'],c['id']
 if 'coverage'in e:assert r['coverage']['status']==e['coverage'],c['id']
 if 'reason'in e:assert r['config']['reason']==e['reason'],c['id']
 if 'banner'in e:assert r['banner']['status']==e['banner'],c['id']
 if 'omitted_banners'in e:assert r['banner']['omitted_candidates']==e['omitted_banners'],c['id']
 if 'payload'in e:assert r['payload']['status']==e['payload'],c['id']
 if 'stopped_by'in e:assert r['coverage']['stopped_by']==e['stopped_by'],c['id']
 if 'spent'in e:assert r['coverage']['config_inflated_bytes_spent']==e['spent'],c['id']
 if r['payload']['status']=='inflated':
  member=r['payload']['member'];compressed=span(b,member);assert sha(compressed)==member['sha256']
  dec=zlib.decompressobj(31);inner=dec.decompress(compressed)+dec.flush();assert dec.eof and not dec.unused_data
  assert len(inner)==r['payload']['inflated_bytes']and sha(inner)==r['payload']['inflated_sha256']
  assert b[0x202:0x206]==b'HdrS';setup=b[0x1f1]or 4
  assert r['payload']['offset']==(setup+1)*512+struct.unpack_from('<I',b,0x248)[0]
  assert r['payload']['bytes']==struct.unpack_from('<I',b,0x24c)[0]
  assert member['offset']==r['payload']['offset'];members+=1
 if 'inflated_sha256'in e:assert r['payload']['inflated_sha256']==e['inflated_sha256']
 walk(r,b,inner)
 space=inner if inner is not None else b
 if r['banner']['status']=='present':
  text=span(space,r['banner']['location']).decode('latin1');assert text==r['banner']['text']
  end=r['banner']['location']['offset']+r['banner']['location']['bytes'];assert space[end]in [0,10]
 if r['config']['status']=='present':
  cfg=r['config'];assert span(space,cfg['marker'])==b'IKCFG_ST'and span(space,cfg['end_marker'])==b'IKCFG_ED'
  compressed=span(space,cfg['gzip']);dec=zlib.decompressobj(31);raw=dec.decompress(compressed)+dec.flush();assert dec.eof and not dec.unused_data
  assert sha(raw)==cfg['sha256'];members+=1
  all_options=options(raw);selected=[v for v in all_options if c['input'].get('name')is None or v[0]==c['input']['name']]
  offset=c['input'].get('offset',0);limit=c['input'].get('limit',256);page=selected[offset:offset+limit]
  assert cfg['option_count']==len(all_options)and cfg['matched_count']==len(selected)
  assert cfg['offset']==offset and cfg['limit']==limit and cfg['name']==c['input'].get('name')
  assert [[v['name'],v['kind'],v['value']]for v in cfg['entries']]==page,c['id']
  assert all(v['trust']=='target-derived-untrusted'for v in cfg['entries']);rows+=len(page)
  if 'options'in e:assert all_options==e['options']
  if 'config_sha256'in e:assert cfg['sha256']==e['config_sha256']
  if 'returned'in e:assert len(page)==e['returned']
 records.append({'case':c['id'],'evidence_id':ev['evidence_id'],'independent_bytes_and_selection':True})
bundle=read(O/'config-evidence.json');assert read(D/'retained-parent.reply.json')['structuredContent']['result']==bundle
by_id={v['evidence_id']:v for v in bundle['records']}
for s in plan['steps']:
 f=D/(s['label']+'.evidence.json')
 if f.exists():ev=read(f);assert ev==by_id[ev['evidence_id']]
 if s.get('reference_evidence'):assert read(f)==read(s['reference_evidence'])
result={'status':'passed','calls':summary['calls'],'fixtures':len(fixtures),'cases':len(j['cases']),'source_span_checks':spans,'validated_gzip_members':members,'returned_option_rows':rows,'retained_records':len(by_id),'whole_get_export_equal':True,'target_executed':False,'records':records}
(O/'independent-verification.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({k:v for k,v in result.items()if k!='records'}))
