"""Independent source-byte, authored-graph, LLVM and public adapter checks."""
from pathlib import Path
import hashlib, json, re, struct

O = Path(__file__).resolve().parent
R = O.parents[1]
P = R / 'rea-local'
read = lambda p: json.loads(p.read_text())

def sha(path):
    h = hashlib.sha256()
    with path.open('rb') as f:
        for b in iter(lambda: f.read(1048576), b''):
            h.update(b)
    return h.hexdigest()

def source(path, offset, size):
    with path.open('rb') as f:
        f.seek(offset)
        b = f.read(size)
    assert len(b) == size
    return b

def lineage(value):
    assert value['process_lineage']['status'] == 'verified'
    assert value['process_lineage']['descendants'] == []

m = read(O / 'runtime-manifest.json')
expected_paths = {row['path'] for row in m['files']}
for root in [Path(m['runtime_root']), P]:
    actual_paths = set()
    for name in ['bridge', 'dist', 'scripts', 'package.json', 'package-lock.json']:
        path = root / name
        actual_paths.update(str(p.relative_to(root)) for p in (path.rglob('*') if path.is_dir() else [path])
                            if p.is_file() and p.suffix not in ['.pyc', '.class'] and '__pycache__' not in p.parts)
    assert actual_paths == expected_paths
for row in m['files']:
    for root in [Path(m['runtime_root']), P]:
        assert sha(root / row['path']) == row['sha256'], row['path']
for row in m['source_files']:
    assert sha(R / row['path']) == row['sha256'], row['path']

fixtures = {c['path']: c for c in read(O / 'fixtures.json')['cases']}
digests = {}
evidence_checks = byte_checks = overlay_checks = mcp_calls = 0
graphs = []
main = read(O / 'mcp-final04.plan.json')
for name in ['mcp-final04', 'real-full01', 'graph-full01']:
    plan = read(O / (name + '.plan.json'))
    d = Path(plan['output_dir'])
    summary = read(d / 'summary.json')
    assert summary['status'] == 'completed' and summary['tools'] == 222
    lineage(summary['verifier_run'])
    calls = read(d / 'invocations.json')
    mcp_calls += len(calls)
    export_path = Path(next(s for s in plan['steps'] if s['name'] == 'export_evidence_bundle')['arguments']['path'])
    exported = read(export_path)['records']
    retained = read(d / 'get.reply.json')['structuredContent']['result']['records']
    observed = []
    for step in plan['steps']:
        if not step['name'].startswith('inspect_pe_') or not step['expect_success']:
            continue
        e = read(d / (step['label'] + '.evidence.json'))
        observed.append(e)
        if step['name'] == 'inspect_pe_overlay':
            assert e == read(Path(step['baseline_file'])), step['label']
            overlay_checks += 1
            continue
        n = e['normalized_result']
        path = Path(n['artifact']['path'])
        c = fixtures[str(path)]
        if path not in digests:
            digests[path] = sha(path)
        assert n['artifact'] == {'path': str(path), 'sha256': digests[path], 'bytes': path.stat().st_size}
        if 'sha256' in c:
            assert digests[path] == c['sha256']
        if c.get('installed_source'):
            assert sha(Path(c['installed_source'])) == c['installed_sha256']
        if c['authored']:
            assert n['image_base'] == c['image_base']
            slot = n['exception_directory']['source']
            if slot is not None:
                assert struct.unpack('<II', source(path, slot['offset'], slot['bytes'])) == (c['directory_rva'], c['directory_size'])
        for entry in n['entries']:
            at = entry['source']
            values = struct.unpack('<III', source(path, at['offset'], at['bytes']))
            assert values == tuple(int(entry[k], 16) for k in ['begin_rva', 'end_rva', 'unwind_rva'])
            if c['authored']:
                assert at['offset'] == c['directory_offset'] + entry['index'] * 12
                assert values == tuple(c['rows'][c['order'][entry['index']]])
            header = entry['unwind_header']
            if header is not None:
                b = source(path, header['offset'], header['bytes'])
                assert b.hex() == header['hex']
                assert entry['unwind_version'] == b[0] & 7
                assert entry['unwind_raw_flags'] == b[0] >> 3
                if entry['unwind_version'] in [1, 2]:
                    assert entry['unwind_code_count'] == b[2]
                else:
                    assert entry['unwind_flags'] is None and entry['unwind_code_count'] is None
            parent = entry['parent']
            if parent is not None:
                at = parent['source']
                assert struct.unpack('<III', source(path, at['offset'], at['bytes'])) == tuple(int(parent[k], 16) for k in ['begin_rva', 'end_rva', 'unwind_rva'])
            byte_checks += 1
        if c['name'] in ['primary', 'chain-65', 'chain-65536', 'shuffled-forest', 'sparse-wide']:
            assert n['coverage']['status'] == ('partial' if c['name'] == 'shuffled-forest' else 'complete')
            assert n['coverage']['total_entries'] == c['count']
            physical = {logical: index for index, logical in enumerate(c['order'])}
            # Authored parent relations, independently walked without product imports.
            for entry in n['entries']:
                logical = c['order'][entry['index']]
                parent = c['parents'][logical]
                if parent is not None:
                    assert entry['parent']['index'] == physical[parent]
                while c['parents'][logical] is not None:
                    logical = c['parents'][logical]
                assert entry['primary_index'] == physical[logical]
                index = entry['index']
                unsorted = index > 0 and c['rows'][c['order'][index]][0] < c['rows'][c['order'][index - 1]][0]
                assert entry['issues'] == (['unsorted'] if unsorted else [])
            graphs.append({'case': c['name'], 'page': step['label'], 'rows_checked': len(n['entries'])})
        evidence_checks += 1
    assert sorted(observed, key=lambda e: e['evidence_id']) == sorted(exported, key=lambda e: e['evidence_id'])
    assert exported == retained

