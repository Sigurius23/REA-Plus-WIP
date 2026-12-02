"""Seal the measured qualification result without rewriting earlier captures."""
import hashlib
import json
from pathlib import Path
import subprocess

OUT = Path(__file__).resolve().parent
ROOT = OUT.parents[1]
read = lambda name: json.loads((OUT / name).read_text())
sha = lambda p: hashlib.file_digest(p.open('rb'), 'sha256').hexdigest()
manifest = read('runtime-manifest.json')
for row in manifest['files']:
    file = Path(manifest['runtime_root']) / row['path']
    assert file.stat().st_size == row['bytes'] and sha(file) == row['sha256']
for row in manifest['source_files']:
    file = ROOT / row['path']
    assert not file.exists() if row.get('deleted') else sha(file) == row['sha256']
semantics = read('semantic-verification.json')
assert semantics['status'] == 'passed' and semantics['fixture_count'] == 31
assert semantics['calls'] == 59 and semantics['expected_refusals'] == 24
cli = read('cli/verification.json')
assert cli['status'] == 'passed' and len(cli['records']) == 60
assert sum(r.get('complete_mcp_evidence_equal', False) for r in cli['records']) == 35
compatibility = read('compatibility/verification.json')
assert compatibility['status'] == 'passed' and len(compatibility['records']) == 67
assert all(r['complete_historical_evidence_equal'] for r in compatibility['records'])
history = read('history-verification.json')
assert history['status'] == 'passed' and len(history['snapshots']) == 38
arc = read('arc-verification.json')
assert arc['status'] == 'passed' and arc['instruction_count'] == 2518
tests = (OUT / 'tests-final.log').read_text()
assert '454 passed (454)' in tests and '43 passed (43)' in tests
assert '2 successful, 2 total' in (OUT / 'check-final.log').read_text()
assert '6 successful, 6 total' in (OUT / 'docs.log').read_text()
assert 'Discovered all 1006 test files exactly once.' in (OUT / 'discovery.log').read_text()
package_lines = (OUT / 'package.log').read_text().splitlines()
package = json.loads(package_lines[-1])
assert package['mcpTools'] == 209 and package['mcpPrompts'] == 6
assert any('workspace cleanup: complete' in line for line in package_lines)
lineages = []
for name, record in [('devicetree-mcp', semantics), ('cli', cli),
                     ('historical-cli', compatibility),
                     ('arc-first', arc['attempts'][0]['summary']),
                     ('arc-qualified', arc['attempts'][1]['summary']),
                     ('package', package)]:
    observation = record['verifier_run']['process_lineage']
    assert observation['status'] == 'verified' and observation['descendants'] == [], name
    lineages.append({'scope': name, 'observation': observation})
result = {
    'status': 'passed', 'completed_client_date': '2026-12-02',
    'source_parent': subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip(),
    'target_executed': False, 'runtime_files': len(manifest['files']),
    'source_commitments': len(manifest['source_files']),
    'tests': {'files': 43, 'passed': 454},
    'independent_fixtures': 31,
    'devicetree_mcp': {'calls': 59, 'successes': 35, 'expected_refusals': 24},
    'current_cli': {'calls': 60, 'complete_mcp_evidence_pairs': 35, 'expected_refusals': 25},
    'historical_complete_evidence_matches': 67, 'historical_snapshots': 38,
    'arc': {'qualified_mcp_calls': 4, 'first_attempt_calls': 3,
            'instructions_exactly_equal': 2518, 'whole_evidence_equal': False,
            'reason': 'Changed checkpoint source generation; all other fields equal except dependent Evidence/profile digests.'},
    'package': {'mcp_tools': 209, 'mcp_prompts': 6},
    'discovered_test_files': 1006, 'owned_lineages': lineages,
    'external_dtc_producer': read('producer-receipt.json'),
    'limitations': ['Synthetic independent Python FDT oracles; dtc unavailable.',
                    'No physical device, binding-specific validation, overlay application or address translation.',
                    'Full Arc persistence/features and later upstream integration groups remain open.'],
}
with (OUT / 'verification.json').open('x') as file:
    json.dump(result, file, indent=2)
    file.write('\n')
print(json.dumps({key: value for key, value in result.items() if key != 'owned_lineages'}))
