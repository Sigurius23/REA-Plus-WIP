"""Verify final qualification commitments without rewriting earlier attempts."""
import hashlib
import json
from pathlib import Path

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
assert semantics['status'] == 'passed' and semantics['calls'] == 154
assert semantics['expected_successes'] == 138 and semantics['expected_refusals'] == 16
assert semantics['schema_refusals'] == 3 and semantics['evidence_records'] == 97
cli = read('cli-final/verification.json')
assert cli['status'] == 'passed' and cli['calls'] == 36
assert cli['complete_mcp_evidence_pairs'] == 22 and cli['expected_refusals'] == 14
compatibility = read('compatibility-final/verification.json')
assert compatibility['status'] == 'passed' and len(compatibility['records']) == 67
assert all(row['complete_historical_evidence_equal'] for row in compatibility['records'])
history = read('history-verification.json')
assert history['status'] == 'passed' and len(history['snapshots']) == 39
dos = read('dos-verification.json')
assert dos['status'] == 'passed' and dos['instruction_count'] == 2
arc = read('arc-verification.json')
assert arc['status'] == 'passed' and arc['instruction_count'] == 2518
tests = (OUT / 'tests-final-provenance.log').read_text()
assert '311 passed | 1 skipped (312)' in tests and '19 passed (19)' in tests
assert '2 successful, 2 total' in (OUT / 'check-final-provenance.log').read_text()
assert '6 successful, 6 total' in (OUT / 'docs-final.log').read_text()
assert 'Discovered all 1010 test files exactly once.' in (OUT / 'discovery-final.log').read_text()
package_lines = (OUT / 'package-final.log').read_text().splitlines()
package = json.loads(package_lines[-1])
assert package['mcpTools'] == 209 and package['mcpPrompts'] == 6
assert any('workspace cleanup: complete' in line for line in package_lines)
lineages = []
for scope, value in [('raw-mcp-final', semantics), ('cli-final', cli),
                     ('historical-cli-final', compatibility),
                     ('arc-final', arc['summary']), ('dos-control', dos), ('package-final', package)]:
    lineage = value['verifier_run']['process_lineage']
    assert lineage['status'] == 'verified' and lineage['descendants'] == [], scope
    lineages.append({'scope': scope, 'observation': lineage})
result = {
    'status': 'passed', 'completed_client_date': '2026-12-03', 'target_executed': False,
    'source_parent': manifest['source_parent'], 'runtime_files': len(manifest['files']),
    'source_commitments': len(manifest['source_files']),
    'tests': {'files': 19, 'passed': 311, 'skipped': 1, 'skip': 'Windows-only launcher boundary'},
    'raw_mcp': {'calls': 154, 'evidence_records': 97, 'successes': 138,
                'expected_refusals': 16, 'sdk_schema_refusals': 3},
    'current_cli': {'calls': 36, 'whole_evidence_pairs': 22, 'expected_refusals': 14},
    'historical_complete_evidence_matches': 67, 'historical_snapshots': 39,
    'arc': {'qualified_mcp_calls': 4, 'identical_complete_instruction_observation': 2518,
            'whole_evidence_equal': False, 'reason': 'Changed bridge/checkpoint source and dependent identity digests.'},
    'package': {'mcp_tools': 209, 'mcp_prompts': 6}, 'discovered_test_files': 1010,
    'dos_com_regression': {'mcp_calls':4,'verified_source_hex':'b82a00c3','instructions':2},
    'owned_lineages': lineages, 'producer_coverage': semantics['producer_coverage'],
    'snapshot_scope': semantics['snapshot'],
    'cache_regression': 'An actual recorded/lookup execution in RawSubjectRetention.test.ts preserves raw identity; the public saved-snapshot case does not establish a provider-cache hit.',
    'limits': ['macOS Ghidra 12.1.4 was exercised; no new Linux/Windows runtime qualification.',
               'Four LLVM producer profiles; 6502/m68k use manual recipes with external producers skipped.',
               'Static import/decoder/mapping observations only; no fixture or target execution.',
               'No Thumb, board, boot, reset-vector, MMIO or runtime/ABI behavior qualification.',
               'RISC-V, expanded MIPS, PowerPC/DOL and the broader Arc investigation remain open.'],
}
with (OUT / 'verification.json').open('x') as file:
    json.dump(result, file, indent=2)
    file.write('\n')
print(json.dumps({key: value for key, value in result.items() if key != 'owned_lineages'}))
