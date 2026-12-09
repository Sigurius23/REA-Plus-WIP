"""Verify physical bytes and independent expectations, without importing product code."""
from pathlib import Path
import hashlib, json, struct
O = Path(__file__).resolve().parent
read = lambda p: json.loads(Path(p).read_text())
sha = lambda b: hashlib.sha256(b).hexdigest()
receipt = O / 'oracles.json'
assert sha(receipt.read_bytes()) == 'c270b2168866efc71bfe52d994b72ac63da246db01f1093d86ea407bae2dcb18'
j = read(receipt)
plan = read(O / 'mcp-final.plan.json')
D = Path(plan['output_dir'])
summary = read(D / 'summary.json')
assert summary['status'] == 'completed' and summary['tools'] == 216
assert summary['verifier_run']['process_lineage']['descendants'] == []
fixtures = {f['path']: f for f in j['fixtures']}
spans = modinfo_rows = version_rows = declarations = 0
records = []

def at(b, loc):
    global spans
    assert 0 <= loc['offset'] <= len(b) - loc['bytes']
    spans += 1
    return b[loc['offset']:loc['offset'] + loc['bytes']]

def check_spans(b, v):
    if isinstance(v, dict):
        if 'offset' in v and 'bytes' in v: at(b, v)
        for c in v.values(): check_spans(b, c)
    elif isinstance(v, list):
        for c in v: check_spans(b, c)

def section(b, index):
    bits, endian = (64 if b[4] == 2 else 32), ('<' if b[5] == 1 else '>')
    off = struct.unpack_from(endian + ('Q' if bits == 64 else 'I'), b, 40 if bits == 64 else 32)[0]
    width = struct.unpack_from(endian + 'H', b, 58 if bits == 64 else 46)[0]
    return struct.unpack_from(endian + ('IIQQQQIIQQ' if bits == 64 else 'IIIIIIIIII'), b, off + index*width)

