"""Independent numerical/provenance checks against actual public MCP captures.

No product or upstream imports, no artifact construction and no SDK/provider run.
The separate recorder owns named contracts, advertised-schema validation,
Evidence parsing and text/structured parity; this reader owns source-oracle
comparisons, complete retained parent lookup by observed identity, selectors,
actual errors, portable numeric summary context, and final source readback.
"""
from __future__ import annotations
import hashlib
import json
from pathlib import Path
import re
import traceback

OUT=Path(__file__).resolve().parent
SEALED_SHA='c3e0fed8d0f372cc1a6150f575d2479e9a6a820814321f8851d0fbee190e1931'
read=lambda path:json.loads(Path(path).read_text())
sha=lambda data:hashlib.sha256(data).hexdigest()


def blocks_of(expected):
    series=expected['blocks']
    if isinstance(series,list):return series
    assert series['representation']=='repeated'
    return [{'offset':series['first_offset']+index*series['offset_stride'],
      'length':series['length'],'entropy':series['entropy']}
      for index in range(series['count'])]


def error_of(reply):
    assert reply['isError'] is True
    texts=[r['text'] for r in reply['content'] if r['type']=='text']
    assert len(texts)==1
    return json.loads(texts[0])['error']


def expected_parameters(case):
    effective=case['effective_input']
    return {'path':case['input']['path'],'block_size':effective['block_size'],
      'offset':effective['offset'],'max_blocks':effective['max_blocks'],
      **({'length':case['input']['length']} if 'length' in case['input'] else {})}


def verify_parent(evidence,case):
    expected=case['expected'];actual=evidence['normalized_result']
    assert re.fullmatch(r'ev_[0-9a-f]{64}',evidence['evidence_id'])
    assert evidence['operation']=='inspect_byte_entropy'
    assert evidence['predicate_type']=='rea.analysis'
    assert evidence['provider']['id']=='byte-entropy-reader' and evidence['provider']['version']=='1'
    assert evidence['confidence']=='derived'
    assert evidence['subject']['local_path']==expected['artifact']['path']
    assert evidence['subject']['digest']=={'sha256':expected['artifact']['sha256']}
    assert evidence['subject']['format']=='file'
    assert evidence['parameters']==expected_parameters(case),(case['id'],'parameters')
    assert evidence['locations']==[{'kind':'artifact-path','path':case['input']['path']}]
    assert evidence['raw_result'] is None
    for key in ['artifact','block_size','window','file_entropy','thresholds','runs']:
        assert actual[key]==expected[key],(case['id'],key)
    expected_rows=blocks_of(expected)
    assert actual['blocks']==expected_rows,(case['id'],'complete blocks')
    assert len(actual['blocks'])==expected['block_count']
    assert sum(row['length'] for row in actual['blocks'])==expected['window']['length']
    assert actual['limitations'] and set(actual['limitations'])<=set(evidence['limitations'])
    assert any('rounded' in text for text in actual['limitations'])
    assert any('entire' in text and 'file' in text for text in actual['limitations'])
    assert any('not proof' in text for text in actual['limitations'])
    return {'case':case['id'],'evidence_id':evidence['evidence_id'],
      'blocks':len(actual['blocks']),'runs':len(actual['runs']),
      'window':actual['window'],'file_entropy':actual['file_entropy'],
      'omitted_length_preserved':'length' not in evidence['parameters'],
      'effective_max_blocks':evidence['parameters']['max_blocks']}


def verify_summary(evidence,parent,case):
    report=parent['normalized_result'];result=evidence['normalized_result']
    parent_id=parent['evidence_id'];expected=case['expected']
    assert evidence['operation']=='inspect_analysis_view' and evidence['confidence']=='derived'
    assert evidence['provider']['id']=='rea-analysis-view' and evidence['provider']['version']=='1'
    assert evidence['subject']==parent['subject']
    assert evidence['parameters']=={'parent_evidence_id':parent_id,'view':{'kind':'summary'}}
    assert evidence['evidence_links']==[parent_id]
    assert result['kind']=='summary' and result['view']=={'kind':'summary'}
    assert result['parent_evidence_id']==parent_id and result['parent_operation']=='inspect_byte_entropy'
    assert result['parent_digest']==parent_id[3:]
    assert re.fullmatch(r'[0-9a-f]{64}',result['view_digest'])
    assert result['artifact']=={'path':expected['artifact']['path'],'sha256':expected['artifact']['sha256']}
    expected_summary={key:expected[key] for key in ['artifact','block_size','window','file_entropy','thresholds']}
    expected_summary.update({'block_count':expected['block_count'],'run_count':len(expected['runs']),
      'top_runs':sorted(expected['runs'],key=lambda r:(-r['length'],r['offset']))[:10]})
    assert result['summary']==expected_summary
    assert result['coverage']=={'status':'complete-within-view','examined':expected['block_count'],
      'total':expected['block_count'],'next_offset':None,'exhausted':True}
    assert result['limitations']==sorted(set(parent['limitations']+report['limitations']))
    assert result['unknowns']
    return {'parent_evidence_id':parent_id,'view_evidence_id':evidence['evidence_id'],
      'summary_blocks':expected['block_count'],'summary_runs':len(expected['runs']),
      'top_runs_equal_independent_length_then_offset_order':True}


