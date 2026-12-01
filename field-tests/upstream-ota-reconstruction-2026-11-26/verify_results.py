"""Authenticate frozen code, public semantics and independent byte/write-map oracles."""
from pathlib import Path
import hashlib,json,sys
O=Path(__file__).resolve().parent;R=O.parents[1]
load=lambda p:json.loads(p.read_text());sha=lambda b:hashlib.sha256(b).hexdigest()
def file_sha(p):
 h=hashlib.sha256()
 with p.open('rb') as f:
  for b in iter(lambda:f.read(1024*1024),b''):h.update(b)
 return h.hexdigest()
def lineage(r):assert r['process_lineage']['status']=='verified' and r['process_lineage']['descendants']==[]
def ev(label):return load(O/'mcp-carriers'/(label+'.evidence.json'))
def inv(label):return ev(label)['normalized_result']['substeps'][0]['evidence']['normalized_result']
def root_meta(g):return next(o['format_metadata'] for o in g['occurrences'] if o['logical_path']=='.')
def error(label):return json.loads(next(x['text'] for x in load(O/'mcp-carriers'/(label+'.reply.json'))['content'] if x['type']=='text'))['error']
m=load(O/'runtime-manifest.json');assert len(m['files'])==1953
for row in m['files']:
 p=Path(m['runtime_root'])/row['path'];assert p.stat().st_size==row['bytes'] and file_sha(p)==row['sha256'],str(p)
for row in m['source_files']:assert file_sha(R/row['path'])==row['sha256'],row['path']
f=load(O/'fixture-receipt.json');assert f['target_executed'] is False and len(f['files'])==26
fixtures={row['name']:row for row in f['files']}
for row in f['files']:
 b=bytes.fromhex(row['hex']);assert len(b)==row['bytes'] and sha(b)==row['sha256'] and Path(row['path']).read_bytes()==b
 for value in row['expect']['regions'].values():
  if value['offset'] is not None:assert b[value['offset']:value['offset']+len(bytes.fromhex(value['hex']))].hex()==value['hex']
p=O/'mcp-carriers';s=load(p/'summary.json');assert (s['status'],s['calls'],s['successful'],s['errors'])==('completed',146,101,45);lineage(s['verifier_run']);lineages=[s['verifier_run']]
plan=load(O/'mcp-carriers.plan.json');calls=load(p/'invocations.json');assert len(calls)==len(plan['steps'])
for expected,actual in zip(plan['steps'],calls):
 assert expected['name']==actual['name'] and expected['arguments']==actual['arguments'] and actual['thrown'] is None and expected['expect_success'] is (not actual['is_error'])
images=0
for row in f['files']:
 label=row['name'].removesuffix('.bin');expected=row['expect'];base=inv(label+'-stored');fm=root_meta(base)
 assert base['manifest']['root_sha256']==row['sha256'] and base['manifest']['root_format']=='android-ota-payload' and base['integrity_contradictions']==[]
 assert fm['partition_images_reconstructed'] is False and 'reconstructed_partition' not in fm and all(not p['partition_image_reconstructed'] for p in fm['partitions'])
 stored={o['logical_path']:o for o in base['occurrences'] if o['logical_path']!='.'};assert stored.keys()==expected['regions'].keys()
 for name,entry in stored.items():
  want=expected['regions'][name];n=len(bytes.fromhex(want['hex']));assert entry['source_location']==({'offset':want['offset'],'length':n} if n else None)
 if expected.get('refusal'):
  for suffix in ['inspect','extract']:
   e=error(label+'-'+suffix)
   if expected['refusal']=='output-admission':assert e['code']=='resource_constraint' and 'max_firmware_output_bytes' in json.dumps(e)
   else:assert e['code']=='artifact_operation_failed' and e['details']['reason'] in ['format','unavailable']
  continue
 images+=1;g=inv(label+'-inspect');actual=root_meta(g);index=expected['partition_index'];want=expected['reconstructed_region'];image=next(o for o in g['occurrences'] if o['logical_path']==want['path']);proof=image['format_metadata']
 assert ev(label+'-inspect')['parameters']['android_ota_partition_index']==index
 assert image['source_location'] is None and proof['kind']=='android-ota-partition-image' and proof['coverage']=='complete'
 assert proof['sha256']==want['sha256']==sha(bytes.fromhex(want['hex'])) and proof['output_size']==want['bytes']
 assert proof['name']=={'value':expected['selected_name_utf8'],'bytes_hex':expected['selected_name_hex']} and proof['operation_order']=='manifest-order-last-write-wins'
 assert proof['signatures_verified'] is False and proof['source_hashes_verified'] is False
 assert actual['reconstructed_partition']['partition_index']==index and actual['partition_images_reconstructed'] is True
 for part in actual['partitions']:assert part['partition_image_reconstructed'] is (part['index']==index)
 status='invalid' if expected.get('integrity_failure')=='partition' else 'unverified' if label=='unverified-short-partition-hash' else 'valid'
 assert proof['partition_hash']['status']==status and proof['partition_hash']['observed_hex']==want['sha256']
 assert actual['partitions'][index]['new_partition_info']['hash_verified'] is (status=='valid')
 writes=[w for w in proof['writes'] if w['length']>0];assert len(writes)==len(expected['expected_writes'])
 for a,b in zip(writes,expected['expected_writes']):
  assert (a['operation_index'],a['extent_index'],a['type_code'],a['destination_offset'],a['length'],a['source_offset'])==(b['operation_index'],b['extent_index'],b['type_code'],b['destination_offset'],b['length'],b['carrier_offset'])
  assert a['source_length']==(a['length'] if a['type_code']==0 else 0)
 assert proof['overlap_write_bytes']==sum(w['length'] for w in writes)-want['bytes']
 if label.startswith('clipped-'):assert any(w['clipped_block_bytes']>0 for w in proof['writes'])
 if expected.get('integrity_failure'):
  assert 'observed-untrusted' in ' '.join(g['limitations'])
  for op in ['inspect_artifact','extract_artifact']:assert error(label+'-strict-'+op)['details']['reason']=='integrity'
