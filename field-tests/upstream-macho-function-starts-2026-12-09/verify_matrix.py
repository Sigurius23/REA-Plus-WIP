"""Independent authored expectations and source-range checks, no product imports."""
from pathlib import Path
import json,sys
O=Path(__file__).resolve().parent;d=Path(sys.argv[1]) if len(sys.argv)>1 else O/'mcp-draft';oracle=json.loads((O/'oracles.json').read_text());checked=0;spans=0
for c in oracle['cases']:
 f=d/(c['id']+'.reply.json')
 if not f.exists():continue
 j=json.loads(f.read_text());e=c['expected'];assert j.get('isError',False)!=c['success'],c['id']
 if not c['success']:
  if 'error' in e:assert json.loads(j['content'][0]['text'])['error']['code']==e['error']
  continue
 r=j['structuredContent']['normalized_result'];assert r['coverage']['status']==e.get('status','complete'),(c['id'],r['coverage'])
 if 'starts' in e:assert [s['vmaddr'] for s in r['starts']]==e['starts'],c['id']
 if 'thumb' in e:assert [s['thumb'] for s in r['starts']]==e['thumb']
 if 'owners' in e:assert [s['owner']['index'] if s['owner'] else None for s in r['data_in_code_entries']]==e['owners']
 for k,v in e.get('counters',{}).items():assert r['coverage'][k]==v,(c['id'],k,r['coverage'][k],v)
 if 'slice_index' in e:assert r['selected_slice']['index']==e['slice_index'] and r['selected_slice']['offset']==e['slice_offset']
 lo=r['selected_slice']['offset'] if r['selected_slice'] else 0;size=r['selected_slice']['bytes'] if r['selected_slice'] else r['artifact']['bytes']
 for table in ['function_starts','data_in_code']:
  loc=r[table]['location']
  if loc:assert lo<=loc['offset']<=lo+size-loc['bytes'];spans+=1
 for s in r['starts']:
  assert lo<=s['encoded']['offset']<=lo+size-s['encoded']['bytes'];spans+=1
 for s in r['data_in_code_entries']:
  assert lo<=s['source']['offset']<=lo+size-8;spans+=1
 checked+=1
print(json.dumps({'status':'passed','successful_cases_checked':checked,'source_spans_checked':spans}))
