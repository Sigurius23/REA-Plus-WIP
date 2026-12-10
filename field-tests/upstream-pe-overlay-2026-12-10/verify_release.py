"""Independent bytes, LLVM, public Evidence, runtime and cleanup validation."""
from pathlib import Path
import hashlib,json,re,math,collections
O=Path(__file__).resolve().parent;R=O.parents[1];P=R/'rea-local'
read=lambda p:json.loads(p.read_text())
def filehash(path):
 h=hashlib.sha256()
 with path.open('rb') as f:
  for b in iter(lambda:f.read(1048576),b''):h.update(b)
 return h.hexdigest()
m=read(O/'runtime-manifest.json');initial=m
for row in m['files']:
 for root in [Path(m['runtime_root']),Path(initial['runtime_root']),P]:assert filehash(root/row['path'])==row['sha256'],row['path']
for row in m['source_files']:
 if row.get('deleted'):assert not (R/row['path']).exists()
 else:assert filehash(R/row['path'])==row['sha256'],row['path']
fixtures=read(O/'fixtures.json');known={c['path']:c for c in fixtures['cases']};digests={}
plan=read(O/'mcp-final03.plan.json');D=Path(plan['output_dir']);summary=read(D/'summary.json');assert summary['status']=='completed';assert summary['tools']==221
lineage=lambda v: v['process_lineage']['status']=='verified' and v['process_lineage']['descendants']==[]
assert lineage(summary['verifier_run']);calls=read(D/'invocations.json');assert len(calls)==61
export=read(O/'release-final03-bundle.json')['records'];retained=read(D/'get.reply.json')['structuredContent']['result']['records']
records=range_checks=llvm_checks=0
for call in calls:
 if call['is_error'] or call['name']!='inspect_pe_overlay':continue
 evidence=read(D/(call['reply'].replace('.reply.json','.evidence.json')));assert evidence in export and evidence in retained
 r=evidence['normalized_result'];args=call['arguments'];path=Path(args['path']);c=known[str(path)]
 if path not in digests:digests[path]=filehash(path)
 assert r['artifact']=={'path':str(path),'sha256':digests[path],'bytes':path.stat().st_size}
 if 'sha256' in c:assert c['sha256']==digests[path]
 if 'image_end' in c:assert r['image_end']==c['image_end']
 assert r['file_size']==path.stat().st_size and r['present']==(r['image_end']<r['file_size'])
 expected_count=c.get('sections',r['section_coverage']['declared']);assert r['section_coverage']['declared']==expected_count
 assert r['section_coverage']['offset']==args.get('section_offset',0) and r['section_coverage']['limit']==args.get('section_limit',96)
 if c.get('installed_source'):
  assert filehash(Path(c['installed_source']))==c['installed_sha256']
  llvm=(O/'llvm'/(c['name']+'.txt')).read_text();blocks=re.findall(r'  Section \{\n(.*?)\n  \}',llvm,re.S);assert len(blocks)==r['section_coverage']['declared']
  scalar=lambda text,key:int(re.search(r'^\s*'+key+r': (0x[0-9A-Fa-f]+|[0-9]+)',text,re.M)[1],0)
  headers=scalar(llvm,'SizeOfHeaders');end=headers;gold=[]
  for index,block in enumerate(blocks):
   size=scalar(block,'RawDataSize');offset=scalar(block,'PointerToRawData');flags=int(re.search(r'Characteristics \[ \((0x[0-9A-Fa-f]+)\)',block)[1],0)
   if size and (not flags&0x80 or flags&0x60):end=max(end,offset+size)
   namehex=re.search(r'Name: .*? \(([0-9A-Fa-f ]+)\)',block)[1].replace(' ','').lower();gold.append((index,offset,size,flags,namehex))
  assert end==r['image_end'] and headers==r['size_of_headers']
  for s in r['sections']:assert (s['index'],s['pointer_to_raw_data'],s['size_of_raw_data'],s['characteristics'],s['name_hex'])==gold[s['index']];llvm_checks+=1
 end=r['image_end']
 for span in r['ranges']:
  assert span['offset']==end;end+=span['size'];range_checks+=1
  if span['role']=='other':
   h=hashlib.sha256();sample=b'';remaining=span['size']
   with path.open('rb') as f:
    f.seek(span['offset'])
    while remaining:
     b=f.read(min(1048576,remaining));assert b;h.update(b)
     if not sample:sample=b[:4096]
     remaining-=len(b)
   assert h.hexdigest()==span['sha256'] and sample[:16].hex()==span['prefix_hex']
   bins=collections.Counter(sample);entropy=-sum(n/len(sample)*math.log2(n/len(sample)) for n in bins.values());assert abs(round(entropy,4)-span['entropy']['shannon_bits'])<1e-12
   assert span['entropy']['sampled_bytes']==len(sample)
 assert end==r['file_size'];records+=1
