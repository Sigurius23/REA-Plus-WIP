"""Independent read-only checks of separately recorded RISC-V MCP Evidence.

No production imports, subprocesses, provider invocation or target execution.
LLVM observations and full fixture bytes are the external instruction oracle.
Documented assembler aliases may differ; bytes and addresses must be exact.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import re
import struct
import sys
import traceback

OUT = Path(__file__).resolve().parent
ROOT = OUT.parents[1]


def load(path: Path) -> dict:
    return json.loads(path.read_text(encoding='utf-8'))


def sha(path: Path) -> str:
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def address(value: str | int) -> int:
    if isinstance(value, int):
        return value
    if ':' in value:
        space, value = value.rsplit(':', 1)
        assert space.lower() == 'ram', space
    assert re.fullmatch(r'(?:0x)?[0-9a-fA-F]+', value), value
    return int(value.removeprefix('0x'), 16)


def expected_header(fixture: dict) -> dict:
    return dict(elf_class=fixture['elf_class'], byte_order=fixture['byte_order'],
                type=fixture['elf_type'], flags=fixture['e_flags'],
                float_abi_double=fixture['e_flags'] & 6 == 4,
                rvc_declared=bool(fixture['e_flags'] & 1),
                rve_declared=bool(fixture['e_flags'] & 8),
                tso_declared=bool(fixture['e_flags'] & 16))


def check_profile(profile: dict, fixture: dict) -> None:
    assert profile['provider']['id'] == 'ghidra'
    parameters = profile['parameters']
    assert parameters['architecture'] == 'riscv'
    assert parameters['target_format'] == 'elf'
    assert parameters['riscv_elf'] == expected_header(fixture), parameters.get('riscv_elf')
    assert parameters['language_id'] == fixture['language_id']
    assert parameters['compiler_spec_id'] == 'gcc'
    assert parameters['riscv_support_lane'] == f"elf{fixture['elf_class']}-exec-le-double-float-generic-v1"
    assert parameters['riscv_isa_attributes'] == parameters['riscv_linkage'] == 'not-inspected'


def check_evidence(evidence: dict, fixture: dict, step: dict) -> None:
    subject = evidence['subject']
    assert subject['digest']['sha256'] == fixture['sha256']
    assert subject['architecture'] == 'riscv' and subject['format'] == 'elf'
    assert evidence['provider']['id'] == 'ghidra'
    assert evidence['operation'] == step['name']
    assert evidence['parameters'] == step['arguments']
    check_profile(evidence['analysis_profile'], fixture)
    limitations = '\n'.join(evidence['limitations'])
    for pattern in [r'analysis convention', r'\.riscv\.attributes.*not inspected',
                    r'decoder.*superset', r'p-code', r'ET_EXEC.*not establish static linkage',
                    r'PT_INTERP']:
        assert re.search(pattern, limitations, re.I | re.S), pattern


def llvm_instructions(fixture: dict) -> list[dict]:
    rows = []
    for line in fixture['disassembly']['stdout'].splitlines():
        match = re.match(r'^\s*([0-9a-f]+):\s+([0-9a-f]{4}|[0-9a-f]{8})\s+([a-z][a-z0-9.]*)\s*(.*)$', line)
        if match:
            at, encoding, mnemonic, operands = match.groups()
            rows.append(dict(address=int(at, 16), hex=bytes.fromhex(encoding)[::-1].hex(),
                             length=len(encoding) // 2, mnemonic=mnemonic, operands=operands))
    assert rows and ''.join(row['hex'] for row in rows) == fixture['text_hex']
    cursor = fixture['text_address']
    for row in rows:
        assert row['address'] == cursor
        cursor += row['length']
    return rows


def mnemonic_matches(observed: str, expected: str) -> bool:
    # Ghidra and LLVM deliberately differ in assembler pseudo spellings.
    aliases = {'addi': {'addi', 'li', 'mv'}, 'jalr': {'jalr', 'ret', 'jr'},
               'sub': {'sub', 'neg'}, 'bge': {'bge', 'bgez'},
               'jal': {'jal', 'call'}, 'c.jal': {'c.jal', 'jal', 'call'},
               'c.jr': {'c.jr', 'jr', 'ret'}, 'c.mv': {'c.mv', 'mv'}}
    return observed.lower() in aliases.get(expected, {expected, expected.removeprefix('c.')})


def check_image(result: dict, fixture: dict) -> None:
    assert result['status'] == 'unsupported' and result['reason']
    observed = result['observations']
    assert observed['executable_format'] == 'Executable and Linking Format (ELF)'
    assert observed['language_id'] == fixture['language_id'] and observed['compiler_spec_id'] == 'gcc'
    assert address(observed['image_base']) == 0x10000
    assert observed['default_address_space'] == 'ram'
    assert len(observed['source_files']) == 1
    source = observed['source_files'][0]
    assert source['size'] == fixture['bytes']
    assert source['original_sha256'] == source['modified_sha256'] == fixture['sha256']
    assert observed['relocations'] == []
    assert fixture['text_address'] in [address(v) for v in observed['entry_points']]
    # Nonloaded ELF sections occupy named overlay spaces, never RAM. Preserve
    # those namespaces and check their exact source slices independently too.
    fixture_bytes = bytes.fromhex(fixture['hex'])
    for candidate in observed['mappings']:
        bounds = []
        for key in ('start', 'end'):
            value = candidate[key]
            if ':' in value:
                space, value = value.rsplit(':', 1)
                assert space == candidate['address_space']
            else:
                assert candidate['address_space'] == 'ram'
            bounds.append(address(value))
        assert bounds[1] - bounds[0] + 1 == candidate['length']
        if candidate['initialized']:
            assert candidate['source_file_index'] == 0
            offset, length = candidate['file_offset'], candidate['length']
            assert isinstance(offset, int) and offset >= 0
            data = fixture_bytes[offset:offset + length]
            assert len(data) == length and hashlib.sha256(data).hexdigest() == candidate['sha256']
        else:
            assert candidate['source_file_index'] is None and candidate['file_offset'] is None and candidate['sha256'] is None
    mappings = [m for m in observed['mappings'] if m['initialized'] and m['loaded'] and m['address_space'] == 'ram' and
                address(m['start']) <= fixture['text_address'] <= address(m['end'])]
    assert len(mappings) == 1
    mapping = mappings[0]
    assert mapping['loaded'] is True and mapping['overlay'] is False
    assert mapping['source_file_index'] == 0 and mapping['address_space'] == 'ram'
    assert mapping['file_offset'] + fixture['text_address'] - address(mapping['start']) == fixture['text_file_offset']
    start, length = mapping['file_offset'], mapping['length']
    data = bytes.fromhex(fixture['hex'])[start:start + length]
    assert len(data) == length and hashlib.sha256(data).hexdigest() == mapping['sha256']
    assert mapping['length'] == address(mapping['end']) - address(mapping['start']) + 1


def check_refusal(error: dict, oracle: dict, arguments: dict, fixtures: dict) -> None:
    category = oracle['category']
    expected_code = oracle.get('error_code')
    if category in ('refusal', 'provider-refusal'):
        expected_code = 'capability_unavailable'
    assert expected_code is not None and error['code'] == expected_code
    assert error['retryable'] is False
    if category == 'snapshot-mismatch':
        assert error['category'] == 'integrity_mismatch'
        return
    assert category in ('refusal', 'provider-refusal')
    assert error['category'] == 'unsupported_provider'
    details = error['details']
    assert details['operation'] == 'open_binary' and details['selection_reason'] == 'target_unsupported'
    selected = arguments['provider_id']
    assert details['requested_provider_id'] == selected
    rejected = [r for r in details['rejections'] if r['provider_id'] == selected and r['code'] == 'architecture_unsupported']
    assert len(rejected) == 1, rejected
    rejection = rejected[0]
    assert rejection['diagnostics']['target_kind'] == 'executable'
    assert rejection['diagnostics']['target_format'] == 'elf'
    assert rejection['diagnostics']['architecture'] == 'riscv'
    reason = rejection['reason']
    if category == 'provider-refusal':
        assert re.search(r'no qualified RISC-V lane', reason), reason
        return
    fixture = fixtures[oracle['fixture']]
    assert fixture['expected_baseline_admission'] is False
    assert Path(arguments['path']).read_bytes() == bytes.fromhex(fixture['hex'])
    if fixture['byte_order'] == 'big':
        pattern = r'little-endian.*only'
    elif fixture['e_flags'] & 8:
        pattern = r'EF_RISCV_RVE.*16-register'
    elif fixture['e_flags'] & 16:
        pattern = r'EF_RISCV_TSO.*total-store-order'
    elif fixture['elf_type'] != 2:
        pattern = r'ET_EXEC.*e_type ' + str(fixture['elf_type']) + r'\b'
    elif fixture['e_flags'] & 6 != 4:
        pattern = r'EF_RISCV_FLOAT_ABI_DOUBLE'
    else:
        pattern = r'0x' + format(fixture['e_flags'] & ~7, 'x') + r'\b'
    assert re.search(pattern, reason), (pattern, reason)


def check_pseudo(result: object, function: str) -> None:
    assert isinstance(result, str) and result.strip(), function
    assert function in result, result
    assert not re.search(r'unimplemented|unaff_|in_[A-Za-z0-9]+|halt_baddata', result), result
    if function == 'return42':
        assert re.search(r'return\s+(?:0x2a|42)(?:[uUlL]*)\s*;', result), result
    elif function in ('add_double', 'store_double'):
        assert 'double' in result and '+' in result, result
        if function == 'store_double':
            assert re.search(r'\*\s*\w+', result) and re.search(r'\*\s*\w+\s*=', result), result
    elif function in ('memory_add7', 'add3'):
        amount = 7 if function == 'memory_add7' else 3
        assert re.search(r'\+\s*(?:0x0*' + str(amount) + '|' + str(amount) + r')\b', result), result
        if function == 'memory_add7':
            assert re.search(r'\*\s*\w+', result) and re.search(r'\*\s*\w+\s*=', result), result
    elif function == 'abs_value':
        assert '<' in result and re.search(r'-\s*[A-Za-z_]', result), result
    elif function == 'call_add3':
        assert re.search(r'\badd3\s*\(', result), result


def check_decoded(result: dict, fixture: dict, rows: list[dict], step: dict) -> str:
    wanted = address(step['arguments']['address'])
    row = next(r for r in rows if r['address'] == wanted)
    assert result['status'] == 'decoded' and address(result['address']) == wanted
    assert result['bytes'] == row['hex'] and result['length'] == row['length']
    assert result['architecture'] == fixture['language_id']
    assert mnemonic_matches(result['mnemonic'], row['mnemonic']), (result['mnemonic'], row)
    assert result['references_available'] is True and result['decode_source'] == 'listing'
    flow = result['flow']
    call = fixture['direct_call']
    branch = fixture['conditional_branch']
    if wanted == call['source_address']:
        assert flow['kind'] == 'call' and flow['conditional'] is False and flow['computed'] is False
        assert [address(v) for v in flow['direct_destinations']] == [call['target_address']]
        assert any(address(r['target_address']) == call['target_address'] and r['call'] for r in result['references'])
        return 'call'
    if wanted == branch['source_address']:
        assert flow['kind'] == 'jump' and flow['conditional'] is True and flow['computed'] is False
        assert [address(v) for v in flow['direct_destinations']] == [branch['target_address']]
        return 'branch'
    if row['mnemonic'] in ('jalr', 'c.jr'):
        assert flow['kind'] == 'return'
        return 'return'
    assert flow['kind'] == 'fallthrough'
    if row['mnemonic'] == 'fadd.d':
        registers = [c['value'] for o in result['operands'] for c in o['components'] if c['kind'] == 'register']
        assert registers[:3] == ['fa0', 'fa0', 'fa1'], registers
        return 'float-add'
    if row['mnemonic'].removeprefix('c.') in ('lw', 'sw', 'fld', 'fsd'):
        assert result['operands'] and all(o['memory_addressing'] == 'unavailable' for o in result['operands'])
        return 'memory'
    return 'other'


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--plan', type=Path, default=OUT / 'mcp-riscv.plan.json')
    parser.add_argument('--manifest', type=Path, default=OUT / 'runtime-manifest.json')
    parser.add_argument('--report', type=Path, default=OUT / 'semantic-verification.json')
    args = parser.parse_args()
    plan = load(args.plan)
    assert plan['target_executed'] is False
    receipt_path = Path(plan['oracle_receipt'])
    assert sha(receipt_path) == plan['oracle_receipt_sha256']
    receipt = load(receipt_path)
    assert receipt['target_execution'] is False and receipt['software_acquisition'] is False
    assert sha(OUT / receipt['source']['path']) == receipt['source']['sha256']
    assert sha(OUT / receipt['builder']['path']) == receipt['builder']['sha256']
    fixtures = {f['id']: f for f in receipt['fixtures']}
    aliases = {f['filename']: f['id'] for f in fixtures.values()}
    positives = {k: v for k, v in fixtures.items() if v['expected_baseline_admission']}
    assert len(fixtures) == 22 and len(positives) == 4
    for fixture in fixtures.values():
        data = bytes.fromhex(fixture['hex'])
        assert len(data) == fixture['bytes'] and hashlib.sha256(data).hexdigest() == fixture['sha256']
        assert data[:4] == b'\x7fELF' and (32 if data[4] == 1 else 64) == fixture['elf_class']
        endian = '<' if fixture['byte_order'] == 'little' else '>'
        assert data[5] == (1 if endian == '<' else 2)
        assert struct.unpack_from(endian + 'H', data, 16)[0] == fixture['elf_type']
        assert struct.unpack_from(endian + 'H', data, 18)[0] == 243
        assert struct.unpack_from(endian + 'I', data, 48 if data[4] == 2 else 36)[0] == fixture['e_flags']
        path = Path(receipt['binary_directory']) / fixture['filename']
        assert path.read_bytes() == data, path
        for function in fixture.get('functions', []):
            assert data[function['file_offset']:function['file_offset'] + function['size']].hex() == function['hex']
    manifest = load(args.manifest)
    assert manifest['runtime_root'] == plan['runtime_root']
    for row in manifest['files']:
        path = Path(manifest['runtime_root']) / row['path']
        assert path.stat().st_size == row['bytes'] and sha(path) == row['sha256'], path
    for row in manifest['source_files']:
        path = ROOT / row['path']
        assert not path.exists() if row.get('deleted') else sha(path) == row['sha256'], path
    output = Path(plan['output_dir'])
    summary, calls = load(output / 'summary.json'), load(output / 'invocations.json')
    assert summary['status'] == 'completed' and len(calls) == len(plan['steps']) == summary['calls']
    assert summary['successful'] == sum(s['expect_success'] for s in plan['steps'])
    assert summary['errors'] == sum(not s['expect_success'] for s in plan['steps'])
    lineage = summary['verifier_run']['process_lineage']
    assert lineage['status'] == 'verified' and lineage['descendants'] == []
    captured, results, errors, snapshots = {}, {}, [], {}
    refusal_coverage, provider_refusals = set(), set()
    instruction_coverage = {k: set() for k in positives}
    pseudo_coverage = {k: set() for k in positives}
    decode_coverage = {k: set() for k in positives}
    for step, call in zip(plan['steps'], calls):
        label = step['label']
        try:
            oracle = step['oracle']
            assert call['name'] == step['name'] and call['arguments'] == step['arguments']
            assert call['input_schema_valid'] == step.get('expect_input_valid', True)
            assert call['thrown'] is None
            reply = load(output / call['reply'])
            assert (reply.get('isError') is True) == (not step['expect_success'])
            if not step['expect_success']:
                texts = [p['text'] for p in reply['content'] if p['type'] == 'text']
                error = json.loads(texts[0])['error']
                check_refusal(error, oracle, step['arguments'], fixtures)
                if oracle['category'] == 'refusal':
                    refusal_coverage.add(oracle['fixture'])
                elif oracle['category'] == 'provider-refusal':
                    provider_refusals.add(step['arguments']['provider_id'])
                results[label] = error
                continue
            value = reply['structuredContent']
            assert [json.loads(p['text']) for p in reply['content'] if p['type'] == 'text'] == [value]
            category = oracle['category']
            if category in ('open', 'snapshot-open', 'session', 'close', 'bundle', 'closed-session'):
                assert set(value) == {'result'}
                value = value['result']
            results[label] = value
            if category == 'close':
                continue
            if category == 'closed-session':
                assert value['open'] is False
                continue
            if category == 'bundle':
                bundle = load(Path(step['arguments']['path']))
                saved = {e['evidence_id']: e for e in bundle['records']}
                if 'retained_evidence' in oracle:
                    evidence = captured[oracle['retained_evidence']]
                    assert saved[evidence['evidence_id']] == evidence
                continue
            key = oracle['fixture']
            fixture = fixtures[key if key in fixtures else aliases[key]]
            if category in ('open', 'snapshot-open'):
                assert value['kind'] == 'executable' and value['format'] == 'elf'
                assert value['architecture'] == 'riscv' and value['sha256'] == fixture['sha256']
                if category == 'open':
                    assert Path(step['arguments']['path']).read_bytes() == bytes.fromhex(fixture['hex'])
                else:
                    snapshot_path = Path(step['arguments']['snapshot_path'])
                    snapshot = load(snapshot_path)
                    assert snapshot['target']['sha256'] == fixture['sha256']
                    assert snapshot['target']['architecture'] == 'riscv' and snapshot['target']['format'] == 'elf'
                    check_profile(snapshot['binding']['analysis_profile'], fixture)
                    saved = {e['evidence_id']: e for e in snapshot['evidence_bundle']['records']}
                    original = [e for e in captured.values() if e['subject']['digest']['sha256'] == fixture['sha256']]
                    assert original and all(saved[e['evidence_id']] == e for e in original)
                    snapshots[str(snapshot_path)] = dict(records=len(saved), exact_original_records=len(original))
                continue
            if category == 'session':
                assert value['open'] is True and value['sha256'] == fixture['sha256'] and value['architecture'] == 'riscv'
                assert value['format'] == 'elf'
                check_profile(value['analysis_provider_binding']['analysis_profile'], fixture)
                continue
            evidence = load(output / (label + '.evidence.json'))
            assert evidence == value
            check_evidence(evidence, fixture, step)
            captured[label] = evidence
            result = evidence['normalized_result']
            rows = llvm_instructions(fixture)
            function = next((f for f in fixture['functions'] if f['name'] == oracle.get('function')), None)
            if category == 'instructions':
                assert function is not None
                wanted = [r for r in rows if function['address'] <= r['address'] < function['address'] + function['size']]
                assert address(result['procedure']['address']) == function['address']
                assert result['procedure']['name'] == function['name']
                observed = []
                for text in result['instructions']:
                    match = re.fullmatch(r'((?:ram:)?(?:0x)?[0-9a-fA-F]+):\s*(\S+).*', text)
                    assert match, text
                    observed.append((address(match[1]), match[2]))
                assert [r[0] for r in observed] == [r['address'] for r in wanted]
                assert all(mnemonic_matches(o[1], w['mnemonic']) for o, w in zip(observed, wanted)), (observed, wanted)
                body = result['procedure']['body']
                assert body['available'] and body['contains_entry'] and body['total_bytes'] == function['size']
                instruction_coverage[fixture['id']].add(function['name'])
            elif category == 'pseudo':
                assert function is not None
                check_pseudo(result, function['name'])
                pseudo_coverage[fixture['id']].add(function['name'])
            elif category == 'image':
                check_image(result, fixture)
            elif category == 'bytes':
                at, count = address(step['arguments']['address']), step['arguments']['length']
                offset = fixture['text_file_offset'] + at - fixture['text_address']
                expected = bytes.fromhex(fixture['hex'])[offset:offset + count].hex()
                assert result['complete'] is True and result['bytes_hex'] == expected
                assert result['returned_bytes'] == result['requested_bytes'] == count and address(result['address']) == at
            elif category == 'offset':
                at = address(step['arguments']['address'])
                assert address(result['address']) == at
                assert result['file_offset'] == fixture['text_file_offset'] + at - fixture['text_address']
            elif category == 'decoded':
                decode_coverage[fixture['id']].add(check_decoded(result, fixture, rows, step))
            else:
                raise AssertionError(category)
            if 'equal_evidence_to' in oracle:
                assert evidence == captured[oracle['equal_evidence_to']]
        except (AssertionError, KeyError, ValueError, StopIteration, TypeError) as error:
            errors.append(dict(label=label, error_type=type(error).__name__, detail=str(error),
                               verifier_line=traceback.extract_tb(error.__traceback__)[-1].lineno))
    wanted_refusals = {key for key, fixture in fixtures.items() if not fixture['expected_baseline_admission']}
    if refusal_coverage != wanted_refusals:
        errors.append(dict(label='refusal-coverage', missing=sorted(wanted_refusals - refusal_coverage)))
    if provider_refusals != {'hopper', 'radare2'}:
        errors.append(dict(label='provider-refusal-coverage', observed=sorted(provider_refusals)))
    for key, fixture in positives.items():
        wanted = {f['name'] for f in fixture['functions']}
        for label, got, expected in [('instructions', instruction_coverage[key], wanted),
                                     ('pseudo', pseudo_coverage[key], wanted),
                                     ('decoded', decode_coverage[key], {'call', 'branch', 'float-add', 'memory'})]:
            if not expected <= got:
                errors.append(dict(label=key + '-' + label + '-coverage', missing=sorted(expected - got)))
    report = dict(status='failed' if errors else 'passed', fixture_count=len(fixtures),
                  positive_profiles=list(positives), calls=len(calls), evidence_records=len(captured),
                  errors=errors, snapshots=snapshots, runtime_files=len(manifest['files']),
                  metadata_refusals=len(refusal_coverage), provider_refusals=sorted(provider_refusals),
                  source_commitments=len(manifest['source_files']), target_executed=False,
                  verifier_run=summary['verifier_run'],
                  limitations=['Static fixture import/instruction/decompiler observations, not runtime execution.',
                               'ET_EXEC controls are independent wrappers around no-relocation LLVM objects, not source-linked executables.',
                               'Alternate-ABI, BE, and shared negatives are metadata controls; actual ET_REL objects are compiler-produced.',
                               'Native instruction Evidence does not expose general p-code or register storage allocation; mnemonic and operand tokens do not qualify complete ISA semantics.',
                               'ELF generic load-image verification remains unsupported; this verifier checks only the source-owned fixture observations.'])
    with args.report.open('x', encoding='utf-8') as stream:
        json.dump(report, stream, indent=2)
        stream.write('\n')
    print(json.dumps({k: v for k, v in report.items() if k != 'verifier_run'}))
    if errors:
        sys.exit(1)


if __name__ == '__main__':
    main()