assert images==10
for key in ['max_firmware_output_bytes','max_firmware_hash_bytes','max_firmware_metadata_bytes','max_firmware_elements']:
 e=error('full-'+key);assert e['code']=='resource_constraint' and key in json.dumps(e) and 'unchanged' in e['remediation']['action']
assert error('full-max_firmware_hash_bytes')['details']['resource']=='cpu'
for label in ['full-max_firmware_runs','output-without-selector','wrong-format-selector','wrong-format-output']:assert error(label)['code']=='invalid_request'
assert error('unknown-partition')['details']['reason']=='unavailable'
if '--semantic-only' in sys.argv:
 print(json.dumps({'status':'passed','phase':'frozen-code-and-mcp-semantic-oracles','images':images}));raise SystemExit(0)
cli=load(O/'cli/verification.json');assert cli['status']=='passed' and len(cli['records'])==27;lineage(cli['verifier_run']);lineages.append(cli['verifier_run'])
assert sum(r.get('exact_mcp_evidence_equal',False) for r in cli['records'])==16 and sum(r.get('normalized_manifest_and_files_equal',False) for r in cli['records'])==6
for row in cli['records']:
 if row.get('exact_mcp_evidence_equal'):assert load(O/'cli'/(row['label']+'.json'))==ev(row['label'])
readbacks=load(O/'extracted-readback.json');assert len(readbacks)==16 and sum(len(r['files']) for r in readbacks)==91
for row in readbacks:
 expected=fixtures[row['source_file']]['expect'];wanted={k:v['hex'] for k,v in expected['regions'].items()};wanted[expected['reconstructed_region']['path']]=expected['reconstructed_region']['hex']
 assert {v['relative_path']:v['hex'] for v in row['files']}==wanted,row['label']
 for v in row['files']:
  b=bytes.fromhex(v['hex']);assert len(b)==v['bytes_written'] and sha(b)==v['sha256']
compat=load(O/'compatibility/verification.json');assert compat['status']=='passed' and len(compat['records'])==31;lineage(compat['verifier_run']);lineages.append(compat['verifier_run'])
for row in compat['records']:assert load(O/'compatibility'/(row['label']+'.json'))==load(Path(row['expected']))
a=load(O/'mcp-arc/summary.json');assert (a['calls'],a['successful'],a['errors'])==(4,4,0);lineage(a['verifier_run']);lineages.append(a['verifier_run'])
arc=load(O/'mcp-arc/reducer.evidence.json');assert arc==load(R/'field-tests/upstream-android-firmware-2026-11-26/mcp-arc/reducer.evidence.json');assert arc['evidence_id']=='ev_1bea31a590d22c0700ef16b5f4f6d0444fff488bb873e1a73b31e8767677ba45' and len(arc['normalized_result']['instructions'])==2518
if '--public-only' in sys.argv:
 print(json.dumps({'status':'passed','phase':'public-protocols-oracles-and-compatibility','images':images,'readback_files':91,'historical_evidence':31,'arc_evidence_unchanged':True}));raise SystemExit(0)
h=load(O/'history-verification.json');assert h['status']=='passed' and len(h['snapshots'])==37
package=json.loads(next(line for line in reversed((O/'package.log').read_text().splitlines()) if line.startswith('{"verifier_run"')));assert package['mcpTools']==208 and package['mcpPrompts']==6;lineage(package['verifier_run']);lineages.append(package['verifier_run'])
assert '385 passed' in (O/'tests.log').read_text() and 'Architecture guards passed' in (O/'check.log').read_text() and '1000 test files exactly once' in (O/'discovery.log').read_text()
report={'status':'passed','completed_client_date':'2026-12-01','public_capture_date':'2026-11-26','runtime_files':len(m['files']),'source_commitments':len(m['source_files']),'qualified_mcp':{'calls':150,'successes':105,'expected_refusals':45},'cli_calls':58,'cli_full_evidence_pairs':16,'historical_firmware_full_evidence_pairs':31,'extraction_manifest_file_pairs':6,'verified_readback_files':91,'reconstruction_oracles':10,'arc':{'complete_evidence_unchanged':True,'evidence_id':arc['evidence_id'],'instruction_count':2518},'historical_snapshots':37,'lineages':lineages,'target_executed':False}
(O/'verification.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({k:v for k,v in report.items() if k!='lineages'}))