def result(label, directory='mcp-final04'):
    return read(O / directory / (label + '.evidence.json'))['normalized_result']

for name in ['cycle', 'cycle-tail']:
    n = result(name)
    assert n['coverage']['status'] == 'partial'
    assert all(e['primary_index'] is None and 'chain_cycle' in e['issues'] for e in n['entries'])
for name, issue in [('missing', 'chain_parent_missing'), ('mismatch', 'chain_parent_mismatch')]:
    n = result(name)
    assert all(e['primary_index'] is None and issue in e['issues'] for e in n['entries'][1:])
for name, issue in [('unknown-version', 'unwind_version_unknown'), ('unknown-flags', 'unwind_flags_unknown'), ('conflict-flags', 'unwind_flags_conflict')]:
    n = result(name)
    assert n['entries'][1]['kind'] == 'unknown' and issue in n['entries'][1]['issues']
    assert n['entries'][2]['primary_index'] is None and 'chain_primary_unknown' in n['entries'][2]['issues']
for name in ['arm64-declared', 'distlib-t64-arm', 'distlib-w64-arm']:
    n = result(name)
    assert n['exception_directory']['status'] == 'unsupported_machine'
    assert n['exception_directory']['size'] > 0
    assert n['coverage']['status'] == 'unavailable'
    assert all(v is None for k, v in n['coverage'].items() if k != 'status')
    assert n['page']['total'] is None and n['entries'] == []
for name in ['absent', 'no-slot', 'pe32-absent', 'distlib-t32', 'distlib-w32']:
    n = result(name)
    assert n['exception_directory']['status'] == 'absent' and n['coverage']['total_entries'] == 0
assert result('deep-last')['entries'][0]['index'] == 65535
assert len(result('large-page')['entries']) == 5000
assert result('short-directory')['coverage']['trailing_bytes'] == 5
assert result('short-directory')['exception_directory']['status'] == 'present'
for name, index, basis in [('duplicate', 0, 'descriptor-values'), ('duplicate-indirect', 1, 'table-record-address')]:
    parent = result(name)['entries'][2]['parent']
    assert (parent['index'], parent['matching_entries'], parent['resolution_basis']) == (index, 2, basis)
assert max(e['unwind_header']['offset'] for e in result('sparse-wide')['entries']) > 0xffffffff

