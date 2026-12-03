"""Independent inert raw-CPU producers and mapping/byte oracles.

No REA+ module is imported, no fixture is executed and no software is acquired.
LLVM assembles four small source-owned controls; two manual recipes are checked
against primary manuals and explicitly lack an installed assembler/disassembler.
All binary objects/images live in a fresh owned temporary directory. The study
retains UTF-8 source, producer stdout and exact hex/hash receipts only.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile
import xml.etree.ElementTree as ET

OUT = Path(__file__).resolve().parent
LLVM = Path('/opt/homebrew/opt/llvm/bin')
GHIDRA = Path('/opt/homebrew/Cellar/ghidra/12.1.4/libexec')
PREFIX = b'RAW-MAP!' + bytes.fromhex('1122334455667788')
TRAILER = bytes.fromhex('deadbeef')
MANUALS = {
    '6502': {
        'url': 'https://www.westerndesigncenter.com/documentation/w65c02s.pdf',
        'title': 'W65C02S Datasheet, February 16, 2024',
        'page': 22,
        'basis': 'Opcode matrix: A9 is LDA immediate, 60 is RTS. Both are common legacy 6502 instructions, not new 65C02-only instructions.',
    },
    'm68k': {
        'url': 'https://www.nxp.com/docs/en/reference-manual/M68000PRM.pdf',
        'title': 'Motorola M68000 Family Programmer Reference Manual, 1992',
        'pages': ['4-134', '4-169'],
        'pdf_pages': [238, 273],
        'basis': 'MOVEQ encoding is 0111/Dn/0/imm8; D0 and immediate42 yield 702a. RTS instruction bits yield 4e75. Words are emitted big-endian.',
    },
}
PROFILES = [
    {'architecture': 'x86', 'triple': 'i386-unknown-none', 'language_id': 'x86:LE:32:default',
     'compiler_spec_id': 'gcc', 'ldefs': 'x86/data/languages/x86.ldefs',
     'load_address': 0x10000000, 'width': 32, 'byte_order': 'little',
     'source': '.text\n.globl probe\nprobe:\nmovl $42, %eax\nret\n',
     'code_hex': 'b82a000000c3', 'register': 'eax', 'return_offset': 5,
     'instructions': [('mov', 5), ('ret', 1)]},
    {'architecture': 'x86_64', 'triple': 'x86_64-unknown-none', 'language_id': 'x86:LE:64:default',
     'compiler_spec_id': 'gcc', 'ldefs': 'x86/data/languages/x86.ldefs',
     'load_address': 0x140000000, 'width': 64, 'byte_order': 'little',
     'source': '.text\n.globl probe\nprobe:\nmovl $42, %eax\nret\n',
     'code_hex': 'b82a000000c3', 'register': 'eax (zero-extends rax)', 'return_offset': 5,
     'instructions': [('mov', 5), ('ret', 1)]},
    {'architecture': 'arm', 'triple': 'armv7-none-eabi', 'language_id': 'ARM:LE:32:v7',
     'compiler_spec_id': 'default', 'ldefs': 'ARM/data/languages/ARM.ldefs',
     'load_address': 0x08000000, 'width': 32, 'byte_order': 'little',
     'source': '.syntax unified\n.arm\n.text\n.globl probe\nprobe:\nmov r0, #42\nbx lr\n',
     'code_hex': '2a00a0e31eff2fe1', 'register': 'r0', 'return_offset': 4,
     'instructions': [('mov', 4), ('bx', 4)], 'objdump_options': ['--mcpu=cortex-a9']},
    {'architecture': 'arm64', 'triple': 'aarch64-none-elf', 'language_id': 'AARCH64:LE:64:v8A',
     'compiler_spec_id': 'default', 'ldefs': 'AARCH64/data/languages/AARCH64.ldefs',
     'load_address': 0x180000000, 'width': 64, 'byte_order': 'little',
     'source': '.text\n.globl probe\nprobe:\nmov w0, #42\nret\n',
     'code_hex': '40058052c0035fd6', 'register': 'w0 (zero-extends x0)', 'return_offset': 4,
     'instructions': [('mov', 4), ('ret', 4)]},
    {'architecture': '6502', 'language_id': '6502:LE:16:default',
     'compiler_spec_id': 'default', 'ldefs': '6502/data/languages/6502.ldefs',
     'load_address': 0x2000, 'width': 16, 'byte_order': 'little',
     'source': '; Manual instruction recipe; no installed external assembler.\nLDA #$2A\nRTS\n',
     'code_hex': 'a92a60', 'register': 'A', 'return_offset': 2,
     'instructions': [('lda', 2), ('rts', 1)]},
    {'architecture': 'm68k', 'language_id': '68000:BE:32:default',
     'compiler_spec_id': 'default', 'ldefs': '68000/data/languages/68000.ldefs',
     'load_address': 0x00200000, 'width': 32, 'byte_order': 'big',
     'source': '; Manual instruction recipe; no installed external assembler.\nMOVEQ #42,D0\nRTS\n',
     'code_hex': '702a4e75', 'register': 'D0', 'return_offset': 2,
     'instructions': [('moveq', 2), ('rts', 2)]},
]


def sha(path: Path) -> str:
    with path.open('rb') as file:
        return hashlib.file_digest(file, 'sha256').hexdigest()


def run(command: list[str]) -> dict:
    result = subprocess.run(command, capture_output=True, text=True, timeout=30)
    record = {'argv': command, 'exit_code': result.returncode,
              'stdout': result.stdout, 'stderr': result.stderr}
    assert result.returncode == 0, record
    return record


def elf_text(path: Path) -> bytes:
    """Independent ELF section reader cross-checks llvm-objcopy's exact output."""
    data = path.read_bytes()
    assert data[:4] == b'\x7fELF' and data[4] in [1, 2] and data[5] in [1, 2]
    endian = '<' if data[5] == 1 else '>'
    is64 = data[4] == 2
    shoff = struct.unpack_from(endian + ('Q' if is64 else 'I'), data, 40 if is64 else 32)[0]
    entsize, count, names_index = struct.unpack_from(endian + 'HHH', data, 58 if is64 else 46)
    fmt = endian + ('IIQQQQIIQQ' if is64 else 'IIIIIIIIII')
    assert entsize >= struct.calcsize(fmt) and shoff + count * entsize <= len(data)
    sections = [struct.unpack_from(fmt, data, shoff + i * entsize) for i in range(count)]
    names = sections[names_index]
    names_data = data[names[4]:names[4] + names[5]]
    chosen = []
    for i, section in enumerate(sections):
        name = names_data[section[0]:].split(b'\0', 1)[0]
        if name == b'.text':
            assert section[4] + section[5] <= len(data)
            chosen.append((i, section))
    assert len(chosen) == 1
    index, section = chosen[0]
    assert not any(s[1] in [4, 9] and s[7] == index and s[5] != 0 for s in sections), 'Fixture code must not need relocation'
    return data[section[4]:section[4] + section[5]]


