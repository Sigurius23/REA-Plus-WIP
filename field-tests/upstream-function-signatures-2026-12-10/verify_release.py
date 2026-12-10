"""Independent compiler, public record, rollback, persistence and identity checks."""
from pathlib import Path
import json, hashlib, re
O = Path(__file__).resolve().parent
R = O.parents[1]
P = R / 'rea-local'
read = lambda p: json.loads(p.read_text())
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()

def lineage(v):
    assert v['process_lineage']['status'] == 'verified'
    assert v['process_lineage']['descendants'] == []

m = read(O / 'runtime-manifest.json')
expected_paths = {row['path'] for row in m['files']}
for root in [P, Path(m['runtime_root'])]:
    paths = set()
    for name in ['bridge', 'dist', 'scripts', 'package.json', 'package-lock.json']:
        path = root / name
        paths.update(str(p.relative_to(root)) for p in (path.rglob('*') if path.is_dir() else [path])
                     if p.is_file() and p.suffix not in ['.pyc', '.class'] and '__pycache__' not in p.parts)
    assert paths == expected_paths
    for row in m['files']:
        assert sha(root / row['path']) == row['sha256'], row['path']
for row in m['source_files']:
    assert sha(R / row['path']) == row['sha256'], row['path']

fixtures = read(O / 'fixtures.json')
assert sha(Path(fixtures['source'])) == fixtures['source_sha256']
calls = errors = observations = compiler_prototypes = 0
plans = [O/(name+'.plan.json') for name in read(O/'final-plans.json')]
for path in plans:
    plan = read(path)
    assert plan['runtime_root'] == m['runtime_root']
    d = Path(plan['output_dir'])
    summary = read(d / 'summary.json')
    assert summary['status'] == 'completed' and summary['tools'] == 222
    lineage(summary['verifier_run'])
    calls += summary['calls']
    errors += summary['errors']
    expected = {}
    for step in plan['steps']:
        if step['name'] in ['open_binary', 'close_binary']:
            expected = {}
        p = d / (step['label'] + '.evidence.json')
        if p.exists():
            e = read(p)
            expected[e['evidence_id']] = e
            assert e['parameters'] == step['arguments']
            if step['name'] in ['annotate_native_function', 'define_native_data_types']:
                assert e['authority'] == 'analyst-inference'
            observations += 1
        if step['name'] == 'get_evidence_bundle':
            records = read(d / (step['label']+'.reply.json'))['structuredContent']['result']['records']
            assert {e['evidence_id']: e for e in records} == expected
        if step['name'] == 'export_evidence_bundle':
            records = read(Path(step['arguments']['path']))['records']
            assert {e['evidence_id']: e for e in records} == expected

def result(directory, label):
    return read(O / directory / (label + '.evidence.json'))['normalized_result']

for f in fixtures['cases']:
    arch = f['architecture']
    assert sha(Path(f['path'])) == f['sha256']
    assert sha(Path(f['oracle_path'])) == f['oracle_sha256']
    d = arch + '-main05'
    initial = result(d, 'initial')['annotations']
    assert initial['signature'] == 'int _rea_add(int value)'
    assert initial['signature_source'] == 'user_defined'
    assert initial['comment'] == 'retained finding'
    assert initial['inline_comment'] == 'retained inline'
    assert initial['name'] == '_rea_add'
    assert result(d, 'repeat')['annotations'] == initial
    assert result(d, 'qualified')['dropped_qualifiers'] == [
        {'qualifier': 'const', 'line': 1, 'column': 1, 'parameter_index': None},
        {'qualifier': 'volatile', 'line': 1, 'column': 23, 'parameter_index': 0}]
    for p in (O / d).glob('*-readback.evidence.json'):
        assert read(p)['normalized_result']['annotations'] == initial, p.name
    for name in ['length-exact', 'maximum-admitted', 'line-comment']:
        assert result(d, name)['annotations'] == initial
    assert result(d, 'rename')['annotations']['name'] == 'rea_renamed'
    assert result(d, 'rename')['annotations']['signature'] == 'int rea_renamed(int value)'
    assert result(d, 'body-before')['instructions'] == result(d, 'body-after')['instructions']
    assert result(d, 'body-before')['procedure']['body'] == result(d, 'body-after')['procedure']['body']
    assert result(d, 'ephemeral-original')['signature'] == 'undefined _rea_add()'
    assert result(d, 'ephemeral-type-absent')['status'] == 'unavailable'
    assert result(d, 'varargs')['annotations']['signature'].endswith('(int value, ...)')
    assert result(d, 'restore')['annotations']['signature'] == 'int rea_renamed(int value)'
    for name in ['length-refused', 'maximum-refused', 'grouped-refused', 'type-depth']:
        error = json.loads(read(O / d / (name + '.reply.json'))['content'][0]['text'])['error']
        assert error['code'] == 'resource_constraint' and error['retryable'] is False
        assert 'unchanged' in error['remediation']['action'].lower()
    checkpoint = arch + '-checkpoint-fresh05'
    saved, restored = result(checkpoint, 'persist'), result(checkpoint, 'restored')
    assert saved['effects']['persists_after_close'] is True
    assert restored['effects']['persists_after_close'] is True
    assert restored['annotations']['signature'] == saved['annotations']['signature']
    assert restored['annotations']['signature_source'] == 'user_defined'
    assert restored['annotations']['comment'] == 'saved finding'
    # Read compiler-produced types and formal parameters from the independent object.
    dwarf = (O / (arch + '-dwarf.txt')).read_text()
    blocks = re.split(r'^0x[0-9a-f]+:   DW_TAG_subprogram\n', dwarf, flags=re.M)[1:]
    source_prototypes = {}
    def field(text, key):
        return re.search(key + r'\s+\((?:0x[0-9a-f]+ )?"([^"]+)"\)', text)[1]
    for block in blocks:
        # Stop at the next compilation-unit child: function-pointer types have
        # anonymous formal-parameter children of their own at the same depth.
        block = re.split(r'^0x[0-9a-f]+:   \S', block, maxsplit=1, flags=re.M)[0]
        parts = re.split(r'^0x[0-9a-f]+:     DW_TAG_formal_parameter\n', block, flags=re.M)
        source_prototypes[field(parts[0], 'DW_AT_name')] = (
            field(parts[0], 'DW_AT_type'), [(field(p, 'DW_AT_name'), field(p, 'DW_AT_type')) for p in parts[1:]])
    assert len(source_prototypes) == 4
    grouped = (O / (arch + '-grouped-dwarf.txt')).read_text()
    grouped_block = grouped.split('DW_TAG_formal_parameter', 1)[1]
    assert field(grouped_block, 'DW_AT_name') == 'value'
    assert field(grouped_block, 'DW_AT_type') == 'int'
    grouped_metadata = read(O / 'grouped-compiler-oracles.json')
    assert sha(O / 'grouped-parameter.c') == grouped_metadata['source_sha256']
    grouped_case = next(c for c in grouped_metadata['cases'] if c['architecture'] == arch)
    assert sha(Path(grouped_case['object_path'])) == grouped_case['object_sha256']
    canonical = lambda name: {'unsigned int': 'uint'}.get(name, name)
    for name, label in [('rea_add', 'initial'), ('rea_scale', 'scale'), ('rea_touch', 'touch'), ('rea_apply', 'callback')]:
        n = result(d, label)
        api = n['dossier']['native_api']
        returned, parameters = source_prototypes[name]
        assert api['return_type']['data_type'] == canonical(returned)
        assert [(p['name'], p['data_type']) for p in api['parameters']] == [(k, canonical(v)) for k, v in parameters]
        assert api['signature_source'] == n['annotations']['signature_source'] == 'user_defined'
        assert api['calling_convention'] == n['annotations']['calling_convention']
        assert all(p['size_bytes'] == (4 if p['data_type'] in ['int', 'uint'] else 8) for p in api['parameters'])
        compiler_prototypes += 1

