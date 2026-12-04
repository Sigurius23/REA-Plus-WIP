"""Independent inert DOL carriers from previously verified LLVM PowerPC bytes.

No production imports, target execution, linker, acquisition or provider run.
The serializer and a separate word-array reader agree on original header facts.
Positive BSS expectations use byte coverage rather than interval subtraction.
"""
from __future__ import annotations

import argparse
import hashlib
import itertools
import json
from pathlib import Path
import shutil
import struct
import tempfile

OUT = Path(__file__).resolve().parent
ROOT = OUT.parents[1]
PRIOR = ROOT / 'field-tests/upstream-powerpc-2026-12-03'
HEADER_BYTES = 0x100
MEMORY_START = 0x80000000
MEMORY_END = 0x81800000
MAIN_ADDRESS = 0x80003100
TAIL_ADDRESS = 0x800040A0
FILE_BYTES = 0xB00
PERMISSIONS = {
    'text': dict(readable=True, writable=False, executable=True),
    'data': dict(readable=True, writable=True, executable=False),
}


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def parse_header(data: bytes) -> dict:
    """Independent reader uses successive word arrays, not serializer offsets."""
    if len(data) < 57 * 4:
        return dict(core_complete=False, available_header_bytes=min(len(data), 256),
                    raw_header_hex=data[:256].hex())
    values = struct.unpack_from('>57I', data)
    offsets, addresses, sizes = values[:18], values[18:36], values[36:54]
    slots = []
    for ordinal in range(18):
        kind, index = ('text', ordinal) if ordinal < 7 else ('data', ordinal - 7)
        slot = dict(kind=kind, index=index, file_offset=offsets[ordinal],
                    address=addresses[ordinal], size=sizes[ordinal], used=sizes[ordinal] != 0)
        slots.append(slot)
    return dict(core_complete=True, available_header_bytes=min(len(data), 256),
                raw_header_hex=data[:256].hex(), slots=slots,
                bss=dict(address=values[54], size=values[55]), entry_point=values[56])


def section(kind: str, index: int, offset: int, address: int, payload: bytes) -> dict:
    return dict(kind=kind, index=index, file_offset=offset, address=address,
                size=len(payload), payload=payload)


def serialize(sections: list[dict], bss: tuple[int, int], entry: int,
              *, mz_prefix: bool = False) -> bytes:
    """Original fixed-offset serializer; no REA+ parser/loader is imported."""
    data = bytearray((index * 37 + 11) & 0xFF for index in range(FILE_BYTES))
    data[:HEADER_BYTES] = bytes(HEADER_BYTES)
    # Unused fields remain deliberate source bytes, not invented load ranges.
    for index in range(7):
        struct.pack_into('>I', data, 0x00 + index * 4, 0x10000000 + index * 0x1234)
        struct.pack_into('>I', data, 0x48 + index * 4, 0xF0000000 + index * 0x1110)
    for index in range(11):
        struct.pack_into('>I', data, 0x1C + index * 4, 0x20000000 + index * 0x111)
        struct.pack_into('>I', data, 0x64 + index * 4, 0x03000000 + index * 0x2220)
    for item in sections:
        index = item['index']
        tables = (0x00, 0x48, 0x90) if item['kind'] == 'text' else (0x1C, 0x64, 0xAC)
        for table, field in zip(tables, ['file_offset', 'address', 'size']):
            struct.pack_into('>I', data, table + index * 4, item[field])
        offset = item['file_offset']
        assert offset >= HEADER_BYTES and offset + item['size'] <= len(data)
        data[offset:offset + item['size']] = item['payload']
    struct.pack_into('>III', data, 0xD8, bss[0], bss[1], entry)
    data[0xE4:0x100] = b'DOL-RESERVED-RAW-FACTS-0123456'[:28]
    data[0xAE0:0xB00] = b'UNMAPPED-TRAILER-0123456789ABCDEF!'[:32]
    if mz_prefix:
        assert not any(item['kind'] == 'text' and item['index'] == 0 for item in sections)
        struct.pack_into('>I', data, 0, 0x4D5A0000)
    assert len(data) == FILE_BYTES
    observed = parse_header(data)
    wanted = [{k: value for k, value in item.items() if k != 'payload'}
              for item in sorted(sections, key=lambda item: (item['kind'] == 'data', item['index']))]
    got = [{k: value for k, value in item.items() if k != 'used'}
           for item in observed['slots'] if item['used']]
    assert got == wanted
    assert observed['bss'] == dict(address=bss[0], size=bss[1]) and observed['entry_point'] == entry
    return bytes(data)


