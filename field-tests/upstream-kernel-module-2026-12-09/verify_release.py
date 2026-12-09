"""Bind final shipping bytes, source changes and the public verification receipts."""
from pathlib import Path
import hashlib, json
O = Path(__file__).resolve().parent
R = O.parents[1]
P = R / 'rea-local'
read = lambda p: json.loads(Path(p).read_text())
sha = lambda b: hashlib.sha256(b).hexdigest()
m = read(O / 'runtime-manifest.json')
D = Path(m['runtime_root'])
expected = {f['path']: f for f in m['files']}
actual = set()
for name in ['bridge', 'dist', 'scripts', 'package.json', 'package-lock.json']:
    p = P / name
    for f in (p.rglob('*') if p.is_dir() else [p]):
        if not f.is_file() or '__pycache__' in f.parts or f.suffix in ['.pyc','.class']: continue
        rel = str(f.relative_to(P)); actual.add(rel)
        assert rel in expected, rel
        assert sha(f.read_bytes()) == expected[rel]['sha256'], rel
assert actual == expected.keys()
for f in m['source_files']: assert sha((R/f['path']).read_bytes()) == f['sha256'], f['path']
prior = {f['path']:f['sha256'] for f in read(O/'runtime-manifest-attempt02.json')['files']}
changes = [k for k in sorted(prior.keys() | expected.keys()) if prior.get(k) != expected.get(k,{}).get('sha256')]
assert changes == ['dist/domain/native/kernelModule.js'], changes
third = {f['path']:f['sha256'] for f in read(O/'runtime-manifest-attempt03.json')['files']}
assert third == {k:v['sha256'] for k,v in expected.items()}
for f in ['mcp-final/summary.json', 'mcp-arc/summary.json']:
    j = read(O/f)
    assert j['status'] == 'completed' and j['tools'] == 216
    assert j['verifier_run']['process_lineage']['descendants'] == []
cli = read(O/'cli-final/verification.json')
assert cli['status'] == 'passed' and cli['calls'] == 54
assert cli['whole_evidence_pairs'] == 39 and cli['whole_error_pairs'] == 8
assert cli['verifier_run']['process_lineage']['descendants'] == []
ind = read(O/'independent-verification.json')
assert ind['status'] == 'passed' and ind['calls'] == 61 and ind['retained_records'] == 46
arc = read(O/'arc-comparison.json')
assert arc['status'] == 'passed' and arc['whole_normalized_result_equal']
assert arc['all_other_evidence_fields_equal'] and not arc['whole_evidence_equal']
new = read(O/'mcp-arc/reducer.evidence.json')
assert new['evidence_id'] == arc['current_evidence_id']
bundle = read(O/'arc-evidence.json')
assert new in bundle['records']
entropy = read(O/'mcp-arc/arc-entropy-summary.evidence.json')
assert entropy == read(R/'field-tests/upstream-elf-unwind-2026-12-07/mcp-arc/arc-entropy-summary.evidence.json')
backup = read(O/'arc-checkpoint-backup.json')
data = Path(backup['backup_directory'])/backup['metadata']['source']['file']
assert sha(data.read_bytes()) == backup['metadata']['source']['sha256']
assert new['analysis_profile']['parameters']['checkpoint']['source'] == backup['metadata']['source']
package = json.loads((O/'package-final.log').read_text().splitlines()[-1])
assert package['mcpTools'] == 216 and package['mcpPrompts'] == 6
assert package['verifier_run']['process_lineage']['descendants'] == []
catalog = read(P/'docs/public/product-catalog.json')
providers = catalog['providers']
assert next(p for p in providers if p['id']=='kernel-module-reader')['capabilities'] == ['inspect_kernel_module']
assert 'inspect_kernel_module' not in next(p for p in providers if p['id']=='pwntools-elf')['capabilities']
for f in ['check-final.log','format-final.log','knip-final.log','docs-check-final.log','architecture.log','discovery.log','jscpd-final.log','tests-final.log']:
    assert (O/f).exists()
assert '42 passed' in (O/'tests-final.log').read_text()
assert '2 successful' in (O/'check-final.log').read_text()
assert 'All matched files use the correct format' in (O/'format-final.log').read_text()
assert 'ERROR:' not in (O/'jscpd-final.log').read_text()
assert 'Architecture guards passed' in (O/'architecture.log').read_text()
result = {'status':'passed', 'runtime_root':str(D), 'runtime_files':len(expected),
          'shipping_files_equal_frozen_runtime':True, 'source_hashes_equal':True,
          'attempt02_to_final_runtime_changes':changes, 'attempt03_to_final_runtime_equal':True,
          'mcp_calls':61, 'cli_calls':54, 'whole_evidence_pairs':39, 'whole_typed_error_pairs':8,
          'boundary_completion_tests':42, 'package_tools':216, 'package_prompts':6,
          'catalog_provider_mapping_verified':True, 'arc_whole_normalized_result_equal':True,
          'arc_whole_evidence_equal':False, 'arc_checkpoint_provenance_change_recorded':True,
          'arc_evidence_id':new['evidence_id'], 'target_executed':False}
(O/'shipping-runtime-verification.json').write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps(result))
