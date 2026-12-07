"""Independent supplemental byte/readback plus real public summary verification.

No product or upstream imports. Run --source-only before SDK qualification;
the default also checks the actual named-contract recorder's output and cleanup.
"""
import argparse,hashlib,json,math,traceback
from pathlib import Path
OUT=Path(__file__).resolve().parent
read=lambda p:json.loads(Path(p).read_text());sha=lambda b:hashlib.sha256(b).hexdigest()

def main(source_only):
    receipt=OUT/'top-runs-oracles.json';sealed=receipt.read_bytes();j=json.loads(sealed);e=j['expected']
    assert sha((OUT/'fixture-oracles.json').read_bytes())==j['original_frozen_oracle_sha256']
    data=Path(j['path']).read_bytes();assert len(data)==j['bytes'] and sha(data)==j['sha256']
    counts=[0]*256
    for value in data:counts[value]+=1
    assert {str(i):c for i,c in enumerate(counts)}==j['counts']
    h=math.fsum(-(c/len(data))*math.log2(c/len(data)) for c in counts if c)
    assert abs(h-float(j['file_entropy_decimal']))<1e-12
    assert math.floor(h*10000+0.5)/10000==e['file_entropy']
    direct_blocks=[];direct_runs=[]
    for offset in range(0,len(data),256):
        block=data[offset:offset+256];frequencies=[block.count(value) for value in range(256)]
        value=math.fsum(-(c/256)*math.log2(c/256) for c in frequencies if c)
        assert value in (0,8)
        direct_blocks.append({'offset':offset,'length':256,'entropy':value})
        classification='high' if value==8 else 'low'
        if direct_runs and direct_runs[-1]['classification']==classification:direct_runs[-1]['length']+=256
        else:direct_runs.append({'offset':offset,'length':256,'classification':classification})
    assert direct_blocks==e['blocks'] and direct_runs==e['runs']
    independently_ranked=sorted(direct_runs,key=lambda r:(-r['length'],r['offset']))
    assert independently_ranked[:10]==e['top_runs']
    assert independently_ranked[9]==j['cutoff_tie']['last_included']
    assert independently_ranked[10]==j['cutoff_tie']['first_excluded']
    assert independently_ranked[9]['length']==independently_ranked[10]['length']
    for source in j['sources']:
        body=(OUT/source['path']).read_bytes();assert len(body)==source['bytes'] and sha(body)==source['sha256']
    report={'status':'passed','oracle_receipt_sha256':sha(sealed),'bytes':len(data),
      'blocks':len(direct_blocks),'runs':len(direct_runs),'top_run_count':10,
      'top_runs_equal_independent_order':True,'cutoff_tie':j['cutoff_tie'],
      'whole_source_sha256':sha(data),'target_executed':False,'production_or_upstream_imported':False}
    if source_only:
        (OUT/'top-runs-source-readback.json').write_text(json.dumps(report,indent=2)+'\n')
        print(json.dumps(report));return
    plan=read(OUT/'mcp-top-runs.plan.json');assert plan['oracle_receipt_sha256']==sha(sealed)
    dest=Path(plan['output_dir']);summary=read(dest/'summary.json')
    assert summary['status']=='completed' and summary['calls']==2 and summary['successful']==2 and summary['errors']==0
    lineage=summary['verifier_run']['process_lineage'];assert lineage['status']=='verified' and lineage['descendants']==[]
    calls=read(dest/'invocations.json');assert len(calls)==2
    for step,call in zip(plan['steps'],calls):
        assert step['name']==call['name'] and call['input_schema_valid'] and not call['is_error'] and call['thrown'] is None
    view=read(dest/'summary-first.evidence.json');v=view['normalized_result']
    bundle=read(dest/'retained-bundle.reply.json')['structuredContent']['result']
    by_id={row['evidence_id']:row for row in bundle['records']};assert len(by_id)==len(bundle['records'])==2
    parent_id=v['parent_evidence_id'];parent=by_id[parent_id]
    assert by_id[view['evidence_id']]==view
    assert parent['operation']=='inspect_byte_entropy' and parent['confidence']=='derived'
    assert parent['provider']['id']=='byte-entropy-reader' and parent['provider']['version']=='1'
    assert parent['subject']['local_path']==j['path'] and parent['subject']['digest']=={'sha256':j['sha256']}
    assert parent['parameters']=={'path':j['path'],'block_size':256,'offset':0,'max_blocks':32768}
    p=parent['normalized_result']
    for key in ['artifact','block_size','window','file_entropy','thresholds','blocks','runs']:assert p[key]==e[key],key
    expected_summary={key:e[key] for key in ['artifact','block_size','window','file_entropy','thresholds','block_count','run_count','top_runs']}
    assert v['summary']==expected_summary
    assert v['parent_operation']=='inspect_byte_entropy' and v['parent_digest']==parent_id[3:]
    assert v['coverage']=={'status':'complete-within-view','examined':len(direct_blocks),'total':len(direct_blocks),'next_offset':None,'exhausted':True}
    assert view['operation']=='inspect_analysis_view' and view['confidence']=='derived'
    assert view['evidence_links']==[parent_id]
    assert sha(Path(j['path']).read_bytes())==j['sha256']
    report.update({'calls':2,'returned_summary_evidence_id':view['evidence_id'],'full_parent_evidence_id':parent_id,
      'retained_bundle_records':2,'complete_retained_parent_verified':True,'owned_descendants':[],
      'recorder_scope':'Actual SDK named contracts, advertised input/output schemas, text/structured parity and parsed Evidence are validated by the separate recorder.'})
    (OUT/'top-runs-public-verification.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps(report))

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--source-only',action='store_true');args=parser.parse_args()
    try:main(args.source_only)
    except Exception as error:
        index=1
        while (OUT/f'top-runs-failure-attempt{index:02}.json').exists():index+=1
        (OUT/f'top-runs-failure-attempt{index:02}.json').write_text(json.dumps({'status':'failed','exception_type':type(error).__name__,'message':str(error),'traceback':traceback.format_exc()},indent=2)+'\n')
        raise
