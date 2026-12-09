"""Independent bytes/LLVM/whole-transcript validation. Imports no REA+ modules."""
from pathlib import Path
import hashlib,json,re,struct,subprocess
O=Path(__file__).resolve().parent;R=O.parents[1];P=R/'rea-local'
def read(p):return json.loads(Path(p).read_text())
def sha(b):return hashlib.sha256(b).hexdigest()
def file_sha(p):
 h=hashlib.sha256()
 with Path(p).open('rb') as f:
  for b in iter(lambda:f.read(1024*1024),b''):h.update(b)
 return h.hexdigest()
m=read(O/'runtime-manifest.json');runtime=Path(m['runtime_root']);assert runtime.name.endswith('attempt03')
for row in m['files']:
 b=(runtime/row['path']).read_bytes();assert len(b)==row['bytes'] and sha(b)==row['sha256'];assert (P/row['path']).read_bytes()==b,row['path']
for row in m['source_files']:
 if row.get('deleted'):assert not (R/row['path']).exists()
 else:assert file_sha(R/row['path'])==row['sha256'],row['path']
oracle=read(O/'oracles.json');compiler=read(O/'compiler-oracles.json');plan=read(O/'mcp-final03.plan.json');d=Path(plan['output_dir']);summary=read(d/'summary.json');assert summary['status']=='completed';assert summary['calls']==58
assert summary['verifier_run']['process_lineage']['status']=='verified' and not summary['verifier_run']['process_lineage']['descendants']
for fixture in oracle['fixtures']:assert Path(fixture['path']).stat().st_size==fixture['bytes'] and file_sha(fixture['path'])==fixture['sha256'],fixture['id']
for c in compiler['cases']:assert file_sha(c['input']['path'])==c['sha256']
assert file_sha(P/'tests/conformance/apple/macho-function-starts.S')==compiler['source_sha256']
subprocess.run(['python3',str(O/'verify_matrix.py'),str(d)],check=True)
records=[];spans=0;deltas=0;data_rows=0
cases=oracle['cases']+compiler['cases'];expected_by_id={c['id']:c for c in cases}
for step in plan['steps']:
 reply=read(d/(step['label']+'.reply.json'));assert reply.get('isError',False)!=step['expect_success'],step['label']
 if not step['expect_success']:
  if step['label'] in ['entry-budget-counts','read-budget-counts']:
   error=json.loads(reply['content'][0]['text'])['error'];assert error['code']=='resource_constraint';assert 'independently of the returned page' in error['remediation']['action'];assert not error['retryable']
  continue
 if step['name'] not in ['inspect_macho_function_starts','inspect_kernel_build_config']:continue
 ev=reply['structuredContent'];records.append(ev)
 if step.get('reference_evidence'):assert ev==read(step['reference_evidence']),step['label']
 if step['name']!='inspect_macho_function_starts':continue
 r=ev['normalized_result'];c=expected_by_id[step['label']];expected=c['expected'];lo=r['selected_slice']['offset'] if r['selected_slice'] else 0
 with Path(c['input']['path']).open('rb') as f:
  def get(off,size):f.seek(off);b=f.read(size);assert len(b)==size;return b
  head=get(lo,28);le=struct.unpack('<I',head[:4])[0] in [0xfeedface,0xfeedfacf];order='<' if le else '>';h=struct.unpack(order+'7I',head);bits=64 if h[0]==0xfeedfacf else 32
  assert r['bits']==bits and r['byte_order']==('little' if le else 'big');assert (r['cpu_type'],r['cpu_subtype'],r['file_type'])==h[1:4]
  for row in r['starts']:
   b=get(row['encoded']['offset'],row['encoded']['bytes']);n=0
   for index,v in enumerate(b):n|=(v&127)<<(7*index);assert (v&128)!=0 or index==len(b)-1
   assert b[-1]<128 and n==int(row['encoded']['delta'],16);assert 0<n<2**64;deltas+=1;spans+=1
  for row in r['data_in_code_entries']:
   raw=struct.unpack(order+'IHH',get(row['source']['offset'],8));assert raw==(row['offset'],row['length'],row['raw_kind']);data_rows+=1;spans+=1
  for key in ['function_starts','data_in_code']:
   loc=r[key]['location']
   if loc:assert loc['offset']>=lo and loc['offset']+loc['bytes']<=lo+(r['selected_slice']['bytes'] if r['selected_slice'] else r['artifact']['bytes']);spans+=1
 if 'llvm_data' in expected:assert [{k:row[k] for k in ['offset','length','kind']} for row in r['data_in_code_entries']]==expected['llvm_data']