r=read(D/'directory-overcount.evidence.json')['normalized_result'];assert r['header_anomalies']==[{'kind':'directory-count-exceeds-header','declared_count':17,'available_count':16,'field_offset':260}]
# Certificate examples are independently enumerated, not product-helper projections.
expected={
 'certificate':[('other',1024,8),('certificate_table',1032,16),('other',1048,5)],
 'certificate-only':[('certificate_table',1024,24),('other',1048,5)],
 'straddling':[('other',1024,29)],'inside-image':[('other',1024,29)],
}
for name,spans in expected.items():
 r=read(D/(name+'.evidence.json'))['normalized_result'];assert [(s['role'],s['offset'],s['size']) for s in r['ranges']]==spans
for name,defect in [('unaligned','unaligned'),('bad-size','invalid-size'),('outside','outside-artifact'),('in-headers','empty-or-in-headers'),('zero-size','empty-or-in-headers')]:
 r=read(D/(name+'.evidence.json'))['normalized_result'];assert r['security_directory']['defect']==defect and all(s['role']=='other' for s in r['ranges'])
for name in ['file-budget','wide-budget']:
 reply=read(D/(name+'.reply.json'));e=json.loads(reply['content'][0]['text'])['error'];assert e['code']=='resource_constraint' and e['retryable'] is False
 assert 'max_file_bytes' in e['remediation']['action']
cli=read(O/'cli-final03/verification.json');assert cli['status']=='passed' and lineage(cli['verifier_run'])
for row in cli['records']:
 if row['case']=='portable':continue
 value=read(O/'cli-final03'/(row['case']+'.json'));reply=read(D/(row['case']+'.reply.json'))
 if row.get('whole_evidence_equal'):assert value==reply['structuredContent']
 else:
  expected=json.loads(reply['content'][0]['text'])['error'];actual=value.get('error');actual=actual if isinstance(actual,dict) else value;assert {k:actual[k] for k in expected}==expected
arc=read(O/'arc-final03/reducer.evidence.json');baseline=read(R/'field-tests/upstream-native-type-definitions-2026-12-10/arc-warm-final05/reducer.evidence.json');assert arc==baseline
arc_summary=read(O/'arc-final03/summary.json');assert arc_summary['status']=='completed' and lineage(arc_summary['verifier_run'])
assert len(arc['normalized_result']['instructions'])==2518
r={'status':'passed','runtime_root':m['runtime_root'],'runtime_files':len(m['files']),'qualified_mcp_runtime':initial['runtime_root'],'mcp_calls':len(calls)+arc_summary['calls'],'mcp_errors_expected':summary['errors'],'complete_fixture_evidence':records,'range_byte_checks':range_checks,'llvm_section_checks':llvm_checks,'cli_calls':cli['calls'],'whole_evidence_pairs':cli['whole_evidence_pairs'],'whole_error_pairs':cli['whole_error_pairs'],'arc_whole_evidence_unchanged':arc['evidence_id'],'target_executed':False}
(O/'release-verification.json').write_text(json.dumps(r,indent=2)+'\n');print(json.dumps(r))