def main():
    sealed=(OUT/'fixture-oracles.json').read_bytes();assert sha(sealed)==SEALED_SHA
    oracle=json.loads(sealed);cases={c['id']:c for c in oracle['cases']}
    plan=read(OUT/'mcp-final.plan.json');assert plan['oracle_receipt_sha256']==SEALED_SHA
    dest=Path(plan['output_dir']);summary=read(dest/'summary.json')
    assert summary['status']=='completed'
    lineage=summary['verifier_run']['process_lineage']
    assert lineage['status']=='verified' and lineage['descendants']==[]
    calls=read(dest/'invocations.json');assert len(calls)==len(plan['steps'])==28
    assert summary['calls']==28 and summary['successful']==19 and summary['errors']==9
    by_label={step['label']:(step,call) for step,call in zip(plan['steps'],calls)}
    assert len(by_label)==len(calls)
    for step,call in zip(plan['steps'],calls):
        assert step['name']==call['name']
        assert call['input_schema_valid'] is (step.get('expect_input_valid') is not False)
        assert call['is_error'] is (step['expect_success'] is False)
        assert call['thrown'] is None

    retained_reply=read(dest/'retained-bundle.reply.json')
    retained=retained_reply['structuredContent']['result']
    export=read(OUT/'entropy-evidence.json')
    assert retained==export,'Canonical get/export bundles diverged.'
    assert json.loads(retained_reply['content'][0]['text'])==retained_reply['structuredContent']
    records={e['evidence_id']:e for e in retained['records']}
    assert len(records)==len(retained['records'])==17
    assert list(records)==sorted(records),'Canonical order is checked, never used to select a parent.'
    export_reply=read(dest/'export.reply.json')['structuredContent']['result']
    assert export_reply['records']==17 and export_reply['bytes']==(OUT/'entropy-evidence.json').stat().st_size
    assert export_reply['path']==str(OUT/'entropy-evidence.json') and export_reply['unknowns']==len(retained['unknowns'])

    initial=read(dest/'raised-block-cap-summary.evidence.json')
    parent_id=initial['normalized_result']['parent_evidence_id']
    large_parent=records[parent_id]
    parents=[];checks=[];refusals=[];summary_checks=[]
    for case in oracle['cases']:
        ident=case['id']
        if case['expected_success']:
            parent=large_parent if ident=='raised-block-cap' else read(dest/(ident+'.evidence.json'))
            checks.append(verify_parent(parent,case));parents.append(parent['evidence_id'])
            assert records[parent['evidence_id']]==parent
        else:
            error=error_of(read(dest/(ident+'.reply.json')))
            if case['expected_failure_kind']=='max_blocks':
                assert error['code']=='resource_constraint' and error['retryable'] is False
                assert error['details']['operation']=='inspect_byte_entropy' and error['details']['resource']=='memory'
                assert error['details']['reported_limits']=={'max_blocks':32768,'requested_blocks':32769,
                  'block_size':256,'window_length':8388864}
                action=error['remediation']['action'];assert 'max_blocks' in action and 'Unchanged limits reproduce' in action
            else:
                assert error['code']=='invalid_request'
                expected_field='offset' if ident=='offset-beyond-file' else 'length'
                assert any(i['path']==[expected_field] and i['reason']=='invalid_value' for i in error['details']['issues'])
            refusals.append({'label':ident,'code':error['code'],'kind':case['expected_failure_kind']})
    assert len(checks)==15 and len(set(parents))==15
    assert len(large_parent['normalized_result']['blocks'])==32769
    replay=read(dest/'retained-summary.evidence.json');assert replay==initial
    summary_checks.append({'kind':'initial-versus-retained-whole-Evidence-equality',
      **verify_summary(initial,large_parent,cases['raised-block-cap'])})
    threshold_parent=read(dest/'threshold-classification-after-rounding.evidence.json')
    inline=read(dest/'inline-summary.evidence.json')
    summary_checks.append({'kind':'inline-summary-numerics-versus-full-parent',
      **verify_summary(inline,threshold_parent,cases['threshold-classification-after-rounding'])})
    assert records[initial['evidence_id']]==initial and records[inline['evidence_id']]==inline
    assert set(records)==set(parents)|{initial['evidence_id'],inline['evidence_id']}
    view_error=error_of(read(dest/'unsupported-facet.reply.json'))
    assert view_error['code']=='invalid_request'
    assert any(i['path']==['view'] for i in view_error['details']['issues'])
    path_error=error_of(read(dest/'relative-path.reply.json'))
    assert path_error['code']=='invalid_request' and path_error['details']['operation']=='inspect_byte_entropy'
    assert any(i['path']==['path'] and 'absolute' in i['message'] for i in path_error['details']['issues'])
    for label in ['nonpower-block','negative-offset','fractional-length','zero-budget']:
        step,call=by_label[label];reply=read(dest/call['reply'])
        assert call['input_schema_valid'] is False and call['input_schema_errors']
        assert reply['isError'] is True
        texts=[c['text'] for c in reply['content'] if c['type']=='text']
        assert len(texts)==1 and texts[0].startswith('Input validation error: Invalid arguments for tool inspect_byte_entropy: ')
        refusals.append({'label':label,'kind':'advertised-schema-refusal'})
    refusals.extend([{'label':'unsupported-facet','code':view_error['code'],'kind':'view-refusal'},
      {'label':'relative-path','code':path_error['code'],'kind':'path-refusal'}])
    assert len(refusals)==9
    source_readbacks=[]
    for f in oracle['fixtures']:
        data=Path(f['path']).read_bytes();assert len(data)==f['bytes'] and sha(data)==f['sha256']
        source_readbacks.append({'fixture':f['id'],'path':f['path'],'bytes':len(data),'sha256':sha(data)})
    for source in oracle['sources']:
        data=(OUT/source['path']).read_bytes();assert sha(data)==source['sha256'] and len(data)==source['bytes']
    bundle_entropy_records=[e for e in records.values() if e['operation']=='inspect_byte_entropy']
    assert len(bundle_entropy_records)==15
    output={'status':'passed','oracle_receipt_sha256':SEALED_SHA,
      'calls':len(calls),'successful_calls':summary['successful'],'expected_refusals':len(refusals),
      'full_numeric_parent_reports':len(checks),'complete_block_rows_verified':sum(c['blocks'] for c in checks),
      'returned_evidence_calls':sum('evidence_id' in c for c in calls),
      'returned_unique_evidence':len({c['evidence_id'] for c in calls if 'evidence_id' in c}),
      'retained_bundle_records':len(records),'retained_full_large_parent':{'evidence_id':parent_id,'blocks':32769},
      'bundle_get_export_whole_equality':True,'summary_checks':summary_checks,
      'public_summary_branch_scope':'The two actual checks use different parents. A same-parent retained-vs-inline MCP pair and public >10-run/tie cases are not claimed here.',
      'recorder_scope':'Named contract parsing, advertised schemas, text/structured parity and parsed Evidence belong to the separate real SDK recorder; this verifier independently compares numeric/provenance/error/bundle facts without product imports.',
      'source_readbacks':source_readbacks,'numeric_checks':checks,'refusals':refusals,
      'owned_descendants':[],'target_executed':False,'production_or_upstream_imported':False}
    destination=OUT/'mcp-independent-verification.json'
    if destination.exists():assert read(destination)==output,'Existing successful verification would change; preserve it and create an explicit later attempt.'
    else:destination.write_text(json.dumps(output,indent=2,ensure_ascii=False)+'\n')
    print(json.dumps({key:value for key,value in output.items() if key not in ['source_readbacks','numeric_checks','refusals','summary_checks','public_summary_branch_scope','recorder_scope']}))


if __name__=='__main__':
    try:main()
    except Exception as error:
        index=1
        while (OUT/f'mcp-independent-failure-attempt{index:02}.json').exists():index+=1
        failure={'status':'failed','exception_type':type(error).__name__,'message':str(error),'traceback':traceback.format_exc(),
          'scope':'Independent capture readback only; no new artifact or SDK/provider run.'}
        (OUT/f'mcp-independent-failure-attempt{index:02}.json').write_text(json.dumps(failure,indent=2)+'\n')
        raise
