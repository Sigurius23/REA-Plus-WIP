"""Whole historical captures with only measured RISC-V metadata provenance changes."""
from pathlib import Path
import copy,json,hashlib,struct
OUT=Path(__file__).resolve().parent;OLD=OUT.with_name('upstream-dol-2026-12-04')
read=lambda p:json.loads(p.read_text());records=[]
for family,old_name in [('riscv','riscv-regression-qualified.plan.json'),('powerpc','powerpc-regression.plan.json'),('dol','matrix-final.plan.json'),('arc','arc-final.plan.json')]:
 old=read(OLD/old_name);new=read(OUT/(family+'-regression.plan.json'));dest=Path(new['output_dir']);summary=read(dest/'summary.json')
 assert summary['status']=='completed',family
 lineage=summary['verifier_run']['process_lineage'];assert lineage['status']=='verified' and lineage['descendants']==[],family
 count=0
 for call in read(dest/'invocations.json'):
  if not call.get('evidence_id'):continue
  label=Path(call['reply']).name.removesuffix('.reply.json')
  a=read(Path(old['output_dir'])/(label+'.evidence.json'));b=read(dest/(label+'.evidence.json'))
  assert a['raw_result']==b['raw_result'] and a['normalized_result']==b['normalized_result'],label
  if family=='riscv':
   left,right=copy.deepcopy(a),copy.deepcopy(b)
   left.pop('evidence_id');right.pop('evidence_id');left['analysis_profile'].pop('digest');right['analysis_profile'].pop('digest')
   assert left['analysis_profile']['parameters'].pop('riscv_isa_attributes')=='not-inspected'
   attrs=right['analysis_profile']['parameters'].pop('riscv_isa_attributes');assert attrs['status']=='complete'
   file=Path(b['subject']['local_path']).read_bytes();assert hashlib.sha256(file).hexdigest()==b['subject']['digest']['sha256']
   assert len(attrs['sources'])==1
   for source in attrs['sources']:
    data=file[source['fileOffset']:source['fileOffset']+source['size']]
    assert source['sourceBytes']==len(data)==source['size']
    assert source['capture']=={'kind':'complete','rawHex':data.hex()}
    assert source['sha256']==hashlib.sha256(data).hexdigest()
   old_limit="RISC-V `.riscv.attributes` is not inspected: the target's complete ISA and extensions remain unknown. The generic decoder is a superset; a decoded instruction name does not establish implemented p-code or complete instruction semantics."
   new_limits=["Typed RISC-V ELF section and program attribute sources are inspected with measured table/source coverage; raw declarations, unknown values and conflicts are preserved. Missing or partial sources remain unknown. ISA versions, extension ordering/dependencies, mapping-symbol ISA overrides and provider instruction/p-code coverage are not established by this metadata inspection.","The generic decoder is a superset; a decoded instruction name does not establish implemented p-code or complete instruction semantics. Attribute declarations do not establish actual hardware, runtime state or original compiler identity."]
   assert left['limitations'].count(old_limit)==1
   index=left['limitations'].index(old_limit);left['limitations'][index:index+1]=new_limits
   assert left==right,label
   scope='whole Evidence equal after only measured attribute inspection, its exact limitation replacement, and dependent Evidence/profile digests'
  elif family=='arc':
   left,right=copy.deepcopy(a),copy.deepcopy(b)
   left.pop('evidence_id');right.pop('evidence_id');left['analysis_profile'].pop('digest');right['analysis_profile'].pop('digest')
   previous=left['analysis_profile']['parameters']['checkpoint'].pop('source');source=right['analysis_profile']['parameters']['checkpoint'].pop('source')
   assert previous is None and source['analysis_complete'] is False
   checkpoint=b['analysis_profile']['parameters']['checkpoint'];files=list(Path(checkpoint['directory']).rglob(source['file']));assert len(files)==1
   digest=hashlib.sha256()
   with files[0].open('rb') as handle:
    while chunk:=handle.read(1024*1024):digest.update(chunk)
   assert digest.hexdigest()==source['sha256']
   assert left==right,'Arc changed beyond observed cold-to-hit checkpoint provenance'
   assert len(b['normalized_result']['instructions'])==2518
   scope='whole Evidence equal after only verified checkpoint source cold-to-hit and dependent digests; all 2518 raw/normalized instructions equal'
  else:
   assert a==b,label
   scope='whole Evidence equal'
  count+=1
 records.append({'family':family,'evidence_records':count,'scope':scope,'owned_descendants':[]})
assert records[0]['evidence_records']==8 and records[1]['evidence_records']==28
report={'status':'passed','records':records,'target_executed':False}
(OUT/'regression-verification.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report))