def byte_coverage_gaps(header: dict) -> tuple[list[dict], list[int]]:
    """Independent finite byte-coverage oracle, not the domain's gap algorithm."""
    bss = header['bss']
    start, end = bss['address'], bss['address'] + bss['size']
    data = [item for item in header['slots'] if item['used'] and item['kind'] == 'data']
    holes = [address for address in range(start, end)
             if not any(item['address'] <= address < item['address'] + item['size'] for item in data)]
    gaps = []
    for _, group in itertools.groupby(enumerate(holes), key=lambda pair: pair[1] - pair[0]):
        addresses = [pair[1] for pair in group]
        gaps.append(dict(address=addresses[0], size=len(addresses)))
    overlaps = [item['index'] for item in data
                if start < item['address'] + item['size'] and item['address'] < end]
    assert sum(gap['size'] for gap in gaps) + sum(
        max(0, min(end, item['address'] + item['size']) - max(start, item['address'])) for item in data
    ) == bss['size']
    return gaps, overlaps


def unmapped_ranges(header: dict, size: int) -> list[dict]:
    occupied = sorted((item['file_offset'], item['file_offset'] + item['size'])
                      for item in header['slots'] if item['used'])
    gaps, cursor = [], 0
    for start, end in occupied:
        assert cursor <= start < end <= size
        if cursor < start:
            gaps.append(dict(file_offset=cursor, size=start - cursor))
        cursor = end
    if cursor < size:
        gaps.append(dict(file_offset=cursor, size=size - cursor))
    return gaps


def mutate(original: bytes, offset: int, value: int) -> bytes:
    data = bytearray(original)
    struct.pack_into('>I', data, offset, value)
    return bytes(data)


