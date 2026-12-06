"""Select public regressions for affected import modes, retaining exact byte authority."""
from pathlib import Path
import copy,hashlib,json,tempfile
O=Path(__file__).resolve().parent;R=O.parents[1];read=lambda p:json.loads(p.read_text());runtime=read(O/'runtime-manifest.json')['runtime_root'];prior=O.with_name('upstream-mips-recordless-2026-12-06');soft_study=O.with_name('upstream-mips-soft-float-2026-12-06');owned=Path(tempfile.mkdtemp(prefix='rea-recordless-history-'));records=[]
configs=[
 ('legacy',prior/'matrix-attempt02.plan.json',prior/'fixture-oracles.json',['mips1-little-recordless-open','mips32-big-recordless-open']),
 ('gnu',prior/'gnu-regression.plan.json',O.with_name('upstream-mips-legacy-2026-12-05')/'fixture-oracles.json',['mips32r2-little-modern-double-open','mips32r2-big-modern-double-open','mips32r2-little-gnu-double-open','mips32r2-big-gnu-fpxx-open']),
 ('soft',prior/'soft-regression.plan.json',soft_study/'fixture-oracles.json',['mips32r2-little-modern-soft-open','mips32r2-big-modern-soft-open']),
 ('riscv',prior/'riscv-regression.plan.json',O.with_name('upstream-riscv-attributes-2026-12-04')/'fixture-oracles.json',['rv32-soft-open','rv64-double-open']),
 ('powerpc',prior/'powerpc-regression.plan.json',O.with_name('upstream-powerpc-2026-12-03')/'fixture-oracles.json',['ppc32-be-open']),
 ('dol',prior/'dol-regression.plan.json',O.with_name('upstream-dol-2026-12-04')/'fixture-oracles.json',['dol-sparse-bss-open']),
 ('raw',O.with_name('upstream-raw-images-2026-12-02')/'mcp-raw-final.plan.json',O.with_name('upstream-raw-images-2026-12-02')/'fixture-receipt.json',['canonical-x86_64-open','canonical-m68k-open'])]
for family,source,receipt,wanted in configs:
 old=read(source);oracle=read(receipt);byname={f.get('filename',f.get('name')):f for f in oracle.get('fixtures',oracle.get('files',[]))};steps=[];current=None;groups={}
 for s in old['steps']:
  if s['name']=='open_binary':current=s['label'];groups[current]=[]
  if current is not None:groups[current].append(s)
  if s['name']=='close_binary':current=None
 for label in wanted:
  group=groups[label];opened=copy.deepcopy(group[0]);f=byname[Path(opened['arguments']['path']).name];b=bytes.fromhex(f['hex']);assert len(b)==f['bytes'] and hashlib.sha256(b).hexdigest()==f['sha256'];selected=Path(opened['arguments']['path'])
  reused=selected.exists()
  if not reused:
   selected=owned/(family+'-'+selected.name);selected.write_bytes(b);opened['arguments']['path']=str(selected)
  assert selected.read_bytes()==b
  records.append({'family':family,'filename':Path(opened['arguments']['path']).name,'selected_path':str(selected.resolve()),'bytes':len(b),'sha256':f['sha256'],'source_receipt':str(receipt),'historical_path_reused':reused})
  opened['arguments'].pop('snapshot_path',None);steps.append(opened)
  if family=='dol':chosen=[s for s in group[1:] if s['name'] not in ['open_binary','close_binary','list_documents','export_evidence_bundle'] and 'document' not in s['arguments']]
  else:
   chosen=[]
   for name in ['read_function_instructions','procedure_pseudo_code','inspect_native_load_image']:
    choice=next((s for s in group[1:] if s['name']==name and 'document' not in s['arguments']),None)
    if choice:chosen.append(choice)
  assert len(chosen)>=2,(family,label,[s['name'] for s in group])
  for s in chosen:
   s=copy.deepcopy(s);success=s.get('expect_success',False);s['reference_evidence' if success else 'reference_reply']=str(Path(old['output_dir'])/(s['label']+('.evidence.json' if success else '.reply.json')));steps.append(s)
  steps.append({'label':label.removesuffix('-open')+'-close','name':'close_binary','arguments':{},'expect_success':True})
 plan={'runtime_root':runtime,'output_dir':str(O/('mcp-'+family+'-regression')),'environment':old['environment'],'timeout_ms':390000,'steps':steps,'target_executed':False,'scope':'Representative positive regression for affected committed import modes','source_plan':str(source)}
 if family=='raw':
  # Prior raw captures predate unrelated profile revisions. Compare with the
  # immediately preceding shipped runtime on these exact selected source bytes.
  before=copy.deepcopy(plan);before['runtime_root']=read(prior/'runtime-manifest.json')['runtime_root'];before['output_dir']=str(O/'mcp-raw-before')
  for s in before['steps']:s.pop('reference_evidence',None)
  (O/'raw-before.plan.json').write_text(json.dumps(before,indent=2)+'\n')
  for s in plan['steps']:
   if 'reference_evidence' in s:s['reference_evidence']=str(O/'mcp-raw-before'/(s['label']+'.evidence.json'))
 (O/(family+'-regression.plan.json')).write_text(json.dumps(plan,indent=2)+'\n')
arc=read(prior/'arc-regression.plan.json');old_dest=Path(arc['output_dir']);arc['runtime_root']=runtime;arc['output_dir']=str(O/'mcp-arc-regression')
for s in arc['steps']:
 if s['name']=='export_evidence_bundle':s['arguments']['path']=str(O/'arc-regression-evidence.json')
 if s['name']=='read_function_instructions':s['reference_evidence']=str(old_dest/(s['label']+'.evidence.json'))
(O/'arc-regression.plan.json').write_text(json.dumps(arc,indent=2)+'\n')
(O/'regression-source-readbacks.json').write_text(json.dumps({'scope':'Exact selected source paths and original byte oracles; before/native/after checks kept separately','target_executed':False,'owned_fallback_directory':str(owned),'records':records},indent=2)+'\n')
print(json.dumps({'selected_inputs':len(records),'reused':sum(r['historical_path_reused'] for r in records),'families':len(configs)+1}))
