"""Compare Arc observations without suppressing changed checkpoint provenance."""
import copy
import json
from pathlib import Path

OUT = Path(__file__).resolve().parent
PRIOR = OUT.parent / 'upstream-ota-reconstruction-2026-11-26'
old = json.loads((PRIOR / 'mcp-arc/reducer.evidence.json').read_text())
records = []
for attempt in ['mcp-arc', 'mcp-arc-qualified']:
    new = json.loads((OUT / attempt / 'reducer.evidence.json').read_text())
    assert old['normalized_result'] == new['normalized_result']
    left, right = copy.deepcopy(old), copy.deepcopy(new)
    for evidence in [left, right]:
        evidence.pop('evidence_id')
        evidence['analysis_profile'].pop('digest')
        evidence['analysis_profile']['parameters']['checkpoint'].pop('source')
    assert left == right
    summary = json.loads((OUT / attempt / 'summary.json').read_text())
    assert summary['verifier_run']['process_lineage']['status'] == 'verified'
    assert summary['verifier_run']['process_lineage']['descendants'] == []
    records.append({
        'attempt': attempt, 'evidence_id': new['evidence_id'],
        'analysis_profile_digest': new['analysis_profile']['digest'],
        'checkpoint_source': new['analysis_profile']['parameters']['checkpoint']['source'],
        'normalized_result_exactly_equal': True,
        'all_other_evidence_fields_equal_except_identity_and_checkpoint_source': True,
        'summary': summary,
    })
assert records[-1]['summary']['status'] == 'completed'
assert records[-1]['summary']['calls'] == 4
assert records[-1]['summary']['errors'] == 0
result = {
    'status': 'passed',
    'comparison': 'Identical complete instruction result and all Evidence fields except checkpoint generation source and its dependent profile/Evidence digests',
    'prior_evidence_id': old['evidence_id'],
    'prior_checkpoint_source': old['analysis_profile']['parameters']['checkpoint']['source'],
    'instruction_count': len(old['normalized_result']['instructions']),
    'attempts': records, 'target_executed': False,
    'first_attempt_export_refusal': 'Inherited prior-study output already existed; prior file was not overwritten. Qualified repeat used a new output path.',
}
(OUT / 'arc-verification.json').write_text(json.dumps(result, indent=2) + '\n')
print(json.dumps({'status': 'passed', 'instructions': result['instruction_count'], 'qualified_calls': 4}))