retained=read(d/'get.reply.json')['structuredContent']['result'];exported=read(O/'final03-evidence.json');assert retained==exported
for ev in records:assert any(r==ev for r in exported['records']),ev['evidence_id']
cli=read(O/'cli-final03/verification.json');assert cli['status']=='passed' and cli['calls']==54;assert cli['whole_evidence_pairs']==42 and cli['whole_error_pairs']==12
assert cli['verifier_run']['process_lineage']['status']=='verified' and not cli['verifier_run']['process_lineage']['descendants']
for row in cli['records']:
 if row['case']=='portable':continue
 got=read(O/'cli-final03'/(row['case']+'.json'));expected=read(d/(row['case']+'.reply.json'))
 if row.get('whole_evidence_equal'):assert got==expected['structuredContent']
arc=O/'mcp-arc-final03';arc_summary=read(arc/'summary.json');assert arc_summary['status']=='completed' and arc_summary['calls']==8
assert arc_summary['verifier_run']['process_lineage']['status']=='verified' and not arc_summary['verifier_run']['process_lineage']['descendants']
llvm=[hex(int(line,16)) for line in (O/'arc.llvm-starts.txt').read_text().splitlines() if re.fullmatch('[0-9a-f]{16}',line)];observed=(O/'arc-observed-starts-final03.txt').read_text().splitlines();assert observed==llvm and len(observed)==271299
full=read(O/'arc-full-provider-final03.json');assert full['status']=='passed';assert full['runtime_root']==str(runtime) and full['runtime_manifest_sha256']==file_sha(O/'runtime-manifest.json');assert full['vector_sha256']==file_sha(O/'arc-observed-starts-final03.txt')
for label,offset,limit in [('counts',0,0),('first-page',0,64),('reducer-page',109008,8),('last-page',271295,8)]:
 r=read(arc/(label+'.evidence.json'))['normalized_result'];assert r['coverage']['status']=='complete' and r['coverage']['total_starts']==len(llvm) and r['coverage']['total_data_in_code']==0
 assert [s['vmaddr'] for s in r['starts']]==llvm[offset:offset+limit];assert r['coverage']['parser_read_bytes']==369096
 with (P/'.cache/arc-fixed-inputs-2026-11-13/Arc-arm64').open('rb') as f:
  for row in r['starts']:
   f.seek(row['encoded']['offset']);b=f.read(row['encoded']['bytes']);n=sum((v&127)<<(7*k) for k,v in enumerate(b));assert n==int(row['encoded']['delta'],16)
   prev=int(llvm[row['index']-1],16) if row['index'] else 0x100000000;assert prev+n==int(row['vmaddr'],16);deltas+=1;spans+=1
assert llvm[109008]=='0x1012a571c'
old=read(O.parent/'upstream-instruction-search-2026-12-09/mcp-arc-warm/reducer.evidence.json');assert read(arc/'reducer.evidence.json')==old
assert file_sha(P/'.cache/arc-fixed-inputs-2026-11-13/Arc-arm64')=='6056139d78d9be98d2da8e64b2e7aab7c2946a130df392fa19af39a77963d578'
package=next(json.loads(line) for line in reversed((O/'package-check.log').read_text().splitlines()) if line.startswith('{"verifier_run"'));assert package['mcpTools']==219 and package['mcpPrompts']==6
report={'status':'passed','runtime_files':len(m['files']),'main_mcp_calls':58,'arc_mcp_calls':8,'cli_calls':54,'whole_cli_mcp_evidence_pairs':42,'whole_cli_mcp_error_pairs':12,'whole_historical_kernel_evidence_pairs':6,'retained_records':len(exported['records']),'source_span_checks':spans,'raw_delta_checks':deltas,'raw_data_entry_checks':data_rows,'arc':{'starts':len(observed),'complete_provider_vector_equals_llvm':True,'public_pages_equal_llvm':True,'vector_sha256':full['vector_sha256'],'reducer_index':109008,'whole_reducer_evidence_equal':True,'reducer_evidence_id':old['evidence_id'],'target_executed':False},'package_tools':219,'package_prompts':6,'target_executed':False}
b=(json.dumps(report,indent=2)+'\n').encode();(O/'independent-verification.json').write_bytes(b);print(json.dumps({'status':'passed','sha256':sha(b),'report':report}))
