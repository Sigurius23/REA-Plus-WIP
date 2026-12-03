"""Compare complete Arc observations while retaining changed bridge/checkpoint identity."""
import copy
import hashlib
import json
from pathlib import Path

OUT = Path(__file__).resolve().parent
PRIOR = OUT.parent / 'upstream-raw-images-2026-12-02'
read = lambda file: json.loads(file.read_text())
old = read(PRIOR / 'mcp-arc-final/reducer.evidence.json')
new = read(OUT / 'mcp-arc/reducer.evidence.json')
assert old == new, 'Complete Arc Evidence changed under the same saved checkpoint'
assert old['normalized_result'] == new['normalized_result']
left, right = copy.deepcopy(old), copy.deepcopy(new)
for evidence in [left, right]:
    evidence.pop('evidence_id')
    evidence['analysis_profile'].pop('digest')
    evidence['analysis_profile']['parameters'].pop('checkpoint')
assert left == right
before = old['analysis_profile']['parameters']['checkpoint']
after = new['analysis_profile']['parameters']['checkpoint']
for field in ['configured_directory', 'directory', 'target_sha256', 'base_profile_digest']:
    assert before[field] == after[field], field
manifest = read(OUT / 'runtime-manifest.json')
bridge = hashlib.sha256()
for file in sorted((Path(manifest['runtime_root']) / 'bridge/ghidra').glob('*.java')):
    raw = file.read_bytes()
    bridge.update((file.name + '\n').encode())
    bridge.update((str(len(raw)) + '\n').encode())
    bridge.update(raw)
assert after['bridge_sha256'] == bridge.hexdigest()
summary = read(OUT / 'mcp-arc/summary.json')
assert summary['status'] == 'completed' and summary['calls'] == 4 and summary['errors'] == 0
lineage = summary['verifier_run']['process_lineage']
assert lineage['status'] == 'verified' and lineage['descendants'] == []
result = {
    'status': 'passed', 'target_executed': False,
    'prior_evidence_id': old['evidence_id'], 'current_evidence_id': new['evidence_id'],
    'complete_instruction_observation_equal': True,
    'complete_evidence_equal': True,
    'instruction_count': len(new['normalized_result']['instructions']),
    'all_other_evidence_equal_except_checkpoint_and_dependent_profile_evidence_digests': True,
    'prior_checkpoint': before, 'current_checkpoint': after,
    'runtime_bridge_sha256': bridge.hexdigest(), 'summary': summary,
}
(OUT / 'arc-verification.json').write_text(json.dumps(result, indent=2) + '\n')
print(json.dumps({'status': 'passed', 'instructions': result['instruction_count']}))