# Compare every x64 row and framing field with the external LLVM report.
llvm_rows = 0
for name in ['distlib-t64', 'distlib-w64']:
    n = result(name, 'real-full01')
    text = (O / 'llvm' / (name + '.txt')).read_text()
    blocks = re.split(r'^  RuntimeFunction \{\n', text, flags=re.M)[1:]
    assert len(blocks) == len(n['entries']) == n['coverage']['total_entries']
    base = int(re.search(r'^\s*ImageBase: (0x[0-9A-Fa-f]+)', text, re.M)[1], 0)
    assert int(n['image_base'], 16) == base
    for e, block in zip(n['entries'], blocks):
        for key, field in [('StartAddress', 'begin_rva'), ('EndAddress', 'end_rva'), ('UnwindInfoAddress', 'unwind_rva')]:
            printed = int(re.search(key + r': \((0x[0-9A-Fa-f]+)\)', block)[1], 0)
            assert printed - base == int(e[field], 16)
        assert int(re.search(r'Version: (\d+)', block)[1]) == e['unwind_version']
        assert int(re.search(r'Flags \[ \((0x[0-9A-Fa-f]+)\)', block)[1], 0) == e['unwind_raw_flags']
        assert int(re.search(r'UnwindCodeCount: (\d+)', block)[1]) == e['unwind_code_count']
        llvm_rows += 1

for name, knob in [('file-budget', 'max_file_bytes'), ('entry-budget', 'max_entries'), ('table-budget', 'max_table_bytes'), ('read-budget', 'max_read_bytes'), ('output-budget', 'max_output_bytes')]:
    e = json.loads(read(O / 'mcp-final04' / (name + '.reply.json'))['content'][0]['text'])['error']
    assert e['code'] == 'resource_constraint' and e['retryable'] is False
    assert knob in e['remediation']['action']
assert result('table-exact')['coverage']['total_entries'] == 1
assert result('counts-output-small')['page']['returned'] == 0

cli = read(O / 'cli-final01/verification.json')
assert cli['status'] == 'passed'
lineage(cli['verifier_run'])
for row in cli['records']:
    if row['case'] == 'portable':
        continue
    case = row['case']
    directory = 'mcp-final04'
    if case.startswith('full-'):
        case = case[5:]
        directory = 'real-full01' if case.startswith('distlib-') else 'graph-full01'
    expected = read(O / directory / (case + '.reply.json'))
    actual = read(O / 'cli-final01' / (row['case'] + '.json'))
    if row.get('whole_evidence_equal'):
        assert actual == expected['structuredContent']
    else:
        projection = json.loads(expected['content'][0]['text'])['error']
        error = actual.get('error')
        error = error if isinstance(error, dict) else actual
        assert {k: error[k] for k in projection} == projection
portable = read(O / 'cli-final01/portable.bundle.json')['records']
assert portable == [read(O / 'mcp-final04/primary.evidence.json')]
arc = read(O / 'arc-final01/reducer.evidence.json')
baseline = read(R / 'field-tests/upstream-native-type-definitions-2026-12-10/arc-warm-final05/reducer.evidence.json')
assert arc == baseline
arc_summary = read(O / 'arc-final01/summary.json')
assert arc_summary['status'] == 'completed'
lineage(arc_summary['verifier_run'])
assert len(arc['normalized_result']['instructions']) == 2518

receipt = {'status': 'passed', 'runtime_root': m['runtime_root'], 'runtime_files': len(m['files']),
           'mcp_calls': mcp_calls + arc_summary['calls'], 'mcp_expected_errors': 16,
           'unwind_evidence_checks': evidence_checks, 'entry_byte_checks': byte_checks,
           'authored_graph_pages': graphs, 'llvm_complete_x64_rows': llvm_rows,
           'old_overlay_whole_evidence_unchanged': overlay_checks, 'cli_calls': cli['calls'],
           'whole_evidence_pairs': cli['whole_evidence_pairs'], 'whole_error_pairs': cli['whole_error_pairs'],
           'arc_whole_evidence_unchanged': arc['evidence_id'], 'target_executed': False}
(O / 'release-verification.json').write_text(json.dumps(receipt, indent=2) + '\n')
print(json.dumps(receipt))