def independent_decode(architecture: str, code: bytes) -> None:
    """Decode only our literal two-instruction witnesses, not arbitrary binaries."""
    if architecture in ['x86', 'x86_64']:
        assert len(code) == 6 and code[0] == 0xb8 and code[-1] == 0xc3
        assert int.from_bytes(code[1:5], 'little') == 42
    elif architecture == 'arm':
        first, last = struct.unpack('<II', code)
        assert first & 0xffffff00 == 0xe3a00000 and first & 0xff == 42
        assert last == 0xe12fff1e
    elif architecture == 'arm64':
        first, last = struct.unpack('<II', code)
        assert first & 0xff80001f == 0x52800000 and (first >> 5) & 0xffff == 42
        assert last == 0xd65f03c0
    elif architecture == '6502':
        assert code == bytes([0xa9, 42, 0x60])
    elif architecture == 'm68k':
        first, last = struct.unpack('>HH', code)
        assert first == 0x7000 | 42 and last == 0x4e75
    else:
        raise AssertionError(architecture)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--receipt', type=Path, default=OUT / 'fixture-receipt.json')
    args = parser.parse_args()
    assert not args.receipt.exists(), 'Preserve an existing qualification receipt; select a new receipt path'
    scratch = Path(tempfile.mkdtemp(prefix='rea-raw-images-oracles-'))
    sources = OUT / 'sources'
    sources.mkdir(exist_ok=True)
    tools = []
    for name in ['llvm-mc', 'llvm-objcopy', 'llvm-objdump']:
        selected = LLVM / name
        assert selected.is_file(), selected
        tools.append({'name': name, 'selected_path': str(selected), 'real_path': str(selected.resolve()),
                      'sha256': sha(selected), 'version': run([str(selected), '--version'])['stdout']})
    files, producers, languages = [], [], []

    def emit(name: str, data: bytes, architecture: str, expected: dict) -> dict:
        path = scratch / name
        path.write_bytes(data)
        row = {'name': name, 'path': str(path), 'architecture': architecture, 'bytes': len(data),
               'sha256': sha(path), 'hex': data.hex(), 'expected': expected}
        files.append(row)
        return row

    for profile in PROFILES:
        architecture = profile['architecture']
        source = sources / f'{architecture}.s'
        if source.exists():
            assert source.read_text() == profile['source']
        else:
            source.write_text(profile['source'])
        code = bytes.fromhex(profile['code_hex'])
        independent_decode(architecture, code)
        ldefs = GHIDRA / 'Ghidra/Processors' / profile['ldefs']
        assert ldefs.is_file(), ldefs
        matches = [language for language in ET.parse(ldefs).getroot().findall('language')
                   if language.attrib['id'] == profile['language_id']]
        assert len(matches) == 1
        language = matches[0]
        assert language.attrib['size'] == str(profile['width']) and language.attrib['endian'] == profile['byte_order']
        assert any(c.attrib['id'] == profile['compiler_spec_id'] for c in language.findall('compiler'))
        languages.append({'architecture': architecture, 'path': str(ldefs), 'sha256': sha(ldefs),
                          'language': language.attrib, 'description': language.findtext('description'),
                          'compiler_specs': [c.attrib for c in language.findall('compiler')]})
        if 'triple' in profile:
            object_file, code_file = scratch / f'{architecture}.o', scratch / f'{architecture}.code'
            commands = [run([str(LLVM / 'llvm-mc'), '-triple=' + profile['triple'], '-filetype=obj', str(source), '-o', str(object_file)]),
                        run([str(LLVM / 'llvm-objcopy'), '-O', 'binary', '--only-section=.text', str(object_file), str(code_file)]),
                        run([str(LLVM / 'llvm-objdump'), '--disassemble', *profile.get('objdump_options', []), str(object_file)])]
            assert code_file.read_bytes() == elf_text(object_file) == code
            disassembly = commands[-1]['stdout'].lower()
            assert '<unknown>' not in disassembly
            assert all(mnemonic in disassembly for mnemonic, _ in profile['instructions'])
            producers.append({'architecture': architecture, 'status': 'assembled-extracted-and-disassembled',
                              'source': str(source.relative_to(OUT)), 'source_sha256': sha(source),
                              'object_sha256': sha(object_file), 'object_bytes': object_file.stat().st_size,
                              'text_hex': code.hex(), 'commands': commands})
        else:
            candidates = ['ca65', 'cl65'] if architecture == '6502' else ['m68k-elf-as', 'm68k-linux-gnu-as', 'vasmm68k_mot']
            assert not any(shutil.which(name) for name in candidates), 'New assembler present; explicitly qualify rather than silently skip'
            producers.append({'architecture': architecture, 'status': 'manual-recipe-external-producer-skipped',
                              'reason': 'No matching assembler/disassembler installed on PATH; Homebrew LLVM registered targets omit this architecture',
                              'checked_executables': candidates, 'source': str(source.relative_to(OUT)),
                              'source_sha256': sha(source), 'manual': MANUALS[architecture]})
        base, offset = profile['load_address'], len(PREFIX)
        body = []
        at = offset
        for mnemonic, length in profile['instructions']:
            body.append({'file_offset': at, 'bytes': length, 'hex': code[at - offset:at - offset + length].hex(),
                         'mnemonic_family': mnemonic})
            at += length
        selections = [
            {'label': 'distinct-base-and-entry', 'load_address': hex(base), 'entry_point': hex(base + offset), 'entry_file_offset': offset},
            {'label': 'same-bytes-relocated', 'load_address': hex(base + 0x1000), 'entry_point': hex(base + 0x1000 + offset), 'entry_file_offset': offset},
            {'label': 'same-map-return-entry', 'load_address': hex(base), 'entry_point': hex(base + offset + profile['return_offset']), 'entry_file_offset': offset + profile['return_offset']},
        ]
        expected = {'kind': 'raw-load-candidate', 'byte_order': profile['byte_order'], 'analysis_address_width': profile['width'],
                    'language_id': profile['language_id'], 'compiler_spec_id': profile['compiler_spec_id'],
                    'code_range': {'offset': offset, 'bytes': len(code), 'hex': code.hex()},
                    'instructions': body, 'selections': selections,
                    'conditional_register_observation': {'entry_file_offset': offset, 'register': profile['register'], 'value': 42,
                        'qualification': 'If these literal instructions execute under the selected ISA from the first instruction and reach the return; no ABI, host execution or actual runtime return is asserted.'},
                    'data_ranges': [{'offset': 0, 'bytes': offset, 'hex': PREFIX.hex()},
                                    {'offset': offset + len(code), 'bytes': len(TRAILER), 'hex': TRAILER.hex()}]}
        emit(f'{architecture}.bin', PREFIX + code + TRAILER, architecture, expected)
    # Header-looking bytes must remain caller-selected raw data under a forced raw load.
    x86 = next(p for p in PROFILES if p['architecture'] == 'x86')
    prefix = b'MZ' + b'\0' * 14
    emit('header-looking-x86.bin', prefix + bytes.fromhex(x86['code_hex']) + TRAILER, 'x86', {
        'kind': 'forced-raw-header-candidate', 'load_address': '0x30000000', 'entry_point': '0x30000010',
        'code_range': {'offset': 16, 'bytes': 6, 'hex': x86['code_hex']},
        'qualification': 'MZ prefix is raw bytes, not proof of a valid executable header. Explicit raw selection preserves it.'})
    # A data-prefixed image can have a byte-aligned mapping base and an aligned instruction entry.
    arm = next(p for p in PROFILES if p['architecture'] == 'arm')
    emit('arm-unaligned-load.bin', PREFIX + b'XYZ' + bytes.fromhex(arm['code_hex']) + TRAILER, 'arm', {
        'kind': 'raw-load-candidate', 'load_address': '0x08000001', 'entry_point': '0x08000014',
        'entry_file_offset': 19, 'code_range': {'offset': 19, 'bytes': 8, 'hex': arm['code_hex']},
        'qualification': 'Only instructions require four-byte alignment; prefixed data permits a byte-aligned mapping base.'})
    emit('empty.bin', b'', 'x86', {'kind': 'refusal', 'reason': 'empty file'})
    emit('6502-top-byte.bin', bytes([0x60]), '6502', {
        'kind': 'raw-load-candidate', 'load_address': '0xffff', 'entry_point': '0xffff',
        'code_range': {'offset': 0, 'bytes': 1, 'hex': '60'}, 'qualification': 'One byte fits exactly at the analysis 16-bit address-space end.'})
    negatives = []
    for profile in PROFILES:
        maximum = (1 << profile['width']) - 1
        negatives.append({'label': profile['architecture'] + '-map-overflow', 'fixture': profile['architecture'] + '.bin',
                          'architecture': profile['architecture'], 'load_address': hex(maximum - 15),
                          'entry_point': hex(maximum - 15), 'reason': 'mapped bytes exceed the selected analysis address width'})
    negatives.extend([
        {'label': 'arm-misaligned-entry', 'fixture': 'arm.bin', 'architecture': 'arm', 'load_address': '0x08000000', 'entry_point': '0x08000011', 'reason': 'A32 entry must be four-byte aligned; odd bit is not auto-Thumb'},
        {'label': 'arm64-misaligned-entry', 'fixture': 'arm64.bin', 'architecture': 'arm64', 'load_address': '0x180000000', 'entry_point': '0x180000012', 'reason': 'AArch64 entry must be four-byte aligned'},
        {'label': 'm68k-misaligned-entry', 'fixture': 'm68k.bin', 'architecture': 'm68k', 'load_address': '0x200000', 'entry_point': '0x200011', 'reason': 'm68k entry must be even'},
        {'label': 'entry-before-map', 'fixture': 'x86.bin', 'architecture': 'x86', 'load_address': '0x10000000', 'entry_point': '0xfffffff', 'reason': 'entry precedes mapped file'},
        {'label': 'entry-at-exclusive-end', 'fixture': 'x86.bin', 'architecture': 'x86', 'load_address': '0x10000000', 'entry_point': '0x1000001a', 'reason': 'entry at mapped exclusive end is outside'},
        {'label': 'empty-file', 'fixture': 'empty.bin', 'architecture': 'x86', 'load_address': '0x1000', 'entry_point': '0x1000', 'reason': 'raw image has no byte'},
        {'label': 'missing-load', 'fixture': 'x86.bin', 'architecture': 'x86', 'entry_point': '0x10000010', 'reason': 'load address is caller-required'},
        {'label': 'missing-entry', 'fixture': 'x86.bin', 'architecture': 'x86', 'load_address': '0x10000000', 'reason': 'entry address is caller-required'},
        {'label': 'unsupported-raw-riscv', 'fixture': 'x86.bin', 'architecture': 'riscv', 'load_address': '0x10000000', 'entry_point': '0x10000010', 'reason': 'raw RISC-V is outside the initial fixed profiles'},
    ])
    result = {'schema_version': 1, 'builder': str(Path(__file__).relative_to(OUT.parent.parent)),
              'scratch_root': str(scratch), 'target_executed': False, 'production_modules_imported': False,
              'installed_or_upgraded': False, 'tools': tools, 'producers': producers,
              'installed_language_metadata': languages, 'files': files, 'negative_selections': negatives,
              'hex_alias_selection': {'fixture': 'arm.bin', 'architecture': 'arm', 'load_address': '0x0000000008000000',
                                      'entry_point': '0x0000000008000010', 'canonical_load_address': '0x8000000', 'canonical_entry_point': '0x8000010'},
              'coverage_limits': ['No fixture is executed or emulated; instruction/register consequences are conditional ISA interpretations.',
                                  'No external assembler/disassembler validates the 6502 or m68k manual recipe on this host.',
                                  'Ghidra language definitions declare available metadata, not successful import or complete ISA/board support.',
                                  'm68k default language uses 68040.sla; fixtures do not establish an MC68000-only decoder or physical bus width.',
                                  'No Thumb, Cortex-M, big-endian ARM, interrupt vectors, loader relocation, firmware board map or runtime ABI is inferred.']}
    with args.receipt.open('x') as file:
        json.dump(result, file, indent=2)
        file.write('\n')
    print(json.dumps({'fixtures': len(files), 'producer_assembled_profiles': 4, 'manual_profiles': 2,
                      'negative_selections': len(negatives), 'scratch_root': str(scratch),
                      'binary_fixture_bytes': sum(row['bytes'] for row in files)}))


if __name__ == '__main__':
    main()