def fixture(identifier: str, data: bytes, directory: Path, positive: bool,
            *, basis: str, prior: dict, main_slot: int = 0, seed_file: str | None = None) -> dict:
    filename = identifier + '.dol'
    path = directory / filename
    path.write_bytes(data)
    assert path.read_bytes() == data
    header = parse_header(data)
    row = dict(id=identifier, filename=filename, bytes=len(data), sha256=sha(data), hex=data.hex(),
               expected_baseline_admission=positive, expected_auto_format='not-gamecube-dol',
               rejection_basis=None if positive else basis,
               producer='Independent DOL serializer around verified LLVM instruction bytes; not source-linked',
               raw_header_hex=data[:HEADER_BYTES].hex(), raw_header_bytes=min(len(data), HEADER_BYTES),
               header_core_complete=header['core_complete'])
    if not header['core_complete']:
        return row
    row.update(slots=header['slots'], bss=header['bss'], entry_point=header['entry_point'])
    sections = []
    for item in header['slots']:
        if not item['used']:
            continue
        complete = item['file_offset'] + item['size'] <= len(data)
        content = data[item['file_offset']:item['file_offset'] + item['size']] if complete else None
        sections.append({**{k: value for k, value in item.items() if k != 'used'},
                         'source_range_complete': complete, 'hex': None if content is None else content.hex(),
                         'sha256': None if content is None else sha(content),
                         'permissions': PERMISSIONS[item['kind']]})
    row['sections'] = sections
    if not positive:
        return row
    used = [item for item in header['slots'] if item['used']]
    assert len(data) >= HEADER_BYTES
    for item in used:
        assert item['file_offset'] >= HEADER_BYTES and item['file_offset'] + item['size'] <= len(data)
        assert MEMORY_START <= item['address'] < item['address'] + item['size'] <= MEMORY_END
        if item['kind'] == 'text':
            assert item['file_offset'] % 4 == item['address'] % 4 == item['size'] % 4 == 0
    for left, right in itertools.combinations(used, 2):
        assert not (left['address'] < right['address'] + right['size'] and right['address'] < left['address'] + left['size'])
        assert not (left['file_offset'] < right['file_offset'] + right['size'] and right['file_offset'] < left['file_offset'] + left['size'])
    assert header['entry_point'] % 4 == 0
    assert any(item['kind'] == 'text' and item['address'] <= header['entry_point'] < item['address'] + item['size'] for item in used)
    if header['bss']['size']:
        assert MEMORY_START <= header['bss']['address'] < header['bss']['address'] + header['bss']['size'] <= MEMORY_END
        assert not any(item['kind'] == 'text' and header['bss']['address'] < item['address'] + item['size'] and
                       item['address'] < header['bss']['address'] + header['bss']['size'] for item in used)
    row['bss_gaps'], row['bss_overlaps'] = byte_coverage_gaps(header)
    row['unmapped_file_ranges'] = unmapped_ranges(header, len(data))
    row['unmapped_trailer'] = dict(file_offset=0xAE0, size=32, hex=data[0xAE0:0xB00].hex())
    row['language_id'], row['compiler_spec_id'] = 'PowerPC:BE:32:default', 'default'
    main = next(item for item in used if item['kind'] == 'text' and item['index'] == main_slot)
    functions = []
    for function in prior['functions']:
        current = {**function, 'address': main['address'] + function['text_offset'],
                   'file_offset': main['file_offset'] + function['text_offset'],
                   'section_kind': 'text', 'section_index': main_slot,
                   'name_source': 'source-oracle-label; DOL carries no symbol table'}
        assert data[current['file_offset']:current['file_offset'] + current['size']].hex() == current['hex']
        functions.append(current)
    for item in used:
        if item['kind'] == 'text' and item['index'] != main_slot:
            functions.append(dict(name=f'tail_return42_text{item["index"]}', source_function='return42',
                                  text_offset=0, address=item['address'], file_offset=item['file_offset'],
                                  size=8, hex=prior['functions'][0]['hex'], section_kind='text',
                                  section_index=item['index'], name_source='source-oracle-label; no DOL symbols',
                                  semantics='Writes integer42 to R3 and returns through LR.'))
    row['functions'] = functions
    delta = main['address'] - prior['text_address']
    row['direct_call'] = {key: value + delta if key.endswith('_address') else value
                          for key, value in prior['direct_call'].items()}
    row['conditional_branch'] = {key: value + delta if key.endswith('_address') else value
                                 for key, value in prior['conditional_branch'].items()}
    row['main_text'] = dict(kind='text', index=main_slot, address=main['address'],
                            file_offset=main['file_offset'], size=main['size'], hex=prior['text_hex'])
    row['memory_operations'] = prior['memory_operations']
    if seed_file:
        row['seed_file'] = seed_file
        row['seed_file_sha256'] = sha((OUT / seed_file).read_bytes())
    return row


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--keep-binaries', action='store_true')
    args = parser.parse_args()
    receipt_path = PRIOR / 'fixture-oracles.json'
    parent = json.loads(receipt_path.read_text())
    prior = next(row for row in parent['fixtures'] if row['id'] == 'ppc32-be')
    source_path = PRIOR / parent['source']['path']
    assert sha(source_path.read_bytes()) == parent['source']['sha256']
    text = bytes.fromhex(prior['text_hex'])
    assert len(text) == 108 and text[:8].hex() == '3860002a4e800020'
    return42 = text[:8]
    (OUT / 'controls.S').write_bytes(source_path.read_bytes())
    functions = [MAIN_ADDRESS + function['text_offset'] for function in prior['functions']]
    (OUT / 'seeds.tsv').write_text(''.join(f'0x{value:x}\tfunction\n' for value in [*functions, TAIL_ADDRESS]))
    (OUT / 'seeds-all-slots.tsv').write_text(''.join(f'0x{value:x}\tfunction\n' for value in [*functions, *[0x80004000 + index * 0x20 for index in range(1, 7)]]))
    (OUT / 'seeds-mem1-boundary.tsv').write_text(''.join(f'0x{value:x}\tfunction\n' for value in [*functions, 0x817FFFF8]))
    canonical_sections = [section('text', 0, 0x200, MAIN_ADDRESS, text),
                          section('text', 6, 0x500, TAIL_ADDRESS, return42),
                          section('data', 0, 0x700, 0x80005000, bytes.fromhex('000000010000000202030405aabbccdd')),
                          section('data', 10, 0x900, 0x80005020, b'DOLTAIL!')]
    entry = MAIN_ADDRESS + next(function['text_offset'] for function in prior['functions'] if function['name'] == 'call_add3')
    canonical = serialize(canonical_sections, (0x80004FF0, 0x50), entry)
    folder = Path(tempfile.mkdtemp(prefix='rea-dol-oracles-'))
    rows = []
    try:
        def add(identifier: str, data: bytes, positive: bool, basis: str = '', **kwargs) -> None:
            rows.append(fixture(identifier, data, folder, positive, basis=basis, prior=prior, **kwargs))
        add('dol-sparse-bss', canonical, True, seed_file='seeds.tsv')
        add('dol-no-bss', serialize(canonical_sections, (0xDEADBEEF, 0), entry), True, seed_file='seeds.tsv')
        add('dol-covered-bss', serialize(canonical_sections, (0x80005002, 8), entry), True, seed_file='seeds.tsv')
        add('dol-clipped-bss', serialize(canonical_sections, (0x80005008, 0x1C), entry), True, seed_file='seeds.tsv')
        maximum = [canonical_sections[0], *[section('text', index, 0x400 + index * 0x20,
                                                0x80004000 + index * 0x20, return42) for index in range(1, 7)],
                   *[section('data', index, 0x800 + index * 0x10, 0x80006010 + index * 0x10,
                             struct.pack('>I', 0xD0000000 + index)) for index in range(11)]]
        add('dol-all-slots', serialize(maximum, (0x80006000, 0xC0), entry), True, seed_file='seeds-all-slots.tsv')
        add('dol-tail-entry', serialize(canonical_sections, (0x80004FF0, 0x50), TAIL_ADDRESS), True, seed_file='seeds.tsv')
        mz = [{**item, 'index': 2} if item['kind'] == 'text' and item['index'] == 0 else item for item in canonical_sections]
        add('dol-header-looking', serialize(mz, (0x80004FF0, 0x50), entry, mz_prefix=True), True,
            main_slot=2, seed_file='seeds.tsv')
        odd = [item for item in canonical_sections if item['kind'] == 'text'] + [
            section('data', 0, 0x705, 0x80005003, b'ODD-DATA-1234'),
            section('data', 10, 0x90B, 0x80005023, b'ODDTAIL')]
        add('dol-odd-data', serialize(odd, (0x80004FF0, 0x50), entry), True, seed_file='seeds.tsv')
        locations = {('text', 0): 0x600, ('text', 6): 0x300, ('data', 0): 0x500, ('data', 10): 0x200}
        shuffled = [{**item, 'file_offset': locations[item['kind'], item['index']]} for item in canonical_sections]
        add('dol-nonmonotonic-file', serialize(shuffled, (0x80004FF0, 0x50), entry), True, seed_file='seeds.tsv')
        edge = [{**item, 'address': 0x817FFFF8} if item['kind'] == 'text' and item['index'] == 6 else item
                for item in canonical_sections]
        add('dol-mem1-boundary', serialize(edge, (MEMORY_START, 16), 0x817FFFF8), True,
            seed_file='seeds-mem1-boundary.tsv')
        negatives = [
            ('dol-truncated-core', canonical[:0xE0], 'Entry/core header fields are incomplete.'),
            ('dol-truncated-header', canonical[:0xFF], 'Initial profile retains the complete256-byte header; the final reserved byte is missing.'),
            ('dol-file-header-overlap', mutate(canonical, 0x00, 0xF0), 'Used section overlaps the declared256-byte header.'),
            ('dol-file-outside', mutate(canonical, 0x00, FILE_BYTES - 4), 'Used file range exceeds physical bytes.'),
            ('dol-file-overflow', mutate(canonical, 0x00, 0xFFFFFFF0), 'UInt32 offset plus size exceeds file bounds without wrapping.'),
            ('dol-load-below-mem1', mutate(mutate(canonical, 0x48, 0x7FFFFFFC), 0xE0, 0x80000030), 'Section starts below the bounded cached MEM1 window.'),
            ('dol-load-crosses-mem1', mutate(mutate(canonical, 0x48, 0x817FFFC0), 0xE0, 0x817FFFF4), 'Section end exceeds cached MEM1.'),
            ('dol-load-overflow', mutate(mutate(canonical, 0x48, 0xFFFFFFF0), 0xE0, 0xFFFFFFF0), 'UInt32 load address plus size overflows without wrapping; outsideMEM1.'),
            ('dol-text-offset-unaligned', mutate(canonical, 0x00, 0x201), 'Text file offset violates initial mapping alignment policy.'),
            ('dol-text-address-unaligned', mutate(mutate(canonical, 0x48, MAIN_ADDRESS + 1), 0xE0, MAIN_ADDRESS + 56), 'Text load address violates initial PowerPC alignment policy.'),
            ('dol-text-size-unaligned', mutate(canonical, 0x90, len(text) - 1), 'Text size violates initial full-word mapping policy.'),
            ('dol-text-load-overlap', mutate(canonical, 0x48 + 6 * 4, MAIN_ADDRESS + 4), 'Two used text sections overlap in memory.'),
            ('dol-data-load-overlap', mutate(canonical, 0x64, MAIN_ADDRESS + 32), 'Data overlaps used text in memory.'),
            ('dol-file-overlap', mutate(canonical, 0x1C, 0x204), 'Data and text overlap in source-file ranges.'),
            ('dol-entry-unaligned', mutate(canonical, 0xE0, entry + 1), 'Header entry is not instruction-aligned.'),
            ('dol-entry-data', mutate(canonical, 0xE0, 0x80005000), 'Entry is a data-section address rather than used text.'),
            ('dol-entry-unmapped', mutate(canonical, 0xE0, 0x80007000), 'Entry is outside all declared text.'),
            ('dol-no-used-text', mutate(mutate(canonical, 0x90, 0), 0x90 + 6 * 4, 0), 'No used text section supplies an instruction entry.'),
            ('dol-bss-text-overlap', mutate(mutate(canonical, 0xD8, MAIN_ADDRESS + 4), 0xDC, 16), 'BSS overlaps a used text section.'),
            ('dol-bss-below-mem1', mutate(mutate(canonical, 0xD8, 0x7FFFFFFF), 0xDC, 16), 'BSS starts below cached MEM1.'),
            ('dol-bss-crosses-mem1', mutate(mutate(canonical, 0xD8, 0x817FFFF0), 0xDC, 0x20), 'BSS end exceeds cached MEM1.'),
            ('dol-bss-overflow', mutate(mutate(canonical, 0xD8, 0xFFFFFFF0), 0xDC, 0x40), 'UInt32 BSS sum overflows without wrapping; outsideMEM1.'),
        ]
        for identifier, data, reason in negatives:
            add(identifier, data, False, reason)
        sparse, empty, covered, clipped, all_slots = rows[:5]
        assert sparse['bss_gaps'] == [dict(address=0x80004FF0, size=16), dict(address=0x80005010, size=16), dict(address=0x80005028, size=24)]
        assert empty['bss_gaps'] == [] and covered['bss_gaps'] == []
        assert clipped['bss_gaps'] == [dict(address=0x80005010, size=16)]
        assert len(all_slots['sections']) == 18 and len(all_slots['bss_gaps']) == 12
        assert all_slots['bss_overlaps'] == list(range(11))
        receipt = dict(schema='rea-independent-dol-fixtures-v1', binary_directory=str(folder),
                       binary_directory_retained=args.keep_binaries, target_execution=False,
                       software_acquisition=False, production_modules_imported=False,
                       producer_scope='Independent DOL serializer around copied verified LLVM instruction bytes; no ELF/DOL linker or target execution.',
                       source=dict(path='controls.S', bytes=source_path.stat().st_size, sha256=parent['source']['sha256']),
                       builder=dict(path=Path(__file__).name, sha256=sha(Path(__file__).read_bytes())),
                       prior_powerpc_oracle=dict(path=str(receipt_path.relative_to(ROOT)), sha256=sha(receipt_path.read_bytes()),
                                                fixture='ppc32-be', fixture_sha256=prior['sha256'], text_sha256=sha(text),
                                                toolchains=parent['toolchains']),
                       format_references=[dict(url='https://raw.githubusercontent.com/dolphin-emu/dolphin/master/Source/Core/Core/Boot/DolReader.h',
                                               facts='Seven text and eleven data offsets, addresses and sizes followed by BSS address/size and entry; core fields end at0xe4.'),
                                          dict(url='https://raw.githubusercontent.com/dolphin-emu/dolphin/master/Source/Core/Core/Boot/DolReader.cpp',
                                               facts='Reader swaps32-bit words and boot path rounds section reads to32bytes; this static profile maps declared byte ranges only, without boot emulation.')],
                       static_profile=dict(header_bytes=256, memory_start=MEMORY_START, memory_end_exclusive=MEMORY_END,
                                           language_id='PowerPC:BE:32:default', compiler_spec_id='default',
                                           alignment='Text offsets/addresses/sizes4-byte aligned by bounded load policy; not claimed as general DOL format validity.'),
                       caller_selections=[dict(fixture='dol-tail-entry', entry_point='0x800040A0',
                                               canonical_entry_point='0x800040a0', expected='same physical header entry; original caller case/presence retained'),
                                          dict(fixture='dol-sparse-bss', entry_point='0x0000000080003134',
                                               canonical_entry_point='0x80003134', expected='same header entry; original leading zeros retained'),
                                          dict(fixture='dol-sparse-bss', entry_point='0x80003100',
                                               expected='reject mismatching caller entry'),
                                          dict(fixture='dol-sparse-bss', architecture='powerpc',
                                               expected='schema rejects architecture with explicit DOL selection'),
                                          dict(fixture='dol-sparse-bss', omit_format=True,
                                               expected='no implicit DOL detection despite .dol suffix')],
                       fixtures=rows)
        (OUT / 'fixture-oracles.json').write_text(json.dumps(receipt, indent=2) + '\n')
        print(json.dumps(dict(fixtures=len(rows), positives=sum(row['expected_baseline_admission'] for row in rows),
                              negatives=sum(not row['expected_baseline_admission'] for row in rows),
                              binary_directory=str(folder), total_binary_bytes=sum(row['bytes'] for row in rows),
                              max_used_sections=18, max_bss_gaps=12)))
    finally:
        if not args.keep_binaries:
            shutil.rmtree(folder)


if __name__ == '__main__':
    main()