cli = read(O / 'cli-final05/verification.json')
assert cli['status'] == 'passed'
lineage(cli['verifier_run'])
for row in cli['records']:
    if row['case'] == 'output-exists':
        assert row['existing_output_unchanged']
        continue
    plan = read(O / (row['case'] + '.plan.json'))
    step = next(s for s in plan['steps'] if s['name'] == 'annotate_native_function')
    actual = read(O / 'cli-final05' / (row['case'] + '.json'))
    expected = read(Path(plan['output_dir']) / (step['label'] + '.reply.json'))
    if row['whole_evidence_equal']:
        assert actual == expected['structuredContent']
        if row['portable_bundle']:
            assert read(O / 'cli-final05/portable.bundle.json')['records'] == [actual]
    else:
        projected = json.loads(expected['content'][0]['text'])['error']
        error = actual.get('error')
        error = error if isinstance(error, dict) else actual
        assert {k: error[k] for k in projected} == projected

cold = read(O / 'arc-cold05/reducer.evidence.json')
warm = read(O / 'arc-warm05/reducer.evidence.json')
old = read(R / 'field-tests/upstream-pe-unwind-ranges-2026-12-10/arc-final01/reducer.evidence.json')
assert cold['raw_result'] == warm['raw_result'] == old['raw_result']
assert cold['normalized_result'] == warm['normalized_result'] == old['normalized_result']
assert len(warm['normalized_result']['instructions']) == 2518
assert warm['analysis_profile']['parameters']['annotation_policy'] == 'atomic-function-entry-metadata-signatures-v2'
assert cold['analysis_profile'] != old['analysis_profile']
types = read(O / 'native-types-regression03/verification.json')
assert types['status'] == 'passed'
lineage(types['verifier_run'])
previous = read(O / 'runtime-manifest-attempt03.json')
old_files = {r['path']: r['sha256'] for r in previous['files']}
new_files = {r['path']: r['sha256'] for r in m['files']}
assert old_files.keys() == new_files.keys()
assert [p for p in old_files if old_files[p] != new_files[p]] == ['bridge/ghidra/ReaGhidraBridge.java']
for row in previous['files']:
    assert sha(Path(previous['runtime_root']) / row['path']) == row['sha256']
type_calls = sum(len(read(p)) for p in (O / 'native-types-regression03').rglob('invocations.json'))
assert type_calls == 144
checkpoint = read(O / 'arc-checkpoint.json')
assert checkpoint['metadata']['target_sha256'] == warm['subject']['digest']['sha256']
for row in checkpoint['files']:
    assert sha(Path(row['path'])) == row['sha256']
receipt = {'status': 'passed', 'runtime_root': m['runtime_root'], 'runtime_files': len(m['files']),
           'mcp_calls': calls, 'expected_errors': errors, 'retained_observations': observations,
           'native_type_regression_mcp_calls': type_calls, 'total_mcp_calls': calls + type_calls,
           'compiler_prototype_checks': compiler_prototypes, 'cli_calls': cli['calls'],
           'grouped_scalar_compiler_controls': 2,
           'whole_evidence_pairs': cli['whole_evidence_pairs'], 'whole_error_pairs': cli['whole_error_pairs'],
           'arc_raw_normalized_unchanged': True, 'arc_cold_evidence_id': cold['evidence_id'],
           'arc_warm_evidence_id': warm['evidence_id'], 'target_executed': False}
(O / 'release-verification.json').write_text(json.dumps(receipt, indent=2) + '\n')
print(json.dumps(receipt))
