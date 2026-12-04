"""Verify public captured facts against independent source oracles, without REA+ imports."""
from pathlib import Path
import hashlib,json,re,sys
OUT=Path(__file__).resolve().parent
plan_path=Path(sys.argv[1]) if len(sys.argv)>1 else OUT/'matrix-attempt01.plan.json'
plan=json.loads(plan_path.read_text());dest=Path(plan['output_dir']);receipt=Path(plan['oracle_receipt'])
assert hashlib.sha256(receipt.read_bytes()).hexdigest()==plan['oracle_receipt_sha256']
oracle=json.loads(receipt.read_text());fixtures={x['id']:x for x in oracle['fixtures']}
summary=json.loads((dest/'summary.json').read_text());assert summary['status']=='completed',summary
calls=json.loads((dest/'invocations.json').read_text());assert len(calls)==len(plan['steps'])
assert summary['verifier_run']['process_lineage']['status']=='verified'
assert summary['verifier_run']['process_lineage']['descendants']==[]
checks=[]
def sha(b):return hashlib.sha256(b).hexdigest()
def admission(f,entry=None):
 return {'architecture':'powerpc','fileBytes':f['bytes'],'entryPoint':hex(f['entry_point']),
  'entryPointSource':'dol-header',**({} if entry is None else {'requestedEntryPoint':entry}),
  'header':{'rawHeaderHex':f['raw_header_hex'],'sections':[{'kind':s['kind'],'index':s['index'],
   'fileOffset':s['file_offset'],'address':s['address'],'size':s['size']} for s in f['sections']],
   'bss':f['bss'],'bssGaps':f['bss_gaps'],'bssOverlaps':f['bss_overlaps'],'entryPoint':f['entry_point']}}
for step,call in zip(plan['steps'],calls):
 assert step['name']==call['name'] and step['arguments']==call['arguments']
 spec=step['oracle'];category=spec['category'];f=fixtures[spec['fixture']]
 reply=json.loads((dest/call['reply']).read_text());label=step['label']
 if not step['expect_success']:
  assert reply['isError'] is True,label
  if step.get('expect_input_valid',True):
   error=json.loads(reply['content'][0]['text'])['error'];assert error['code'],label
  else:assert not call['input_schema_valid'],label
  checks.append({'label':label,'kind':category,'typed_refusal':True});continue
 assert not call['is_error'] and call['thrown'] is None,label
 if not call.get('evidence_id'):continue
 evidence=json.loads((dest/(label+'.evidence.json')).read_text());r=evidence['normalized_result']
 assert evidence['subject']['digest']['sha256']==f['sha256'],label
 binding=admission(f,spec.get('entry_point'))
 assert evidence['subject']['gamecube_dol']==binding,label
 assert evidence['analysis_profile']['parameters']['gamecube_dol']==binding,label
 assert evidence['analysis_profile']['parameters']['dol_section_permissions']=='analysis-convention-text-rx-data-bss-rw',label
 if category=='image':
  assert r['status']=='verified' and r['format']=='gamecube-dol',label
  assert r['gamecube_dol']==binding and all(c['matched'] for c in r['checks']),label
  o=r['observations'];assert o['language_id']=='PowerPC:BE:32:default' and o['compiler_spec_id']=='default'
  assert o['executable_format']=='Raw Binary' and o['image_base']=='0x0' and o['default_address_space']=='ram'
  assert len(o['source_files'])==1 and o['source_files'][0]['size']==f['bytes']
  assert o['source_files'][0]['original_sha256']==o['source_files'][0]['modified_sha256']==f['sha256']
  expected=[]
  for s in f['sections']:
   expected.append({'start':hex(s['address']),'end':hex(s['address']+s['size']-1),'length':s['size'],
    'address_space':'ram','initialized':True,'loaded':True,'overlay':False,'source_file_index':0,
    'file_offset':s['file_offset'],'sha256':s['sha256'],'readable':True,'writable':s['kind']=='data','executable':s['kind']=='text'})
  for g in f['bss_gaps']:
   expected.append({'start':hex(g['address']),'end':hex(g['address']+g['size']-1),'length':g['size'],
    'address_space':'ram','initialized':False,'loaded':True,'overlay':False,'source_file_index':None,
    'file_offset':None,'sha256':None,'readable':True,'writable':True,'executable':False})
  measured=[{k:m[k] for k in expected[0]} for m in o['mappings']]
  assert sorted(measured,key=lambda m:m['start'])==sorted(expected,key=lambda m:m['start']),label
  assert o['entry_points']==[hex(f['entry_point'])] and o['relocations']==[],label
 elif category=='bytes':
  s=next(s for s in f['sections'] if s['kind']==spec['section_kind'] and s['index']==spec['section_index'])
  assert r=={'address':hex(s['address']),'requested_bytes':s['size'],'returned_bytes':s['size'],'bytes_hex':s['hex'],'complete':True},label
 elif category=='offset':assert r['file_offset']==spec['expected_offset'],label
 elif category in ['entry-instructions','instructions']:
  fn=next(fn for fn in f['functions'] if (fn['name']==spec['function'] if category=='instructions' else fn['address']==f['entry_point']))
  assert r['procedure']['address']==hex(fn['address']) and r['procedure']['body']['total_bytes']==fn['size'],label
  lines=r['instructions'];assert len(lines)==fn['size']//4,label
  assert [int(line.split(':',1)[0],16) for line in lines]==list(range(fn['address'],fn['address']+fn['size'],4)),label
  if fn['name']=='call_add3':assert any('bl '+hex(f['direct_call']['target_address']) in line for line in lines),label
  elif fn['name'].startswith('tail_return42') or fn['name']=='return42':assert any('0x2a' in line for line in lines) and lines[-1].endswith('blr'),label
 elif category in ['entry-pseudo','pseudo']:
  assert isinstance(r,str) and r.strip(),label
  fn=next(fn for fn in f['functions'] if (fn['name']==spec['function'] if category=='pseudo' else fn['address']==f['entry_point']))
  name=fn['name']
  if name=='call_add3':assert 'FUN_'+format(f['direct_call']['target_address'],'x')+'(' in r,label
  elif name.startswith('tail_return42') or name=='return42':assert re.search(r'return\s+(?:0x2a|42)\s*;',r),label
  elif name=='add_double':assert 'double' in r and 'return param_1 + param_2;' in r,label
  elif name=='add3':assert 'return param_1 + 3;' in r,label
  elif name=='memory_add7':assert 'int *param_1' in r and '*param_1 = iVar1 + 7;' in r and 'return iVar1 + 7;' in r,label
  elif name=='abs_value':assert 'param_1 < 0' in r and 'param_1 = -param_1;' in r,label
  elif name=='store_double':assert 'double *param_2' in r and '*param_2 = *param_2 + param_1;' in r,label
  else:raise AssertionError(name)
 else:raise AssertionError(category)
 checks.append({'label':label,'kind':category,'evidence_id':evidence['evidence_id']})
for f in oracle['fixtures']:
 bytes_=Path(oracle['binary_directory'],f['filename']).read_bytes()
 assert len(bytes_)==f['bytes'] and sha(bytes_)==f['sha256'],f['id']
report={'status':'passed','plan':plan_path.name,'calls':len(calls),'successful':summary['successful'],'refusals':summary['errors'],
 'evidence_records':sum(bool(c.get('evidence_id')) for c in calls),'checks':checks,'fixture_source_readbacks':len(fixtures),
 'oracle_receipt_sha256':plan['oracle_receipt_sha256'],'owned_descendants':[],'target_executed':False}
(dest/'independent-verification.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps({k:v for k,v in report.items() if k!='checks'}))
