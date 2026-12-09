"""Independent transcript/LLVM/identity checks; imports no REA+ modules."""
from pathlib import Path
import hashlib,json,re,sys
O=Path(__file__).resolve().parent;R=O.parents[1];P=R/'rea-local'
def read(p):return json.loads(Path(p).read_text())
def sha(b):return hashlib.sha256(b).hexdigest()
def llvm_rows(text,arm):
 rows=[]
 for line in text.splitlines():
  m=re.fullmatch(r'\s*([0-9a-f]+):\s+([0-9a-f ]+)\t(.*)',line)
  if not m:continue
  raw=m[2].replace(' ','');bs=bytes.fromhex(raw)
  if arm:bs=bs[::-1]
  rows.append({'address':hex(int(m[1],16)),'bytes':bs.hex(),'text':m[3]})
 return rows
manifest=read(O/'runtime-manifest.json');runtime=Path(manifest['runtime_root']);assert runtime.name.endswith('attempt03')
for row in manifest['files']:
 b=(runtime/row['path']).read_bytes();assert len(b)==row['bytes'] and sha(b)==row['sha256'],row['path']
 assert (P/row['path']).read_bytes()==b,'shipping runtime differs '+row['path']
for row in manifest['source_files']:
 if row.get('deleted'):assert not (R/row['path']).exists()
 else:assert sha((R/row['path']).read_bytes())==row['sha256'],row['path']
real=O/'real-final03';proof=read(real/'verification.json');assert proof['status']=='passed';assert proof['target_executed'] is False
assert proof['verifier_run']['process_lineage']['status']=='verified' and proof['verifier_run']['process_lineage']['descendants']==[]
summary=[];total_calls=0
for arch in ['x86_64','arm64']:
 d=real/arch;oracle=read(d/'oracle.json');binary=d/'fixture.dylib';assert sha(binary.read_bytes())==oracle['target_sha256'];rows=llvm_rows((d/'llvm-objdump.txt').read_text(),arch=='arm64');assert len(rows)==9
 def evidence(label):return read(d/(label+'.evidence.json'))
 def result(label):return evidence(label)['normalized_result']
 allrows=result('all');assert allrows['complete'] and allrows['searched']['instructions']==9
 assert [{k:m[k] for k in ['address','bytes']} for m in allrows['matches']]==[{k:m[k] for k in ['address','bytes']} for m in rows]
 assert result('raised-match-limit')['matches']==allrows['matches']
 assert result('body-before')==result('body-after')
 calls=read(d/'invocations.json');total_calls+=len(calls)
 pages=[result(c['label']) for c in calls if c['label'].startswith('page-')]
 assert sum(v['searched']['instructions'] for v in pages)==9
 assert [m['address'] for v in pages for m in v['matches']]==[m['address'] for m in rows]
 budget=[result(c['label']) for c in calls if c['label'].startswith('budget-')];assert sum(v['searched']['instructions'] for v in budget)==9
 assert all(not v['matches'] and v['searched']['instructions']<=v['budget']['max_instructions'] for v in budget)
 assert all(v['truncated'] and not v['complete'] for v in budget[:-1]);assert budget[-1]['complete'] and not budget[-1]['truncated']
 scalar=result('scalar')['matches'][0];assert scalar['address']==rows[0]['address'];assert scalar['matched_scalar']['unsigned']==('0x1234' if arch=='arm64' else '0xfedcba9876543210')
 if arch=='x86_64':assert scalar['matched_scalar']['signed']==str(0xfedcba9876543210-(1<<64))
 compound=result('text-and-scalar')['matches'][0];assert compound['matched_operand']!=compound['matched_text_operand']
 assert not result('address-is-not-scalar')['matches'];assert result('and-negative')['complete'] and not result('and-negative')['matches']
 for label in ['all','scalar','budget-first','masked']:
  value=read(d/('cli-'+label+'.json'));value=value.get('data',value);assert value==evidence(label)
 retained=read(d/'get.reply.json')['structuredContent']['result'];exported=read(d/'final.bundle.json');records={r['evidence_id']:r for r in exported['records']}
 for f in d.glob('*.evidence.json'):
  v=read(f);assert records[v['evidence_id']]==v
  if v['operation']=='search_instructions':assert any(r==v for r in retained['records'])
 for label in ['stale-cursor','changed-query-cursor']:
  reply=read(d/(label+'.reply.json'));error=json.loads(reply['content'][0]['text'])['error'];assert error['code']=='invalid_request' and error['details']['issues'][0]['path']==['cursor']
 summary.append({'architecture':arch,'mcp_calls':len(calls),'llvm_instruction_matches':9,'cli_whole_evidence_pairs':4,'retained_records':len(records),'fixture_sha256':oracle['target_sha256']})
