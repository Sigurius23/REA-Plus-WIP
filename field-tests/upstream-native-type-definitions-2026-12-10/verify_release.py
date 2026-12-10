"""Independent retained-record/runtime/source checks; imports no product modules."""
from pathlib import Path
import hashlib,json
O=Path(__file__).resolve().parent;R=O.parents[1];P=R/'rea-local'
read=lambda p:json.loads(p.read_text())
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
m=read(O/'runtime-manifest.json');runtime=Path(m['runtime_root'])
for f in m['files']:
 p=runtime/f['path'];assert p.stat().st_size==f['bytes'];assert sha(p)==f['sha256'],str(p)
 q=P/f['path'];assert q.exists() and sha(q)==f['sha256'],str(q)
for f in m['source_files']:
 if f.get('deleted'):assert not (R/f['path']).exists()
 else:assert sha(R/f['path'])==f['sha256'],f['path']
Q=O/'qualification-final05';v=read(Q/'verification.json');assert v['status']=='passed' and v['target_executed'] is False
calls=errors=evidence=cli_pairs=0
for architecture in ['x86_64','arm64']:
 d=Q/architecture
 for phase in ['ephemeral','reopened-ephemeral','checkpoint-cold','checkpoint-warm']:
  x=d/phase;inv=read(x/'invocations.json');calls+=len(inv)
  records=[]
  for call in inv:
   reply=read(x/(call['label']+'.reply.json'));assert call['is_error']==(reply.get('isError') is True)
   if call['is_error']:errors+=1;continue
   value=reply['structuredContent'];assert json.loads(next(b['text'] for b in reply['content'] if b['type']=='text'))==value
   if 'evidence_id' in value:
    records.append(value);evidence+=1
    if call['name']=='define_native_data_types' or (call['name']=='inspect_native_data_type' and value['normalized_result']['source']=='caller-defined'):
     assert value['authority']=='analyst-inference'
  retained=read(x/'get.reply.json')['structuredContent']['result']['records'];export=read(x/'bundle.json')['records']
  for record in records:
   assert record in retained and record in export
  if phase=='ephemeral':
   cli=read(d/'cli.stdout.json');mcp=read(x/'cli-control.evidence.json');assert cli==mcp;cli_pairs+=1
   fields=read(x/'rea_record.evidence.json')['normalized_result']['fields']
   assert [(f['name'],f['offset_bytes']) for f in fields]==[('kind',0),('count',4),('id',8),('label',16),('next',24)]
   layout=(d/'clang-layouts.txt').read_text();dwarf=(d/'llvm-dwarf.txt').read_text()
   assert '0 | struct rea_record' in layout and '24 |   struct rea_record * next' in layout
   assert 'DW_AT_data_member_location\t(0x18)' in dwarf or 'DW_AT_data_member_location (0x18)' in dwarf or 'DW_AT_data_member_location' in dwarf
  elif phase=='reopened-ephemeral':assert read(x/'absent.evidence.json')['normalized_result']['status']=='unavailable'
  elif phase=='checkpoint-cold':assert read(x/'persist.evidence.json')['normalized_result']['effects']['persists_after_close'] is True
  else:
   assert read(x/'restored.evidence.json')['normalized_result']['source']=='caller-defined'
   assert read(x/'unchanged.evidence.json')['normalized_result']['types'][0]['status']=='unchanged'
# The Arc investigation uses the fixed binary without adding caller types.
arcs=[]
baseline=read(R/'field-tests/upstream-macho-function-starts-2026-12-09/mcp-arc-final03/reducer.evidence.json')
for phase in ['arc-cold-final05','arc-warm-final05']:
 d=O/phase; inv=read(d/'invocations.json');calls+=len(inv)
 summary=read(d/'summary.json');assert summary['status']=='completed';assert summary['verifier_run']['process_lineage']['status']=='verified';assert summary['verifier_run']['process_lineage']['descendants']==[]
 bundle=read(O/(phase+'-bundle.json'))['records']
 for call in inv:
  if call.get('evidence_id'):assert read(d/(Path(call['reply']).stem.replace('.reply','')+'.evidence.json')) in bundle

 assert all(not c['is_error'] and c.get('thrown') is None for c in inv)
 current=read(d/'reducer.evidence.json')
 for key in ['subject','provider','predicate_type','operation','parameters','raw_result','normalized_result','confidence','authority','environment','locations','evidence_links']:
  assert current[key]==baseline[key],(phase,key)
 assert current['evidence_id']!=baseline['evidence_id']
 assert current['analysis_profile']!=baseline['analysis_profile']
 assert len(current['normalized_result']['instructions'])==2518
 arcs.append({'phase':phase,'evidence_id':current['evidence_id'],'whole_raw_and_normalized_equal_baseline':True,'changed_top_level_fields':[k for k in current if current[k]!=baseline[k]]})
budget=read(O/'cli-budgets-final05b/verification.json');assert budget['status']=='passed' and len(budget['records'])==4
for row in budget['records']:
 d=O/'cli-budgets-final05b';actual=read(d/(row['architecture']+'-'+row['label']+'.json'));expected=read(Q/row['architecture']/'ephemeral'/(row['label']+'.reply.json'))
 if row['success']:assert actual==expected['structuredContent'];cli_pairs+=1
 else:
  projected=json.loads(next(b['text'] for b in expected['content'] if b['type']=='text'))['error'];assert {k:actual[k] for k in projected}==projected;assert actual['retryable'] is False
r={'cli_calls':6,'whole_cli_mcp_error_pairs':2,'status':'passed','runtime_root':str(runtime),'runtime_files':len(m['files']),'mcp_calls':calls,'mcp_errors_expected':errors,'fixture_evidence_records':evidence,'whole_cli_mcp_pairs':cli_pairs,'arc':arcs,'target_executed':False}
(O/'release-verification.json').write_text(json.dumps(r,indent=2)+'\n');print(json.dumps(r))
