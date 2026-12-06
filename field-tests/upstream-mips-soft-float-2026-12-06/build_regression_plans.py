"""Rematerialize exact historical fixture bytes after disposable originals were removed."""
from pathlib import Path
import hashlib,json,tempfile
OUT=Path(__file__).resolve().parent;ROOT=OUT.parents[1];read=lambda p:json.loads(p.read_text());runtime=read(OUT/'runtime-manifest.json')['runtime_root']
owned=Path(tempfile.mkdtemp(prefix='rea-mips-historical-'));records=[]
for family,study,plan_name in [('gnu','upstream-mips-legacy-2026-12-05','matrix-attempt02.plan.json'),('riscv','upstream-mips-legacy-2026-12-05','riscv-regression.plan.json'),('powerpc','upstream-mips-legacy-2026-12-05','powerpc-regression.plan.json'),('dol','upstream-mips-legacy-2026-12-05','dol-regression.plan.json')]:
 previous=OUT.with_name(study);plan=read(previous/plan_name)
 corpus=OUT.with_name({'gnu':'upstream-mips-legacy-2026-12-05','riscv':'upstream-riscv-attributes-2026-12-04','powerpc':'upstream-powerpc-2026-12-03','dol':'upstream-dol-2026-12-04'}[family])/'fixture-oracles.json';oracle=read(corpus);dest=owned/family;dest.mkdir()
 names={Path(step['arguments']['path']).name for step in plan['steps'] if step['name']=='open_binary'}
 by_name={f['filename']:f for f in oracle['fixtures']};source_map={}
 for name in sorted(names):
  row=by_name[name];b=bytes.fromhex(row['hex']);assert len(b)==row['bytes'] and hashlib.sha256(b).hexdigest()==row['sha256'];p=dest/name;p.write_bytes(b);assert hashlib.sha256(p.read_bytes()).hexdigest()==row['sha256']
  source_map[str(Path(oracle['binary_directory'])/name)]=str(p);source_map[str(Path(oracle['binary_directory']).resolve()/name)]=str(p)
  # Prior regression plans may already select an earlier owned rematerialization.
  for step in plan['steps']:
   if step['name']=='open_binary' and Path(step['arguments']['path']).name==name:source_map[step['arguments']['path']]=str(p)
  records.append({'family':family,'fixture':row['id'],'bytes':row['bytes'],'sha256':row['sha256'],'source_receipt':str(corpus.relative_to(ROOT)),'path':str(p)})
 old_output=plan['output_dir'];new_output=str(OUT/('mcp-'+family+'-regression'))
 def expand(v):
  if isinstance(v,dict):return {k:expand(x) for k,x in v.items()}
  if isinstance(v,list):return [expand(x) for x in v]
  if not isinstance(v,str):return v
  if v in source_map:return source_map[v]
  if v.startswith(old_output+'/'):return new_output+v[len(old_output):]
  if v.startswith(str(previous)+'/'):return str(OUT)+v[len(str(previous)):]
  return v
 plan['steps']=expand(plan['steps']);plan['runtime_root']=runtime;plan['output_dir']=new_output
 # The original immutable oracle remains the source authority, even when plans
 # select a new Evidence/snapshot output path.
 if 'oracle_receipt' in plan:plan['oracle_receipt']=str(corpus)
 (OUT/(family+'-regression.plan.json')).write_text(json.dumps(plan,indent=2)+'\n')
prior=OUT.with_name('upstream-mips-legacy-2026-12-05');arc=read(prior/'arc-regression.plan.json');arc['runtime_root']=runtime;arc['output_dir']=str(OUT/'mcp-arc-regression')
for step in arc['steps']:
 if step['name']=='export_evidence_bundle':step['arguments']['path']=str(OUT/'arc-regression-evidence.json')
(OUT/'arc-regression.plan.json').write_text(json.dumps(arc,indent=2)+'\n')
report={'scope':'Owned exact-byte rematerialization from immutable receipt hex, with source hash readback; original temporary path identity and old Evidence IDs are not claimed','binary_directory':str(owned),'target_executed':False,'records':records}
(OUT/'historical-fixture-materialization.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({'materialized_files':len(records),'binary_directory':str(owned),'historical_paths_reused':False}))