arc=O/'mcp-arc';old=read(O.parent/'upstream-kernel-build-config-2026-12-09/mcp-arc/reducer.evidence.json');new=read(arc/'reducer.evidence.json');assert new['normalized_result']==old['normalized_result'];assert new['raw_result']==old['raw_result'];assert new['subject']==old['subject'];assert new['provider']==old['provider'];assert new['parameters']==old['parameters'];assert new['limitations']==old['limitations']
assert new['evidence_id']!=old['evidence_id'];assert new['analysis_profile']['parameters']['instruction_search_evidence']=='listing-query-page-v1'
arcrows=llvm_rows((O/'arc-range-00.llvm.txt').read_text(),True);assert len(arcrows)==2518
matches=[];examined=0
for i in range(10):
 v=read(arc/f'all-{i:02d}.evidence.json')['normalized_result'];matches+=v['matches'];examined+=v['searched']['instructions'];assert not v['truncated'];assert v['complete']==(i==9)
 assert (v['next_cursor'] is None)==(i==9)
assert examined==2518
assert [{k:m[k] for k in ['address','bytes']} for m in matches]==[{k:m[k] for k in ['address','bytes']} for m in arcrows]
returns=read(arc/'returns.evidence.json')['normalized_result'];expected=[m['address'] for m in arcrows if re.match(r'^ret(?:\s|$)',m['text'])];assert [m['address'] for m in returns['matches']]==expected
assert returns['complete'] and returns['searched']['instructions']==2518
v=read(arc/'budget32.evidence.json')['normalized_result'];assert v['searched']['instructions']==32 and v['truncated'] and not v['complete'] and not v['matches']
assert read(arc/'summary.json')['status']=='completed';lineage=read(arc/'summary.json')['verifier_run']['process_lineage'];assert lineage['status']=='verified' and lineage['descendants']==[]
arc_binary=Path(new['subject']['local_path']);assert sha(arc_binary.read_bytes())==new['subject']['digest']['sha256']
# Name the actual profile changes; do not pretend bridge/checkpoint identity stayed equal.
def differences(a,b,path=''):
 if isinstance(a,dict) and isinstance(b,dict):
  return [x for k in sorted(a.keys()|b.keys()) for x in differences(a.get(k),b.get(k),path+'/'+k)]
 return [] if a==b else [path]
delta=differences(old['analysis_profile'],new['analysis_profile']);assert delta
warm=O/'mcp-arc-warm';w=read(warm/'reducer.evidence.json');assert w['normalized_result']==new['normalized_result'] and w['raw_result']==new['raw_result'];assert w['subject']==new['subject'];assert w['analysis_profile']['parameters']['checkpoint']['source'] is not None
assert read(warm/'returns.evidence.json')['normalized_result']==returns
err=json.loads(read(warm/'cold-profile-cursor.reply.json')['content'][0]['text'])['error'];assert err['code']=='invalid_request' and err['details']['issues'][0]['path']==['cursor']
wsummary=read(warm/'summary.json');assert wsummary['status']=='completed';assert wsummary['verifier_run']['process_lineage']['status']=='verified' and wsummary['verifier_run']['process_lineage']['descendants']==[]
backup=read(O/'arc-checkpoint-backup.json');assert backup['metadata']['source']==w['analysis_profile']['parameters']['checkpoint']['source']
for base in [backup['backup_directory'],backup['source_directory']]:
 f=Path(base)/backup['metadata']['source']['file'];h=hashlib.sha256()
 with f.open('rb') as stream:
  for chunk in iter(lambda:stream.read(1024*1024),b''):h.update(chunk)
 assert h.hexdigest()==backup['metadata']['source']['sha256'] and f.stat().st_size==backup['program_bytes']
assert read(O/'cli-inputs/verification.json')['status']=='passed'
package_log=(O/'package-check.log').read_text().splitlines();package=next(json.loads(line) for line in reversed(package_log) if line.startswith('{"verifier_run"'));assert package['mcpTools']==218 and package['mcpPrompts']==6
report={'status':'passed','runtime_files':len(manifest['files']),'fixtures':summary,'mcp_calls':total_calls,'cli_whole_evidence_pairs':8,'arc':{'mcp_calls':len(read(arc/'invocations.json')),'instruction_addresses_and_bytes_equal_llvm':len(matches),'reducer_raw_and_normalized_equal':True,'prior_evidence_id':old['evidence_id'],'cold_evidence_id':new['evidence_id'],'current_warm_evidence_id':w['evidence_id'],'warm_mcp_calls':len(read(warm/'invocations.json')),'cold_profile_cursor_rejected_on_warm_restore':True,'checkpoint_backup_verified':True,'profile_changed_paths':delta,'return_matches':len(expected),'target_executed':False},'package_tools':218,'package_prompts':6,'target_executed':False}
b=(json.dumps(report,indent=2)+'\n').encode();(O/'independent-verification.json').write_bytes(b);print(json.dumps({'status':'passed','sha256':sha(b),'mcp_calls':total_calls,'arc_instructions':len(matches),'profile_changes':delta}))
