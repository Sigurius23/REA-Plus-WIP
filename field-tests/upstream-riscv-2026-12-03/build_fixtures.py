"""Independent, inert LLVM RISC-V producer and ELF metadata oracles.

No REA+ import, target execution, linker, acquisition or provider invocation.
Only UTF-8 source, exact hex/hash receipts and producer stdout are retained.
Every binary is created in one new owned temporary directory. ET_EXEC images
are explicitly NOT source-linked: they wrap relocation-free assembler objects.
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
LANGUAGES = GHIDRA / 'Ghidra/Processors/RISCV/data/languages'
BASE = 0x10000
TEXT_OFFSET = 0x1000
FUNCTIONS = {
    'return42': 'Writes integer42 to a0 and returns through ra.',
    'add_double': 'Adds fa1 to fa0 as double precision and returns through ra.',
    'memory_add7': 'Loads signed32 from [a0], adds7 at XLEN, stores low32 to [a0], copies sum to a0 and returns.',
    'abs_value': 'Branches over XLEN negation when a0 is nonnegative, then returns. XLEN minimum wraps.',
    'call_add3': 'Saves ra on a16-byte stack frame, calls add3, restores ra and returns.',
    'add3': 'Adds3 to a0 at XLEN and returns through ra.',
    'store_double': 'Loads double from [a0] into fa0, adds fa1, stores fa0 to [a0], returns fa0.',
}
NEGATIVES = [
    ('big-endian', {'byte_order': 'big'}, 'ELF big-endian metadata; installed language pin is little-endian only.'),
    ('soft-float', {'flags': 0}, 'No independently validated soft-float calling convention in this block.'),
    ('single-float', {'flags': 2}, 'Floating ABI width differs from installed double-float compiler spec.'),
    ('quad-float', {'flags': 6}, 'Floating ABI width differs from installed double-float compiler spec.'),
    ('rve', {'flags': 12}, 'Reduced integer register ABI is outside baseline.'),
    ('tso', {'flags': 20}, 'TSO-marked input is outside the baseline declared flag set.'),
    ('reserved-flag', {'flags': 0x80000004}, 'Undeclared e_flags bit cannot be silently ignored.'),
    ('shared', {'elf_type': 3}, 'ET_DYN is outside the ET_EXEC baseline.'),
]


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def run(argv: list[str], timeout: int = 30) -> dict:
    result = subprocess.run(argv, capture_output=True, text=True, timeout=timeout)
    record = {'argv': argv, 'exit_code': result.returncode,
              'stdout': result.stdout, 'stderr': result.stderr}
    if result.returncode != 0:
        raise RuntimeError(json.dumps(record, indent=2))
    return record


def cstring(data: bytes, offset: int) -> str:
    return data[offset:data.index(0, offset)].decode('utf-8')


def parse_object(data: bytes) -> dict:
    """Independent ELF reader for the small source-owned LLVM objects."""
    assert data[:4] == b'\x7fELF' and data[4] in (1, 2) and data[5] == 1
    bits = 64 if data[4] == 2 else 32
    fmt = '<HHIQQQIHHHHHH' if bits == 64 else '<HHIIIIIHHHHHH'
    header = struct.unpack_from(fmt, data, 16)
    etype, machine, version, entry, phoff, shoff, flags, ehsize, phsize, phnum, shsize, shnum, shstrndx = header
    assert (etype, machine, version, entry, phoff, phnum) == (1, 243, 1, 0, 0, 0)
    sfmt = '<IIQQQQIIQQ' if bits == 64 else '<IIIIIIIIII'
    assert shsize == struct.calcsize(sfmt) and ehsize == (64 if bits == 64 else 52)
    sections = []
    for index in range(shnum):
        name, stype, sflags, address, offset, size, link, info, alignment, entsize = struct.unpack_from(sfmt, data, shoff + index * shsize)
        assert offset + size <= len(data)
        sections.append(dict(index=index, name_offset=name, type=stype, flags=sflags,
                             address=address, offset=offset, size=size, link=link,
                             info=info, alignment=alignment, entsize=entsize,
                             data=data[offset:offset + size]))
    names = sections[shstrndx]['data']
    for section in sections:
        section['name'] = cstring(names, section['name_offset'])
        # A wrapper must never act as an unacknowledged relocator/linker.
        assert not (section['type'] in (4, 9) and section['size']), section['name']
    by_name = {s['name']: s for s in sections}
    text = by_name['.text']
    attr = by_name['.riscv.attributes']
    assert text['type'] == 1 and text['flags'] == 6 and attr['type'] == 0x70000003
    symbols = []
    symtab = by_name['.symtab']
    strings = sections[symtab['link']]['data']
    for pos in range(symtab['offset'], symtab['offset'] + symtab['size'], symtab['entsize']):
        if bits == 64:
            name, info, other, section_index, value, size = struct.unpack_from('<IBBHQQ', data, pos)
        else:
            name, value, size, info, other, section_index = struct.unpack_from('<IIIBBH', data, pos)
        assert section_index in (0, text['index'], attr['index'], 0xfff1), (name, section_index)
        symbols.append(dict(name=cstring(strings, name), name_offset=name, info=info,
                            other=other, section_index=section_index, value=value,
                            size=size, object_file_offset=pos))
    return dict(bits=bits, flags=flags, sections=sections, text=text,
                attributes=attr, symbols=symbols, strings=strings,
                local_symbol_count=symtab['info'])


def align(number: int, alignment: int) -> int:
    return (number + alignment - 1) // alignment * alignment


def wrap_object(obj: dict, *, flags: int | None = None,
                byte_order: str = 'little', elf_type: int = 2) -> bytes:
    """Serialize an ELF carrier; do not resolve relocations or change text.

    The non-loadable attributes are copied exactly for little-endian inputs.
    Big-endian negatives deliberately omit attributes: no native big-endian
    assembler or instruction-conformance claim is made for those carriers.
    """
    bits = obj['bits']
    endian = '<' if byte_order == 'little' else '>'
    flags = obj['flags'] if flags is None else flags
    text = obj['text']['data']
    sections = [dict(name='', type=0, flags=0, address=0, data=b'', alignment=0)]
    sections.append(dict(name='.text', type=1, flags=6, address=BASE + TEXT_OFFSET,
                         data=text, alignment=obj['text']['alignment']))
    if byte_order == 'little':
        sections.append(dict(name='.riscv.attributes', type=0x70000003, flags=0,
                             address=0, data=obj['attributes']['data'], alignment=1))
    sym_index = len(sections)
    sections.append(dict(name='.symtab', type=2, flags=0, address=0, data=b'',
                         alignment=bits // 8, info=obj['local_symbol_count'],
                         entsize=24 if bits == 64 else 16))
    string_index = len(sections)
    sections.append(dict(name='.strtab', type=3, flags=0, address=0, data=obj['strings'], alignment=1))
    names_index = len(sections)
    sections.append(dict(name='.shstrtab', type=3, flags=0, address=0, data=b'', alignment=1))
    symbols = bytearray()
    local_count = 0
    for sym in obj['symbols']:
        value = sym['value']
        section_index = sym['section_index']
        if section_index == obj['text']['index']:
            section_index = 1
            value += BASE + TEXT_OFFSET
        elif section_index == obj['attributes']['index']:
            if byte_order != 'little':
                continue  # BE policy carrier omits attributes and their mapping symbol.
            section_index = 2
        if sym['info'] >> 4 == 0:
            local_count += 1
        if bits == 64:
            symbols.extend(struct.pack(endian + 'IBBHQQ', sym['name_offset'], sym['info'], sym['other'], section_index, value, sym['size']))
        else:
            symbols.extend(struct.pack(endian + 'IIIBBH', sym['name_offset'], value, sym['size'], sym['info'], sym['other'], section_index))
    sections[sym_index]['data'] = bytes(symbols)
    sections[sym_index]['info'] = local_count
    sections[sym_index]['link'] = string_index
    names = bytearray()
    for section in sections:
        section['name_offset'] = len(names)
        names.extend(section['name'].encode('utf-8') + b'\0')
    sections[names_index]['data'] = bytes(names)
    data = bytearray(TEXT_OFFSET)
    for index, section in enumerate(sections):
        if index == 0:
            section['offset'] = 0
            continue
        offset = align(len(data), section['alignment'])
        data.extend(bytes(offset - len(data)))
        section['offset'] = offset
        data.extend(section['data'])
    shoff = align(len(data), bits // 8)
    data.extend(bytes(shoff - len(data)))
    sfmt = endian + ('IIQQQQIIQQ' if bits == 64 else 'IIIIIIIIII')
    for section in sections:
        data.extend(struct.pack(sfmt, section['name_offset'], section['type'], section['flags'],
                                section['address'], section['offset'], len(section['data']),
                                section.get('link', 0), section.get('info', 0),
                                section['alignment'], section.get('entsize', 0)))
    ident = b'\x7fELF' + bytes([2 if bits == 64 else 1, 1 if byte_order == 'little' else 2, 1]) + bytes(9)
    ehsize, phsize, shsize = (64, 56, 64) if bits == 64 else (52, 32, 40)
    entry = BASE + TEXT_OFFSET + next(s['value'] for s in obj['symbols'] if s['name'] == 'return42')
    hfmt = endian + ('HHIQQQIHHHHHH' if bits == 64 else 'HHIIIIIHHHHHH')
    data[:ehsize] = ident + struct.pack(hfmt, elf_type, 243, 1, entry, ehsize, shoff,
                                      flags, ehsize, phsize, 1, shsize, len(sections), names_index)
    loaded_size = TEXT_OFFSET + len(text)
    if bits == 64:
        phdr = struct.pack(endian + 'IIQQQQQQ', 1, 5, 0, BASE, BASE, loaded_size, loaded_size, TEXT_OFFSET)
    else:
        phdr = struct.pack(endian + 'IIIIIIII', 1, 0, BASE, BASE, loaded_size, loaded_size, 5, TEXT_OFFSET)
    data[ehsize:ehsize + phsize] = phdr
    return bytes(data)


def signed(value: int, width: int) -> int:
    return value - (1 << width) if value & (1 << (width - 1)) else value


def direct_call_target(text: bytes, offset: int, bits: int) -> tuple[int, int]:
    """Independent immediate decode, not a production decoder or disassembler."""
    half = int.from_bytes(text[offset:offset + 2], 'little')
    if half & 3 != 3:
        assert bits == 32 and half & 0xe003 == 0x2001  # C.JAL only exists in RV32C.
        imm = ((half >> 12 & 1) << 11 | (half >> 11 & 1) << 4 |
               (half >> 9 & 3) << 8 | (half >> 8 & 1) << 10 |
               (half >> 7 & 1) << 6 | (half >> 6 & 1) << 7 |
               (half >> 3 & 7) << 1 | (half >> 2 & 1) << 5)
        return offset + signed(imm, 12), 2
    word = int.from_bytes(text[offset:offset + 4], 'little')
    assert word & 0xfff == 0x0ef  # JAL ra,offset.
    imm = ((word >> 31 & 1) << 20 | (word >> 12 & 255) << 12 |
           (word >> 20 & 1) << 11 | (word >> 21 & 1023) << 1)
    return offset + signed(imm, 21), 4


def function_facts(obj: dict, compressed: bool) -> dict:
    by_name = {s['name']: s for s in obj['symbols']}
    text = obj['text']['data']
    records = []
    source = (OUT / 'controls.S').read_text(encoding='utf-8').splitlines()
    for name, semantics in FUNCTIONS.items():
        sym = by_name[name]
        assert sym['info'] == 0x12 and sym['section_index'] == obj['text']['index']
        offset, size = sym['value'], sym['size']
        assert size > 0 and offset + size <= len(text)
        start = source.index(name + ':') + 1
        end = next(i + 1 for i, line in enumerate(source) if line.startswith('.size ' + name + ','))
        records.append(dict(name=name, text_offset=offset, address=BASE + TEXT_OFFSET + offset,
                            file_offset=TEXT_OFFSET + offset, size=size, hex=text[offset:offset + size].hex(),
                            source_lines=[start, end], semantics=semantics))
    facts = {r['name']: r for r in records}
    # These bytes are independently fixed from ISA instruction recipes, rather
    # than derived from this run's llvm-objdump or any REA+ decoder.
    ret = '8280' if compressed else '67800000'
    assert facts['return42']['hex'] == '1305a002' + ret
    assert facts['add_double']['hex'] == '5375b502' + ret
    call = by_name['call_site']['value']
    target, call_size = direct_call_target(text, call, obj['bits'])
    assert target == by_name['add3']['value']
    assert call + call_size == by_name['call_return']['value']
    branch = by_name['abs_value']['value']
    word = int.from_bytes(text[branch:branch + 4], 'little')
    assert word & 0x01fff07f == 0x00055063  # BGE a0,zero,immediate.
    imm = ((word >> 31 & 1) << 12 | (word >> 7 & 1) << 11 |
           (word >> 25 & 63) << 5 | (word >> 8 & 15) << 1)
    branch_target = branch + signed(imm, 13)
    assert branch_target == by_name['abs_nonnegative']['value']
    return dict(functions=records,
                direct_call=dict(source_address=BASE + TEXT_OFFSET + call,
                                 return_address=BASE + TEXT_OFFSET + call + call_size,
                                 target_address=BASE + TEXT_OFFSET + target,
                                 instruction_bytes=call_size, caller='call_add3', callee='add3'),
                conditional_branch=dict(source_address=BASE + TEXT_OFFSET + branch,
                                        target_address=BASE + TEXT_OFFSET + branch_target,
                                        fallthrough_address=BASE + TEXT_OFFSET + branch + 4,
                                        condition='signed a0 >= zero', function='abs_value'),
                memory_operations=[dict(function='memory_add7', base='a0', displacement=0, width_bytes=4,
                                        operations=['signed integer load', 'integer store']),
                                   dict(function='store_double', base='a0', displacement=0, width_bytes=8,
                                        operations=['double load into fa0', 'double store from fa0'])])


def ghidra_primary_facts() -> dict:
    language_file = LANGUAGES / 'riscv.ldefs'
    root = ET.parse(language_file).getroot()
    files = [language_file]
    facts = []
    for bits, slafile in [(32, 'riscv.ilp32d.sla'), (64, 'riscv.lp64d.sla')]:
        language_id = f'RISCV:LE:{bits}:default'
        language = next(e for e in root.findall('language') if e.attrib['id'] == language_id)
        assert language.attrib['slafile'] == slafile and language.attrib['endian'] == 'little'
        compiler = next(e for e in language.findall('compiler') if e.attrib['id'] == 'gcc')
        spec_path = LANGUAGES / compiler.attrib['spec']
        spec = ET.parse(spec_path).getroot()
        proto = spec.find('default_proto/prototype')
        assert proto is not None
        inputs = [dict(entry.attrib, register=entry.find('register').attrib['name'])
                  for entry in proto.findall('input/pentry') if entry.find('register') is not None]
        outputs = [dict(entry.attrib, register=entry.find('register').attrib['name'])
                   for entry in proto.findall('output/pentry') if entry.find('register') is not None]
        floating_in = [e for e in inputs if e.get('storage') == 'float']
        floating_out = [e for e in outputs if e.get('storage') == 'float']
        assert [e['register'] for e in floating_in] == [f'fa{i}' for i in range(8)]
        assert [e['register'] for e in floating_out] == ['fa0', 'fa1']
        assert all((e['minsize'], e['maxsize']) == ('4', '8') for e in floating_in + floating_out)
        slaspec = LANGUAGES / (Path(slafile).stem + '.slaspec')
        sla_source = slaspec.read_text(encoding='utf-8')
        assert 'define endian=little;' in sla_source and '@define FLEN 8' in sla_source
        assert f'@define XLEN {bits // 8}\n' in sla_source
        files.extend([spec_path, slaspec])
        facts.append(dict(elf_class=bits, language_id=language_id, compiler_spec_id='gcc',
                          compiler_spec=compiler.attrib['spec'], slafile=slafile,
                          default_prototype=proto.attrib, floating_inputs=floating_in,
                          floating_outputs=floating_out, integer_inputs=[e for e in inputs if e.get('storage') != 'float'],
                          scope='Installed definitions support double-float lane pinning; this read is not a provider/decompiler behavior test.'))
    return dict(ghidra_root=str(GHIDRA), records=facts,
                file_identities=[dict(path=str(p), bytes=p.stat().st_size, sha256=sha(p.read_bytes())) for p in files])


def produce(temporary: Path) -> dict:
    source = OUT / 'controls.S'
    tools = {}
    for name in ['clang', 'llvm-mc', 'llvm-readelf', 'llvm-objdump', 'llvm-objcopy']:
        executable = LLVM / name
        tools[name] = dict(path=str(executable), resolved_path=str(executable.resolve()),
                           sha256=sha(executable.read_bytes()), version=run([str(executable), '--version']))
    records = []
    compiler_records = []
    for bits in (32, 64):
        for compressed in (False, True):
            name = f'rv{bits}-double' + ('-rvc' if compressed else '')
            objpath = temporary / (name + '.o')
            command = [str(LLVM / 'clang'), f'--target=riscv{bits}-unknown-elf',
                       f'-march=rv{bits}imafd' + ('c' if compressed else ''),
                       '-mabi=' + ('ilp32d' if bits == 32 else 'lp64d'), '-mno-relax']
            if compressed:
                command.append('-DREA_RVC_CONTROL=1')
            command.extend(['-c', str(source), '-o', str(objpath)])
            compilation = run(command)
            object_data = objpath.read_bytes()
            obj = parse_object(object_data)
            assert obj['bits'] == bits and obj['flags'] == 4 + int(compressed)
            object_readelf = run([str(LLVM / 'llvm-readelf'), '-h', '-S', '-s', '-r', '-A', str(objpath)])
            assert 'There are no relocations in this file.' in object_readelf['stdout']
            extracted_path = temporary / (name + '.text')
            extraction = run([str(LLVM / 'llvm-objcopy'), '--dump-section', '.text=' + str(extracted_path), str(objpath)])
            assert extracted_path.read_bytes() == obj['text']['data']
            compiler_records.append(dict(id=name, compile=compilation, readelf=object_readelf,
                                         text_extraction=extraction, object_bytes=len(object_data),
                                         object_sha256=sha(object_data), object_hex=object_data.hex(),
                                         attributes_hex=obj['attributes']['data'].hex(),
                                         attributes_sha256=sha(obj['attributes']['data'])))
            data = wrap_object(obj)
            path = temporary / (name + '.elf')
            path.write_bytes(data)
            readelf = run([str(LLVM / 'llvm-readelf'), '-h', '-l', '-S', '-s', '-r', '-A', str(path)])
            disassembly = run([str(LLVM / 'llvm-objdump'), '-d', '-M', 'no-aliases', str(path)])
            assert not readelf['stderr'] and not disassembly['stderr']
            assert 'Type:                              EXEC (Executable file)' in readelf['stdout']
            facts = function_facts(obj, compressed)
            records.append(dict(id=name, filename=path.name, bytes=len(data), sha256=sha(data), hex=data.hex(),
                                expected_baseline_admission=True, elf_class=bits, byte_order='little',
                                elf_type=2, e_flags=obj['flags'], language_id=f'RISCV:LE:{bits}:default', compiler_spec_id='gcc',
                                producer='LLVM relocation-free object plus independent ET_EXEC wrapper; NOT source-linked',
                                text_file_offset=TEXT_OFFSET, text_address=BASE + TEXT_OFFSET,
                                text_bytes=len(obj['text']['data']), text_hex=obj['text']['data'].hex(),
                                attributes_preserved_exactly=True, readelf=readelf, disassembly=disassembly, **facts))
            if compressed:
                continue
            # Genuine ET_REL objects, unlike the following synthetic header-policy controls.
            records.append(dict(id=f'rv{bits}-relocatable', filename=objpath.name, bytes=len(object_data), sha256=sha(object_data),
                                hex=object_data.hex(), expected_baseline_admission=False, elf_class=bits, byte_order='little',
                                elf_type=1, e_flags=obj['flags'], parent_id=name,
                                producer='Actual LLVM source-owned ET_REL object',
                                rejection_basis='ET_REL is outside the ET_EXEC baseline.', readelf=object_readelf))
            for suffix, parameters, basis in NEGATIVES:
                variant = wrap_object(obj, **parameters)
                variant_path = temporary / f'rv{bits}-{suffix}.elf'
                variant_path.write_bytes(variant)
                validation = run([str(LLVM / 'llvm-readelf'), '-h', '-l', '-S', '-s', str(variant_path)])
                assert not validation['stderr']
                records.append(dict(id=f'rv{bits}-{suffix}', filename=variant_path.name, bytes=len(variant),
                                    sha256=sha(variant), hex=variant.hex(), expected_baseline_admission=False,
                                    elf_class=bits, byte_order=parameters.get('byte_order', 'little'),
                                    elf_type=parameters.get('elf_type', 2), e_flags=parameters.get('flags', obj['flags']),
                                    parent_id=name, producer='Independent ELF metadata-policy negative, not compiler/linker ABI conformance',
                                    attributes_preserved_exactly=suffix != 'big-endian',
                                    code_conformance='Text is unchanged LLVM little-endian double-float control; no different-ABI or BE execution claim.',
                                    rejection_basis=basis, readelf=validation))
    return dict(schema='rea-independent-riscv-fixtures-v1', toolchains=tools,
                source=dict(path='controls.S', bytes=source.stat().st_size, sha256=sha(source.read_bytes())),
                builder=dict(path='build_fixtures.py', sha256=sha(Path(__file__).read_bytes())),
                producer_scope='No linker installed. Object-to-ET_EXEC wrapping preserves code/attributes, rebases text symbols and supplies one RX PT_LOAD; this does not establish source-linked executable conformance.',
                binary_directory=str(temporary), target_execution=False, software_acquisition=False,
                ghidra_primary_facts=ghidra_primary_facts(), compiler_objects=compiler_records, fixtures=records)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--keep-binaries', action='store_true', help='Keep this run\'s new owned temporary directory for independent read-only checks.')
    args = parser.parse_args()
    temporary = Path(tempfile.mkdtemp(prefix='rea-riscv-oracles-'))
    try:
        receipt = produce(temporary)
        receipt['binary_directory_retained'] = args.keep_binaries
        receipt_path = OUT / 'fixture-oracles.json'
        receipt_path.write_text(json.dumps(receipt, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
        print(json.dumps(dict(receipt=str(receipt_path), fixtures=len(receipt['fixtures']),
                              positives=sum(f['expected_baseline_admission'] for f in receipt['fixtures']),
                              binary_directory=str(temporary), retained=args.keep_binaries)))
    finally:
        if not args.keep_binaries:
            shutil.rmtree(temporary)


if __name__ == '__main__':
    main()
