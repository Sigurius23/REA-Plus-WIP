"""Independent inert LLVM PowerPC32 controls and exact ELF metadata oracles.

No production imports, target execution, linker, acquisition or provider run.
Executables are independently wrapped relocation-free objects, NOT source-linked.
Only source, full hex/hash receipts and producer output are retained in Git.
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
LANGUAGES = GHIDRA / 'Ghidra/Processors/PowerPC/data/languages'
TEXT_OFFSET = 0x1000
FUNCTIONS = {
    'return42': 'Writes integer42 to r3 and returns through LR.',
    'add_double': 'Adds f2 to f1 as double precision and returns through LR.',
    'memory_add7': 'Loads32 from [r3], adds7 modulo32, stores low32 to [r3], copies the sum to r3 and returns.',
    'abs_value': 'Compares signed r3 to zero, branches over32-bit negation when nonnegative, then returns. INT32_MIN wraps.',
    'call_add3': 'Saves LR in a16-byte stack frame, calls the known leaf add3, restores stack/LR and returns.',
    'add3': 'Adds3 to r3 modulo32 and returns through LR.',
    'store_double': 'Loads double from [r3] into f2, adds input f1 into f1, stores f1 to [r3] and returns f1.',
}


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def run(argv: list[str]) -> dict:
    result = subprocess.run(argv, capture_output=True, text=True, timeout=30)
    record = dict(argv=argv, exit_code=result.returncode, stdout=result.stdout, stderr=result.stderr)
    if result.returncode:
        raise RuntimeError(json.dumps(record, indent=2))
    return record


def cstring(data: bytes, offset: int) -> str:
    return data[offset:data.index(0, offset)].decode('utf-8')


def parse_object(data: bytes) -> dict:
    """Independent small ELF32 reader, checked separately with LLVM tools."""
    assert data[:5] == b'\x7fELF\x01' and data[5] in (1, 2)
    endian = '<' if data[5] == 1 else '>'
    fields = struct.unpack_from(endian + 'HHIIIIIHHHHHH', data, 16)
    etype, machine, version, entry, phoff, shoff, flags, ehsize, phsize, phnum, shsize, shnum, names_index = fields
    assert (etype, machine, version, entry, phoff, flags, phnum, ehsize, shsize) == (1, 20, 1, 0, 0, 0, 0, 52, 40)
    sections = []
    for index in range(shnum):
        name, stype, sflags, address, offset, size, link, info, alignment, entsize = struct.unpack_from(endian + 'IIIIIIIIII', data, shoff + index * shsize)
        assert offset + size <= len(data)
        sections.append(dict(index=index, name_offset=name, type=stype, flags=sflags,
                             address=address, offset=offset, size=size, link=link, info=info,
                             alignment=alignment, entsize=entsize, data=data[offset:offset+size]))
    names = sections[names_index]['data']
    for section in sections:
        section['name'] = cstring(names, section['name_offset'])
        assert not (section['type'] in (4, 9) and section['size']), section['name']
    by_name = {s['name']: s for s in sections}
    text = by_name['.text']
    assert text['type'] == 1 and text['flags'] == 6 and text['alignment'] == 4
    symtab = by_name['.symtab']
    strings = sections[symtab['link']]['data']
    assert symtab['entsize'] == 16
    symbols = []
    for pos in range(symtab['offset'], symtab['offset'] + symtab['size'], 16):
        name, value, size, info, other, section_index = struct.unpack_from(endian + 'IIIBBH', data, pos)
        assert section_index in (0, text['index'], 0xfff1)
        symbols.append(dict(name=cstring(strings, name), name_offset=name, value=value,
                            size=size, info=info, other=other, section_index=section_index))
    return dict(endian=endian, byte_order='little' if endian == '<' else 'big',
                flags=flags, text=text, symbols=symbols, strings=strings)


def align(number: int, alignment: int) -> int:
    return (number + alignment - 1) // alignment * alignment


def wrap_object(obj: dict, *, base: int = 0x10000, bits: int = 32,
                machine: int = 20, elf_type: int = 2, flags: int = 0) -> bytes:
    """Serialize headers/symbols independently; never resolve relocations."""
    endian = obj['endian']
    text = obj['text']['data']
    sections = [dict(name='', type=0, flags=0, address=0, data=b'', alignment=0),
                dict(name='.text', type=1, flags=6, address=base + TEXT_OFFSET, data=text, alignment=4),
                dict(name='.symtab', type=2, flags=0, address=0, data=b'', alignment=bits//8,
                     entsize=24 if bits == 64 else 16, link=3),
                dict(name='.strtab', type=3, flags=0, address=0, data=obj['strings'], alignment=1),
                dict(name='.shstrtab', type=3, flags=0, address=0, data=b'', alignment=1)]
    symbols = bytearray()
    locals_count = 0
    for symbol in obj['symbols']:
        value, index = symbol['value'], symbol['section_index']
        if index == obj['text']['index']:
            value += base + TEXT_OFFSET
            index = 1
        locals_count += int(symbol['info'] >> 4 == 0)
        if bits == 32:
            symbols.extend(struct.pack(endian+'IIIBBH', symbol['name_offset'], value, symbol['size'], symbol['info'], symbol['other'], index))
        else:
            symbols.extend(struct.pack(endian+'IBBHQQ', symbol['name_offset'], symbol['info'], symbol['other'], index, value, symbol['size']))
    sections[2]['data'], sections[2]['info'] = bytes(symbols), locals_count
    names = bytearray()
    for section in sections:
        section['name_offset'] = len(names)
        names.extend(section['name'].encode() + b'\0')
    sections[4]['data'] = bytes(names)
    data = bytearray(TEXT_OFFSET)
    for index, section in enumerate(sections):
        if index == 0:
            section['offset'] = 0
            continue
        offset = align(len(data), section['alignment'])
        data.extend(bytes(offset-len(data)))
        section['offset'] = offset
        data.extend(section['data'])
    shoff = align(len(data), bits//8)
    data.extend(bytes(shoff-len(data)))
    section_format = endian + ('IIIIIIIIII' if bits == 32 else 'IIQQQQIIQQ')
    for section in sections:
        data.extend(struct.pack(section_format, section['name_offset'], section['type'], section['flags'],
                                section['address'], section['offset'], len(section['data']),
                                section.get('link', 0), section.get('info', 0), section['alignment'], section.get('entsize', 0)))
    ehsize, phsize, shsize = (52, 32, 40) if bits == 32 else (64, 56, 64)
    ident = b'\x7fELF' + bytes([1 if bits == 32 else 2, 1 if endian == '<' else 2, 1]) + bytes(9)
    entry = base + TEXT_OFFSET + next(s['value'] for s in obj['symbols'] if s['name'] == 'return42')
    header_format = endian + ('HHIIIIIHHHHHH' if bits == 32 else 'HHIQQQIHHHHHH')
    data[:ehsize] = ident + struct.pack(header_format, elf_type, machine, 1, entry, ehsize, shoff, flags,
                                      ehsize, phsize, 1, shsize, len(sections), 4)
    loaded_size = TEXT_OFFSET + len(text)
    program = struct.pack(endian + ('IIIIIIII' if bits == 32 else 'IIQQQQQQ'),
                          *([1, 0, base, base, loaded_size, loaded_size, 5, TEXT_OFFSET]
                            if bits == 32 else [1, 5, 0, base, base, loaded_size, loaded_size, TEXT_OFFSET]))
    data[ehsize:ehsize+phsize] = program
    return bytes(data)


def signed(value: int, width: int) -> int:
    return value - (1 << width) if value & (1 << (width-1)) else value


def function_facts(obj: dict, base: int) -> dict:
    by_name = {s['name']: s for s in obj['symbols']}
    text, endian = obj['text']['data'], obj['byte_order']
    records = []
    source = (OUT/'controls.S').read_text().splitlines()
    for name, semantics in FUNCTIONS.items():
        symbol = by_name[name]
        assert symbol['info'] == 0x12 and symbol['section_index'] == obj['text']['index']
        offset, size = symbol['value'], symbol['size']
        assert size > 0 and size % 4 == 0 and offset + size <= len(text)
        records.append(dict(name=name, text_offset=offset, address=base+TEXT_OFFSET+offset,
                            file_offset=TEXT_OFFSET+offset, size=size, hex=text[offset:offset+size].hex(),
                            source_lines=[source.index(name+':')+1,
                                          next(i+1 for i,line in enumerate(source) if line.startswith('.size '+name+','))],
                            semantics=semantics))
    facts = {r['name']: r for r in records}
    # ISA instruction recipes fixed independently from this run's disassembler.
    words = {'return42': [0x3860002a, 0x4e800020], 'add_double': [0xfc21102a, 0x4e800020]}
    for name, values in words.items():
        assert facts[name]['hex'] == b''.join(value.to_bytes(4,endian) for value in values).hex()
    call = by_name['call_site']['value']
    call_word = int.from_bytes(text[call:call+4], endian)
    assert call_word >> 26 == 18 and call_word & 3 == 1
    target = call + signed(call_word & 0x03fffffc, 26)
    assert target == by_name['add3']['value'] and call+4 == by_name['call_return']['value']
    branch = by_name['branch_site']['value']
    branch_word = int.from_bytes(text[branch:branch+4], endian)
    assert branch_word >> 26 == 16 and branch_word & 3 == 0
    branch_target = branch + signed(branch_word & 0xfffc, 16)
    assert branch_target == by_name['abs_nonnegative']['value']
    return dict(functions=records,
                direct_call=dict(source_address=base+TEXT_OFFSET+call, return_address=base+TEXT_OFFSET+call+4,
                                 target_address=base+TEXT_OFFSET+target, instruction_bytes=4,
                                 caller='call_add3', callee='add3'),
                conditional_branch=dict(source_address=base+TEXT_OFFSET+branch, target_address=base+TEXT_OFFSET+branch_target,
                                        fallthrough_address=base+TEXT_OFFSET+branch+4,
                                        condition='signed r3 >= zero via CR0', function='abs_value'),
                memory_operations=[dict(function='memory_add7', base='r3', displacement=0, width_bytes=4,
                                        operations=['unsigned integer load', 'integer store']),
                                   dict(function='store_double', base='r3', displacement=0, width_bytes=8,
                                        operations=['double load into f2', 'double store from f1'])])


def ghidra_primary_facts() -> dict:
    language_file, opinion_file = LANGUAGES/'ppc.ldefs', LANGUAGES/'PowerPC.opinion'
    language = next(e for e in ET.parse(language_file).getroot().findall('language')
                    if e.attrib['id'] == 'PowerPC:BE:32:default')
    assert (language.attrib['endian'],language.attrib['size'],language.attrib['slafile']) == ('big','32','ppc_32_be.sla')
    compiler = next(e for e in language.findall('compiler') if e.attrib['id'] == 'default')
    spec_path = LANGUAGES/compiler.attrib['spec']
    proto = ET.parse(spec_path).getroot().find('default_proto/prototype')
    assert proto is not None
    entries = lambda direction: [dict(e.attrib,register=e.find('register').attrib['name'])
                                 for e in proto.findall(direction+'/pentry') if e.find('register') is not None]
    inputs, outputs = entries('input'), entries('output')
    floating = [e for e in inputs if e.get('metatype') == 'float']
    assert [e['register'] for e in floating] == [f'f{i}' for i in range(1,9)]
    assert [e['register'] for e in inputs if e.get('metatype') != 'float'] == [f'r{i}' for i in range(3,11)]
    assert [e['register'] for e in outputs] == ['f1','r3','r4']
    elf = next(e for e in ET.parse(opinion_file).getroot().findall('constraint')
               if e.attrib.get('loader') == 'Executable and Linking Format (ELF)')
    constraint = next(e for e in elf.findall('constraint') if e.attrib.get('primary') == '20')
    assert constraint.attrib == {'primary':'20','processor':'PowerPC','size':'32'}
    paths = [language_file, opinion_file, spec_path, LANGUAGES/'ppc_32_be.slaspec']
    return dict(ghidra_root=str(GHIDRA), language_id=language.attrib['id'], description=language.findtext('description'),
                compiler_spec_id='default', compiler_spec=compiler.attrib['spec'], default_prototype=proto.attrib,
                floating_inputs=floating, integer_inputs=[e for e in inputs if e.get('metatype') != 'float'], outputs=outputs,
                elf_opinion=constraint.attrib,
                opinion_scope='EM_PPC32 opinion leaves processor variant unspecified; this alone does not establish actual unpinned e500 selection.',
                scope='Installed definitions and source fixture conventions; no original compiler/ABI or complete ISA claim.',
                file_identities=[dict(path=str(p), bytes=p.stat().st_size, sha256=sha(p.read_bytes())) for p in paths])


def produce(temporary: Path) -> dict:
    source = OUT/'controls.S'
    tools = {name:dict(path=str(LLVM/name),resolved_path=str((LLVM/name).resolve()),sha256=sha((LLVM/name).read_bytes()),
                     version=run([str(LLVM/name),'--version']))
             for name in ['clang','llvm-mc','llvm-readelf','llvm-objdump','llvm-objcopy']}
    objects, fixtures = [], []
    parsed = {}
    for byte_order, target in [('big','powerpc-unknown-linux-gnu'),('little','powerpcle-unknown-linux-gnu')]:
        name = 'ppc32-'+('be' if byte_order == 'big' else 'le')
        path = temporary/(name+'.o')
        compilation = run([str(LLVM/'clang'),'--target='+target,'-mcpu=603e','-c',str(source),'-o',str(path)])
        data = path.read_bytes(); obj = parse_object(data)
        assert obj['byte_order'] == byte_order
        parsed[byte_order] = obj
        readelf = run([str(LLVM/'llvm-readelf'),'-h','-S','-s','-r','-A',str(path)])
        assert 'There are no relocations in this file.' in readelf['stdout']
        extracted = temporary/(name+'.text')
        extraction = run([str(LLVM/'llvm-objcopy'),'--dump-section','.text='+str(extracted),str(path)])
        assert extracted.read_bytes() == obj['text']['data']
        objects.append(dict(id=name,compile=compilation,readelf=readelf,text_extraction=extraction,
                            object_bytes=len(data),object_sha256=sha(data),object_hex=data.hex()))
        if byte_order == 'big':
            fixtures.append(dict(id='ppc32-relocatable',filename=path.name,bytes=len(data),sha256=sha(data),hex=data.hex(),
                                 expected_baseline_admission=False,expected_family_recognition=True,
                                 elf_class=32,byte_order=byte_order,elf_type=1,e_flags=0,e_machine=20,
                                 producer='Actual LLVM source-owned ET_REL object',
                                 rejection_basis='ET_REL needs separate loading qualification.',readelf=readelf))
    recipes = [('ppc32-be',dict(base=0x10000),'big',True),
               ('ppc32-be-relocated',dict(base=0x200000),'big',True),
               ('ppc32-little-endian',{},'little',False),
               ('ppc64-em-ppc',dict(bits=64),'big',False),
               ('ppc64-em-ppc64',dict(bits=64,machine=21),'big',False),
               ('ppc32-shared',dict(elf_type=3),'big',False),
               ('ppc32-embedded',dict(flags=0x80000000),'big',False),
               ('ppc32-relocatable-flag',dict(flags=0x10000),'big',False),
               ('ppc32-relocatable-lib-flag',dict(flags=0x8000),'big',False),
               ('ppc32-reserved-low-flag',dict(flags=1),'big',False),
               ('ppc32-reserved-high-flag',dict(flags=0x40000000),'big',False)]
    for name, parameters, byte_order, admitted in recipes:
        obj = parsed[byte_order];data=wrap_object(obj,**parameters);path=temporary/(name+'.elf');path.write_bytes(data)
        readelf=run([str(LLVM/'llvm-readelf'),'-h','-l','-S','-s','-r','-A',str(path)])
        assert not readelf['stderr']
        row=dict(id=name,filename=path.name,bytes=len(data),sha256=sha(data),hex=data.hex(),
                 expected_baseline_admission=admitted,expected_family_recognition=parameters.get('machine',20)==20,
                 elf_class=parameters.get('bits',32),byte_order=byte_order,elf_type=parameters.get('elf_type',2),
                 e_flags=parameters.get('flags',0),e_machine=parameters.get('machine',20),readelf=readelf)
        if admitted:
            base=parameters['base']
            disassembly=run([str(LLVM/'llvm-objdump'),'-d',str(path)])
            assert not disassembly['stderr']
            row.update(language_id='PowerPC:BE:32:default',compiler_spec_id='default',
                       producer='LLVM relocation-free object plus independent ET_EXEC wrapper; NOT source-linked',
                       image_base=base,text_file_offset=TEXT_OFFSET,text_address=base+TEXT_OFFSET,
                       text_bytes=len(obj['text']['data']),text_hex=obj['text']['data'].hex(),
                       disassembly=disassembly,**function_facts(obj,base))
        else:
            row.update(producer='Independent ELF metadata-policy negative, not compiler/linker ABI conformance',
                       code_conformance='LE text is LLVM-assembled LE; other controls retain the BE32 fixture text, not PPC64/shared/embedded code conformance.',
                       rejection_basis='Outside the bounded ELF32 BE EM_PPC20 ET_EXEC flags0 profile.')
        fixtures.append(row)
    return dict(schema='rea-independent-powerpc-fixtures-v1',toolchains=tools,
                source=dict(path='controls.S',bytes=source.stat().st_size,sha256=sha(source.read_bytes())),
                builder=dict(path='build_fixtures.py',sha256=sha(Path(__file__).read_bytes())),
                producer_scope='No linker installed. Object-to-ET_EXEC wrapping preserves code and rebases text symbols with one RX PT_LOAD; this is NOT source-linked executable conformance.',
                binary_directory=str(temporary),target_execution=False,software_acquisition=False,
                ghidra_primary_facts=ghidra_primary_facts(),compiler_objects=objects,fixtures=fixtures)


def main() -> None:
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--keep-binaries',action='store_true')
    args=parser.parse_args();temporary=Path(tempfile.mkdtemp(prefix='rea-powerpc-oracles-'))
    try:
        receipt=produce(temporary);receipt['binary_directory_retained']=args.keep_binaries
        path=OUT/'fixture-oracles.json';path.write_text(json.dumps(receipt,indent=2)+'\n')
        print(json.dumps(dict(receipt=str(path),fixtures=len(receipt['fixtures']),positives=sum(r['expected_baseline_admission'] for r in receipt['fixtures']),binary_directory=str(temporary),retained=args.keep_binaries)))
    finally:
        if not args.keep_binaries:shutil.rmtree(temporary)


if __name__ == '__main__':main()