for c in j['cases']:
    reply = read(D / (c['id'] + '.reply.json'))
    b = Path(c['input']['path']).read_bytes()
    fixture = fixtures[c['input']['path']]
    assert sha(b) == fixture['sha256'] and len(b) == fixture['bytes']
    if not c['expected_success']:
        assert reply['isError'] is True
        error = json.loads(reply['content'][0]['text'])['error']
        # A failed post-read parse/admission must not publish inventory facts.
        if c['id'] != 'file-budget':
            partial = error['details']['partial_observation']
            assert partial['predicate_type'] == 'rea.kernel-module-source-read'
            assert partial['normalized_result']['inventory_status'] == 'unavailable'
        records.append({'case': c['id'], 'expected_refusal': True})
        continue
    ev = read(D / (c['id'] + '.evidence.json'))
    r = ev['normalized_result']
    assert r['artifact'] == {'path': c['input']['path'], 'sha256': sha(b), 'bytes': len(b)}
    assert ev['subject']['digest']['sha256'] == sha(b)
    assert r['profile'] == 'linux-classic-module-metadata'
    check_spans(b, r)
    e = c['expected']
    if 'coverage' in e: assert r['coverage']['status'] == e['coverage'], c['id']
    if 'applicability' in e: assert r['applicability'] == e['applicability'], c['id']
    if 'sections' in e: assert r['coverage']['examined_sections'] == e['sections']
    if 'declarations' in e: assert len(r['section_declarations']) == e['declarations']
    if 'modinfo' in e: assert [[v['key'], v['value']] for v in r['modinfo']['entries']] == e['modinfo'], c['id']
    if 'crcs' in e: assert [v['crc_hex'] for v in r['versions']['entries']] == e['crcs'], c['id']
    if 'version_names' in e: assert [v['name'] for v in r['versions']['entries']] == e['version_names']
    for field in ['modinfo', 'versions']:
        if field+'_status' in e: assert r[field]['status'] == e[field+'_status']
        if r[field] is not None and r[field]['location'] is not None:
            assert sha(at(b, r[field]['location'])) == r[field]['sha256']
    if 'entry_reason' in e: assert r['modinfo']['entries'][0]['reason'] == e['entry_reason']
    if 'version_reason' in e: assert r['versions']['entries'][0]['reason'] == e['version_reason']
    if 'omitted' in e: assert r['modinfo']['entries'][0]['omitted_fields'] == e['omitted']
    if 'signature_status' in e: assert r['signature']['status'] == e['signature_status']
    if 'ksymtab' in e: assert len(r['ksymtab']['sections']) == e['ksymtab']
    for row in r['section_declarations']:
        declarations += 1
        original = section(b, row['index'])
        assert int(row['flags_hex'], 16) == original[2]
        assert int(row['declared_offset']) == original[4]
        assert int(row['declared_bytes']) == original[5]
        assert row['type'] == original[1]
        if row['name_location'] is not None:
            raw = at(b, row['name_location']); assert raw[-1:] == b'\0'
            assert raw[:-1].decode('latin1') == row['name']
        if row['location'] is not None:
            assert row['location'] == {'offset': original[4], 'bytes': original[5]}
            assert sha(at(b, row['location'])) == row['sha256']
    for row in (r['modinfo'] or {}).get('entries', []):
        modinfo_rows += 1
        raw = at(b, row['location'])
        assert sha(raw) == row['raw_sha256']
        if row['raw_hex'] is not None: assert bytes.fromhex(row['raw_hex']) == raw
        record = raw[:-1] if raw[-1:] == b'\0' else raw
        if b'=' in record:
            k, v = record.split(b'=', 1)
            if row['key'] is not None: assert row['key'] == k.decode('latin1')
            if row['value'] is not None: assert row['value'] == v.decode('latin1')
    for row in (r['versions'] or {}).get('entries', []):
        version_rows += 1
        raw = at(b, row['location']); width = 8 if b[4] == 2 else 4
        assert row['crc_hex'] == format(int.from_bytes(raw[:width], 'little' if b[5] == 1 else 'big'), f'0{width*2}x')
        if row['name'] is not None: assert row['name'] == raw[width:].split(b'\0')[0].decode('latin1')
    sig = r['signature']
    if sig is not None and sig['magic'] is not None:
        assert at(b, sig['magic']) == b'~Module signature appended~\n'
        assert sig['magic']['offset'] + sig['magic']['bytes'] == len(b)
        if sig['info'] is not None:
            raw = at(b, sig['info']['location'])
            assert sig['info']['sig_len'] == int.from_bytes(raw[8:12], 'big')
            assert [sig['info'][k] for k in ['algo','hash','id_type','signer_len','key_id_len']] == list(raw[:5])
            assert sig['info']['pad'] == list(raw[5:8])
        if sig['pkcs7'] is not None:
            assert sha(at(b, sig['pkcs7']['location'])) == sig['pkcs7']['sha256']
            assert sig['pkcs7']['location']['bytes'] == sig['info']['sig_len']
    records.append({'case': c['id'], 'evidence_id': ev['evidence_id'], 'independent_source_checks': True})

retained = read(D / 'retained-parent.reply.json')['structuredContent']['result']
exported = read(O / 'module-evidence.json')
assert retained == exported
by_id = {v['evidence_id']: v for v in exported['records']}
for s in plan['steps']:
    f = D / (s['label'] + '.evidence.json')
    if f.exists():
        ev = read(f); assert ev == by_id[ev['evidence_id']]
    if s.get('reference_evidence'): assert read(f) == read(s['reference_evidence'])
for f in j['fixtures']: assert sha(Path(f['path']).read_bytes()) == f['sha256']
result = {'status':'passed', 'calls':summary['calls'], 'fixtures':len(fixtures), 'cases':len(j['cases']), 'source_spans':spans,
          'declarations':declarations, 'modinfo_rows':modinfo_rows, 'version_rows':version_rows, 'retained_records':len(by_id),
          'whole_get_export_equal':True, 'target_executed':False, 'records':records}
(O / 'independent-verification.json').write_text(json.dumps(result, indent=2)+'\n')
print(json.dumps({k:v for k,v in result.items() if k != 'records'}))
