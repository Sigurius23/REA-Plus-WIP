"""Independent full Arc byte readback; no REA+ imports or target execution."""
import collections,hashlib,json,math
from pathlib import Path
OUT=Path(__file__).resolve().parent
read=lambda p:json.loads(Path(p).read_text());sha=lambda b:hashlib.sha256(b).hexdigest()
plan=read(OUT/'arc.plan.json');source=Path(plan['steps'][0]['arguments']['path']);data=source.read_bytes()
assert len(data)==80498448 and sha(data)=='6056139d78d9be98d2da8e64b2e7aab7c2946a130df392fa19af39a77963d578'
dest=Path(plan['output_dir']);summary=read(dest/'arc-entropy-summary.evidence.json');bundle=read(OUT/'arc-evidence.json')
parent=next(e for e in bundle['records'] if e['evidence_id']==summary['normalized_result']['parent_evidence_id']);r=parent['normalized_result']
assert r['artifact']=={'path':str(source),'bytes':len(data),'sha256':sha(data)}
assert r['block_size']==4096 and r['window']=={'offset':0,'length':len(data)}
def entropy(b):
 if not b:return 0
 counts=collections.Counter(b);n=len(b)
 return round((n*math.log2(n)-sum(c*math.log2(c) for c in counts.values()))/n,4)
assert r['file_entropy']==entropy(data)
blocks=[{'offset':p,'length':len(data[p:p+4096]),'entropy':entropy(data[p:p+4096])} for p in range(0,len(data),4096)]
assert r['blocks']==blocks
runs=[]
for b in blocks:
 kind='high' if b['entropy']>=7.2 else 'low' if b['entropy']<=1 else None
 if kind is None:continue
 if runs and runs[-1]['classification']==kind and runs[-1]['offset']+runs[-1]['length']==b['offset']:runs[-1]['length']+=b['length']
 else:runs.append({'offset':b['offset'],'length':b['length'],'classification':kind})
assert r['runs']==runs
s=summary['normalized_result']['summary'];assert s['block_count']==len(blocks) and s['run_count']==len(runs)
assert s['top_runs']==sorted(runs,key=lambda r:(-r['length'],r['offset']))[:10]
reducer=read(dest/'reducer.evidence.json');reference=read(next(s['reference_evidence'] for s in plan['steps'] if s['label']=='reducer'));assert reducer==reference
assert len(reducer['normalized_result']['instructions'])==2518 and reducer['normalized_result']['procedure']['body']['total_bytes']==10072
lineage=read(dest/'summary.json')['verifier_run']['process_lineage'];assert lineage['status']=='verified' and lineage['descendants']==[]
assert sha(source.read_bytes())==r['artifact']['sha256']
report={'status':'passed','calls':5,'source_sha256':sha(data),'bytes':len(data),'file_entropy':r['file_entropy'],'block_rows':len(blocks),'runs':len(runs),'entropy_parent_evidence_id':parent['evidence_id'],'entropy_summary_evidence_id':summary['evidence_id'],'reducer_whole_evidence_equal':True,'reducer_evidence_id':reducer['evidence_id'],'reducer_instructions':2518,'owned_descendants':[],'target_executed':False,'original_features_or_encoding_identity_inferred':False}
(OUT/'arc-independent-verification.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report))
