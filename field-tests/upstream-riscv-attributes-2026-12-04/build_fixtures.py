"""Independent LLVM ABI controls and byte-owned RISC-V attribute carriers.

No production parser, target code, emulator or provider is invoked. ELF
executables are explicit wrappers around relocation-free objects, not linked.
Only UTF-8 source, exact hex/hash receipts and producer stdout are retained.
"""
from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tempfile

OUT = Path(__file__).resolve().parent
PRIOR = OUT.with_name('upstream-riscv-2026-12-03') / 'build_fixtures.py'
LLVM = Path('/opt/homebrew/opt/llvm/bin')
BASE = 0x10000
TEXT_OFFSET = 0x1000


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def run(argv: list[str], *, required: bool = True) -> dict:
    result = subprocess.run(argv, capture_output=True, timeout=45)
    record = dict(argv=argv, exit_code=result.returncode)
    for channel, raw in [('stdout', result.stdout), ('stderr', result.stderr)]:
        try:
            record[channel] = raw.decode('utf-8')
        except UnicodeDecodeError:
            # llvm-readelf prints unknown NTBS bytes verbatim. Keep exact
            # bytes alongside a readable escaped projection, never replacement.
            record[channel] = raw.decode('utf-8', errors='backslashreplace')
            record[channel + '_hex'] = raw.hex()
            record[channel + '_encoding'] = 'utf8-invalid; backslashreplace display'
    if required and result.returncode:
        raise RuntimeError(json.dumps(record, indent=2))
    return record


def prior_helpers():
    # This is the earlier independent producer, never REA+ production code.
    # Do not materialize bytecode beside its immutable source.
    sys.dont_write_bytecode = True
    spec = importlib.util.spec_from_file_location('riscv_independent_prior', PRIOR)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def uleb(value: int) -> bytes:
    assert value >= 0
    result = bytearray()
    while True:
        byte = value & 0x7f
        value >>= 7
        result.append(byte | (0x80 if value else 0))
        if not value:
            return bytes(result)


def attribute(tag: int, value: int | bytes | str) -> bytes:
    if tag % 2:
        payload = value.encode() if isinstance(value, str) else value
        assert isinstance(payload, bytes) and b'\0' not in payload
        return uleb(tag) + payload + b'\0'
    assert isinstance(value, int)
    return uleb(tag) + uleb(value)


def subsection(payload: bytes, tag: int = 1) -> bytes:
    encoded = uleb(tag)
    return encoded + struct.pack('<I', len(encoded) + 4 + len(payload)) + payload


def vendor(payload: bytes, name: bytes = b'riscv') -> bytes:
    assert b'\0' not in name
    return struct.pack('<I', 4 + len(name) + 1 + len(payload)) + name + b'\0' + payload


def section(payload: bytes, version: int = 0x41) -> bytes:
    return bytes([version]) + payload


def read_attributes(data: bytes) -> dict:
    """Independent readback with unbounded Python integers and raw offsets.

    This oracle decodes syntactically complete A/riscv/file values only. It
    records future vendors/scopes/version bytes opaquely; it does not invent
    a compatibility/admission decision for a provider.
    """
    result = dict(bytes=len(data), sha256=sha(data), hex=data.hex(),
                  format_version=data[0] if data else None, vendors=[])
    assert data, 'Missing attribute format-version byte'
    if data[0] != 0x41:
        result['interpretation'] = 'opaque-format-version'
        return result
    def integer(pos: int, end: int) -> tuple[int, int]:
        start = pos
        while pos < end and data[pos] & 0x80:
            pos += 1
        assert pos < end, ('unterminated ULEB128', start)
        pos += 1
        value = sum((data[i] & 0x7f) << (7 * (i - start)) for i in range(start, pos))
        return value, pos
    def string(pos: int, end: int) -> tuple[bytes, int]:
        stop = data.index(0, pos, end)
        return data[pos:stop], stop + 1
    position = 1
    while position < len(data):
        start = position
        assert position + 4 <= len(data)
        size = int.from_bytes(data[position:position + 4], 'little')
        end = start + size
        assert size >= 5 and end <= len(data)
        name, position = string(start + 4, end)
        row = dict(offset=start, size=size, name_hex=name.hex(),
                   name=name.decode('utf-8', errors='backslashreplace'),
                   hex=data[start:end].hex(), subsections=[])
        result['vendors'].append(row)
        if name != b'riscv':
            row['opaque_payload_hex'] = data[position:end].hex()
            position = end
            continue
        while position < end:
            sub_start = position
            tag, position = integer(position, end)
            assert position + 4 <= end
            sub_size = int.from_bytes(data[position:position + 4], 'little')
            sub_end = sub_start + sub_size
            assert sub_end >= position + 4 and sub_end <= end
            position += 4
            sub = dict(offset=sub_start, size=sub_size, tag=str(tag),
                       hex=data[sub_start:sub_end].hex(), attributes=[])
            row['subsections'].append(sub)
            if tag != 1:
                sub['opaque_payload_hex'] = data[position:sub_end].hex()
                position = sub_end
                continue
            while position < sub_end:
                attr_start = position
                tag, position = integer(position, sub_end)
                value_start = position
                if tag % 2:
                    value, position = string(position, sub_end)
                    entry = dict(tag=str(tag), kind='string', value_hex=value.hex(),
                                 value=value.decode('utf-8', errors='backslashreplace'))
                else:
                    value, position = integer(position, sub_end)
                    entry = dict(tag=str(tag), kind='integer', value=str(value))
                entry.update(offset=attr_start, value_offset=value_start,
                             end=position, hex=data[attr_start:position].hex())
                sub['attributes'].append(entry)
        assert position == end
    assert position == len(data)
    result['interpretation'] = 'complete-A-layout'
    return result


def executable_sections(data: bytes) -> list[dict]:
    """Read serialized section headers by independent fixed ELF layouts."""
    bits = 64 if data[4] == 2 else 32
    hdr = struct.unpack_from('<HHIQQQIHHHHHH' if bits == 64 else '<HHIIIIIHHHHHH', data, 16)
    shoff, shsize, shnum, names_index = hdr[5], hdr[10], hdr[11], hdr[12]
    fmt = '<IIQQQQIIQQ' if bits == 64 else '<IIIIIIIIII'
    assert shsize == struct.calcsize(fmt)
    rows = []
    for index in range(shnum):
        values = struct.unpack_from(fmt, data, shoff + index * shsize)
        name, kind, flags, address, offset, size, link, info, alignment, entsize = values
        rows.append(dict(index=index, name_offset=name, type=kind, flags=flags,
                         address=address, offset=offset, size=size, link=link,
                         info=info, alignment=alignment, entsize=entsize,
                         header_offset=shoff + index * shsize))
    names = rows[names_index]
    strings = data[names['offset']:names['offset'] + names['size']]
    for row in rows:
        start = row['name_offset']
        row['name'] = strings[start:strings.index(0, start)].decode()
        assert row['offset'] + row['size'] <= len(data)
    return rows


SEMANTICS = {
    'return42': 'Returns unsigned 32-bit integer 42.',
    'return_u64_constant': 'Returns unsigned 64-bit 0x1122334455667788.',
    'add_u64': 'Returns left + right modulo 2^64; RV32 uses a0/a1 and a2/a3.',
    'memory_add_u64': 'Adds unsigned 64-bit amount to *pointer, stores and returns modulo 2^64.',
    'stack_pair': 'Adds the ninth and tenth uint32 arguments modulo 2^32; RV32 reads 0(sp) and 4(sp).',
    'choose_double': 'Returns the first double if the integer selector is nonzero, otherwise the second, preserving their bit patterns.',
    'store_double': 'Stores the double argument to *pointer and returns the same double.',
    'add_double': 'Adds two double arguments; ISA F/D may be present even when ABI argument/return registers are integer pairs.',
    'call_add3': 'Authored assembly: saves ra in a 16-byte frame, locally calls add3, restores ra/sp and returns.',
    'add3': 'Authored assembly: adds 3 to a0 at XLEN and returns.',
}


def function_facts(obj: dict) -> list[dict]:
    text = obj['text']['data']
    rows = []
    for sym in obj['symbols']:
        name = sym['name']
        if name not in SEMANTICS:
            continue
        assert sym['info'] == 0x12 and sym['section_index'] == obj['text']['index']
        start, size = sym['value'], sym['size']
        assert size > 0 and start + size <= len(text)
        cursor = start
        widths = []
        while cursor < start + size:
            halfword = int.from_bytes(text[cursor:cursor + 2], 'little')
            width = 2 if halfword & 3 != 3 else 4
            assert width == 2 or (halfword >> 2) & 7 != 7
            assert cursor + width <= start + size
            widths.append(width)
            cursor += width
        rows.append(dict(name=name, text_offset=start, address=BASE + TEXT_OFFSET + start,
                         file_offset=TEXT_OFFSET + start, size=size,
                         hex=text[start:start + size].hex(), semantics=SEMANTICS[name],
                         instruction_sizes=widths, instruction_count=len(widths),
                         source='caller.S' if name in ['call_add3', 'add3'] else 'controls.c'))
    assert len(rows) in (9, 10)
    return rows


def attribute_carrier(original: bytes, payloads: list[bytes], *,
                      typed_section: bool = True,
                      program_payload: bytes | str | None = None,
                      table_mode: str | None = None,
                      source_extent: str | None = None) -> bytes:
    """Append byte-owned declarations and serialize their explicit table origins.

    Compiler text and all original bytes remain unchanged except for the ELF
    table-coordinate header fields. Old unclaimed bytes remain in whole-file
    identity. The new section table retains the original symbol index scheme.
    """
    bits = 64 if original[4] == 2 else 32
    rows = executable_sections(original)
    header = struct.unpack_from('<HHIQQQIHHHHHH' if bits == 64 else '<HHIIIIIHHHHHH', original, 16)
    ehsize, phsize, shsize = header[7], header[8], header[10]
    prototype = next(row for row in rows if row['type'] == 0x70000003)
    data = bytearray(original)
    locations = []
    for payload in payloads:
        location = (len(data), len(payload))
        data.extend(payload)
        locations.append(location)
    if payloads:
        prototype.update(offset=locations[0][0], size=locations[0][1])
    else:
        prototype.update(type=1)  # Name alone cannot identify an attribute source.
    if not typed_section:
        prototype.update(type=1)
    for index, (offset, size) in enumerate(locations[1:], start=1):
        rows.append(dict(prototype, index=len(rows), offset=offset, size=size))
    if source_extent == 'outside':
        prototype.update(offset=len(data) + 0x1000, size=7)
    elif source_extent == 'partial':
        prototype.update(offset=len(data) - 2, size=0x1000)
    if program_payload is not None:
        if program_payload == 'alias':
            assert locations
            offset, size = locations[0]
        else:
            assert isinstance(program_payload, bytes)
            offset, size = len(data), len(program_payload)
            data.extend(program_payload)
        if bits == 64:
            encoded = struct.pack('<IIQQQQQQ', 0x70000003, 0, offset, 0, 0, size, size, 1)
            struct.pack_into('<H', data, 56, 2)
        else:
            encoded = struct.pack('<IIIIIIII', 0x70000003, offset, 0, 0, size, size, 0, 1)
            struct.pack_into('<H', data, 44, 2)
        data[ehsize + phsize:ehsize + phsize * 2] = encoded
    shoff = (len(data) + bits // 8 - 1) // (bits // 8) * (bits // 8)
    data.extend(bytes(shoff - len(data)))
    fmt = '<IIQQQQIIQQ' if bits == 64 else '<IIIIIIIIII'
    for row in rows:
        data.extend(struct.pack(fmt, row['name_offset'], row['type'], row['flags'],
            row['address'], row['offset'], row['size'], row['link'], row['info'],
            row['alignment'], row['entsize']))
    struct.pack_into('<Q' if bits == 64 else '<I', data, 40 if bits == 64 else 32, shoff)
    struct.pack_into('<H', data, 60 if bits == 64 else 48, len(rows))
    if table_mode == 'absent':
        struct.pack_into('<Q' if bits == 64 else '<I', data, 40 if bits == 64 else 32, 0)
        for field in ([58, 60, 62] if bits == 64 else [46, 48, 50]):
            struct.pack_into('<H', data, field, 0)
    elif table_mode == 'partial':
        # Two complete headers plus half of the typed attribute header.
        del data[shoff + 2 * shsize + shsize // 2:]
    elif table_mode == 'partial-after-attributes':
        # Retains the discovered source but leaves later table rows unavailable.
        del data[shoff + 3 * shsize + shsize // 2:]
    return bytes(data)


def source_facts(data: bytes) -> dict:
    """Read all available typed source origins, including partial table coverage."""
    bits = 64 if data[4] == 2 else 32
    header = struct.unpack_from('<HHIQQQIHHHHHH' if bits == 64 else '<HHIIIIIHHHHHH', data, 16)
    phoff, shoff, phsize, phnum, shsize, shnum = header[4], header[5], header[8], header[9], header[10], header[11]
    tables, sources = [], []
    for kind, offset, stride, count, type_offset, data_offset, size_offset, wide in [
        ('program', phoff, phsize, phnum, 0, 8 if bits == 64 else 4, 32 if bits == 64 else 16, bits == 64),
        ('section', shoff, shsize, shnum, 4, 24 if bits == 64 else 16, 32 if bits == 64 else 20, bits == 64),
    ]:
        available = 0 if offset == 0 or stride == 0 else min(count, max(0, (len(data) - offset) // stride))
        tables.append(dict(kind=kind, offset=offset, entry_bytes=stride, declared_entries=count,
                           available_complete_entries=available,
                           coverage='complete' if available == count else 'partial'))
        for index in range(available):
            row = offset + index * stride
            if struct.unpack_from('<I', data, row + type_offset)[0] != 0x70000003:
                continue
            start = struct.unpack_from('<Q' if wide else '<I', data, row + data_offset)[0]
            size = struct.unpack_from('<Q' if wide else '<I', data, row + size_offset)[0]
            raw = data[start:min(len(data), start + size)]
            source = dict(origin=dict(kind=kind, index=index, header_offset=row),
                          offset=start, declared_bytes=size, available_bytes=len(raw),
                          complete=len(raw) == size, sha256=sha(raw), hex=raw.hex())
            try:
                source['attributes'] = read_attributes(raw)
                source['syntax'] = 'complete' if source['complete'] else 'truncated-source'
            except (AssertionError, ValueError, IndexError) as error:
                source['syntax'] = 'malformed' if source['complete'] else 'truncated-source'
                source['oracle_error'] = str(error)
            sources.append(source)
    return dict(tables=tables, sources=sources)


def attribute_controls(base: dict, temporary: Path) -> list[dict]:
    """Source facts, deliberately separate from a loader's compatibility policy."""
    original = bytes.fromhex(base['hex'])
    original_attr = bytes.fromhex(base['attributes_oracle']['hex'])
    arch = next(a['value'] for a in base['attributes_oracle']['vendors'][0]['subsections'][0]['attributes'] if a['tag'] == '5')
    basic = attribute(4, 16) + attribute(5, arch)
    known = basic + b''.join(attribute(tag, value) for tag, value in [(6, 1), (8, 1), (10, 12), (12, 0), (14, 3), (16, 1)])
    full = lambda attrs: section(vendor(subsection(attrs)))
    optional = basic + attribute(64, 9007199254740993) + attribute(65, b'\xff\x80opaque')
    cases = [
        ('absent-table', [], dict(table_mode='absent'), True, 'absent', 'No declared section table; unclaimed old bytes cannot be autodetected.'),
        ('name-not-type', [], {}, True, 'absent', 'The name .riscv.attributes with PROGBITS type is not a typed declaration.'),
        ('known', [full(known)], {}, True, 'complete', 'Known file tags retain exact values and order.'),
        ('unknown-optional', [full(optional)], {}, True, 'complete', 'Optional unknown integer is above JS safe integer; optional string is not UTF-8.'),
        ('wide-optional', [full(basic + attribute(192, (1 << 100) + 9) + attribute((1 << 140) + 65, b'future'))], {}, True, 'complete', 'ULEB values/tags have no declared fixed width; retain decimal/raw facts without Number loss.'),
        ('unknown-mandatory', [full(basic + attribute(18, 7))], {}, False, 'complete', 'Unknown mandatory semantics remain unqualified.'),
        ('foreign-vendor', [section(vendor(b'\xff\x00\x80\x01', b'Anon-fixture') + vendor(subsection(basic)))], {}, True, 'complete', 'Unknown vendor bytes precede the required riscv vendor.'),
        ('unknown-scope', [section(vendor(subsection(b'\xff\x00\x80', 127) + subsection(basic)))], {}, False, 'complete', 'Unknown scope payload stays opaque; qualification decision remains conservative.'),
        ('future-format', [section(vendor(subsection(basic)), 0x42)], {}, False, 'opaque-format', 'Unknown version B is preserved without parsing its payload as version A.'),
        ('duplicate-identical', [full(basic + attribute(5, arch) + attribute(4, 16))], {}, True, 'complete', 'Identical duplicates remain separate source facts.'),
        ('duplicate-conflict', [full(basic + attribute(5, 'rv64i2p1_m2p0'))], {}, False, 'complete', 'Conflicting arch values remain present and are refused by the qualified profile.'),
        ('vendor-conflict', [section(vendor(subsection(basic)) + vendor(subsection(attribute(5, 'rv64i2p1'))))], {}, False, 'complete', 'Distinct riscv vendor blocks disagree on XLEN.'),
        ('sections-identical', [full(basic), full(basic)], {}, True, 'complete', 'Separate equal sources are preserved, not deduplicated.'),
        ('sections-conflict', [full(basic), full(attribute(4, 16) + attribute(5, 'rv64i2p1'))], {}, False, 'complete', 'Distinct typed sections disagree on arch.'),
        ('program-alias', [original_attr], dict(program_payload='alias'), True, 'complete', 'One physical source has both program and section table origins.'),
        ('program-only', [original_attr], dict(typed_section=False, program_payload='alias'), True, 'complete', 'Deprecated PT_RISCV_ATTRIBUTES is the sole typed origin.'),
        ('program-conflict', [original_attr], dict(program_payload=full(attribute(5, 'rv64i2p1'))), False, 'complete', 'Different program/section source ranges conflict on XLEN.'),
        ('uppercase-arch', [full(attribute(4, 16) + attribute(5, arch.upper()))], {}, False, 'complete', 'Uppercase declaration is retained, not lowercased.'),
        ('versionless-arch', [full(attribute(4, 16) + attribute(5, 'rv32im'))], {}, False, 'complete', 'Versionless arch is retained, not supplied with guessed versions.'),
        ('embedded-arch', [full(attribute(4, 4) + attribute(5, 'rv32e2p0'))], {}, False, 'complete', 'Embedded register ISA is outside initial convention.'),
        ('unknown-extension', [full(attribute(4, 16) + attribute(5, arch + '_xfixture1p7'))], {}, True, 'complete', 'Future versioned extension remains a declaration, not implemented semantic proof.'),
        ('gp-shadow-stack', [full(basic + attribute(16, 2))], {}, False, 'complete', 'Shadow-stack x3 usage is outside the initial profile.'),
        ('stack-align-conflict', [full(basic + attribute(4, 32))], {}, False, 'complete', 'Stack alignment declarations conflict.'),
        ('noncanonical-uleb', [full(b'\x84\x00\x90\x00' + b'\x85\x00' + arch.encode() + b'\0')], {}, True, 'complete', 'Non-shortest ULEB is not silently rewritten; numeric facts remain 4/16 and 5/arch.'),
        ('partial-table', [original_attr], dict(table_mode='partial'), True, 'partial-table', 'Attribute header itself is incomplete; absence cannot be concluded.'),
        ('partial-after-attributes', [original_attr], dict(table_mode='partial-after-attributes'), True, 'partial-table', 'One source is complete but later potential source headers remain unavailable.'),
        ('empty-section', [b''], {}, False, 'malformed', 'Discovered empty source has no format-version byte.'),
        ('truncated-vendor-length', [b'A\x10\x00\x00'], {}, False, 'malformed', 'The vendor uint32 length is incomplete.'),
        ('vendor-zero-length', [b'A\0\0\0\0'], {}, False, 'malformed', 'Zero vendor length cannot cover its own length field and name.'),
        ('vendor-overrun', [b'A\xff\xff\xff\xffriscv\0'], {}, False, 'malformed', 'Vendor extent exceeds source bytes.'),
        ('unterminated-vendor', [b'A\x09\x00\x00\x00riscv'], {}, False, 'malformed', 'Vendor name has no NTBS terminator.'),
        ('short-subsection', [section(vendor(b'\x01\x04\x00\x00\x00'))], {}, False, 'malformed', 'File subsection length cannot cover its tag and length fields.'),
        ('subsection-overrun', [section(vendor(b'\x01\xff\xff\xff\xff'))], {}, False, 'malformed', 'Subsection extent exceeds its vendor block.'),
        ('unterminated-tag', [full(basic + b'\x80')], {}, False, 'malformed', 'A tag ULEB ends with continuation.'),
        ('unterminated-value', [full(basic + b'\x40\x80')], {}, False, 'malformed', 'An integer value ULEB ends with continuation.'),
        ('unterminated-string', [full(attribute(4, 16) + b'\x05rv32i2p1')], {}, False, 'malformed', 'The arch NTBS has no terminator.'),
        ('source-outside-file', [original_attr], dict(source_extent='outside'), False, 'truncated-source', 'The declared typed source is wholly outside the file.'),
        ('source-partial-file', [original_attr], dict(source_extent='partial'), False, 'truncated-source', 'Only a prefix of the declared source range exists.'),
    ]
    records = []
    for suffix, payloads, options, accepted, interpretation, basis in cases:
        data = attribute_carrier(original, payloads, **options)
        ident = 'rv32-attrs-' + suffix
        path = temporary / (ident + '.elf')
        path.write_bytes(data)
        sources = source_facts(data)
        record = dict(base, id=ident, filename=path.name, bytes=len(data), sha256=sha(data), hex=data.hex(),
            expected_baseline_admission=accepted, expected_attribute_interpretation=interpretation,
            parent_id=base['id'], producer='Independent metadata/attribute carrier around unchanged Clang instruction bytes; not an alternate-ISA execution claim',
            policy_basis=basis, attributes_oracle=None, source_oracle=sources,
            readelf=run([str(LLVM / 'llvm-readelf'), '-h', '-l', '-S', '-s', '-A', str(path)], required=False))
        record.pop('section_headers', None)
        record.pop('disassembly', None)
        # The complete loaded text is unchanged even in malformed table cases.
        assert data[TEXT_OFFSET:TEXT_OFFSET + base['text_bytes']].hex() == base['text_hex']
        records.append(record)
    return records


def produce(temporary: Path) -> dict:
    helpers = prior_helpers()
    sources = ['controls.c', 'caller.S']
    objects, fixtures = [], []
    variants = [
        ('rv32-soft', 32, 'rv32im', 'ilp32'),
        ('rv32-soft-rvc', 32, 'rv32imc', 'ilp32'),
        ('rv32-soft-fp-isa', 32, 'rv32imafd', 'ilp32'),
        ('rv32-double', 32, 'rv32imafd', 'ilp32d'),
        ('rv64-double', 64, 'rv64imafd', 'lp64d'),
    ]
    tools = {}
    for name in ['clang', 'llvm-readelf', 'llvm-objdump', 'llvm-objcopy']:
        executable = LLVM / name
        tools[name] = dict(path=str(executable), resolved_path=str(executable.resolve()),
                           sha256=sha(executable.read_bytes()), version=run([str(executable), '--version']))
    for ident, bits, march, abi in variants:
        assembly = temporary / (ident + '.generated.s')
        combined = temporary / (ident + '.combined.S')
        objpath = temporary / (ident + '.o')
        options = [str(LLVM / 'clang'), f'--target=riscv{bits}-unknown-elf',
                   '-march=' + march, '-mabi=' + abi, '-mno-relax']
        compile_c = run(options + ['-O2', '-ffreestanding', '-fno-builtin',
            '-fno-unwind-tables', '-fno-asynchronous-unwind-tables', '-fno-addrsig', '-fno-ident',
            '-fno-stack-protector', '-S', str(OUT / 'controls.c'), '-o', str(assembly)])
        generated = assembly.read_bytes()
        joined = generated + b'\n' + (OUT / 'caller.S').read_bytes()
        combined.write_bytes(joined)
        compile_asm = run(options + ['-c', str(combined), '-o', str(objpath)])
        object_data = objpath.read_bytes()
        obj = helpers.parse_object(object_data)
        object_readelf = run([str(LLVM / 'llvm-readelf'), '-h', '-S', '-s', '-r', '-A', str(objpath)])
        assert 'There are no relocations in this file.' in object_readelf['stdout']
        attributes = read_attributes(obj['attributes']['data'])
        objects.append(dict(id=ident, elf_class=bits, march=march, abi=abi,
            compile_c=compile_c, compile_assembly=compile_asm,
            generated_assembly=generated.decode(), generated_assembly_sha256=sha(generated),
            combined_assembly_sha256=sha(joined), object_bytes=len(object_data),
            object_sha256=sha(object_data), object_hex=object_data.hex(),
            readelf=object_readelf, attributes_oracle=attributes))
        data = helpers.wrap_object(obj)
        path = temporary / (ident + '.elf')
        path.write_bytes(data)
        readelf = run([str(LLVM / 'llvm-readelf'), '-h', '-l', '-S', '-s', '-r', '-A', str(path)])
        disassembly = run([str(LLVM / 'llvm-objdump'), '-d', '-M', 'no-aliases', str(path)])
        assert not readelf['stderr'] and not disassembly['stderr']
        sections = executable_sections(data)
        attr = next(s for s in sections if s['type'] == 0x70000003)
        assert data[attr['offset']:attr['offset'] + attr['size']] == obj['attributes']['data']
        fixtures.append(dict(id=ident, filename=path.name, bytes=len(data), sha256=sha(data), hex=data.hex(),
            expected_baseline_admission=True, expected_attribute_interpretation='complete',
            elf_class=bits, byte_order='little', elf_type=2, e_flags=obj['flags'],
            abi=abi, march=march, language_id=f'RISCV:LE:{bits}:default' if abi.endswith('d') else 'RISCV:LE:32:REA-ilp32',
            compiler_spec_id='gcc' if abi.endswith('d') else 'rea-ilp32',
            producer='Clang C plus authored local assembly in relocation-free object, then independent ET_EXEC wrapper; NOT source-linked',
            text_address=BASE + TEXT_OFFSET, text_file_offset=TEXT_OFFSET,
            text_bytes=len(obj['text']['data']), text_hex=obj['text']['data'].hex(),
            section_headers=sections, attributes_oracle=attributes,
            functions=function_facts(obj), readelf=readelf, disassembly=disassembly))
        symbols = {symbol['name']: symbol for symbol in obj['symbols']}
        call = symbols['oracle_call_site']['value']
        target, width = helpers.direct_call_target(obj['text']['data'], call, bits)
        assert target == symbols['add3']['value']
        assert call + width == symbols['oracle_call_return']['value']
        fixtures[-1]['direct_call'] = dict(source_address=BASE + TEXT_OFFSET + call,
            return_address=BASE + TEXT_OFFSET + call + width,
            target_address=BASE + TEXT_OFFSET + target,
            instruction_bytes=width, caller='call_add3', callee='add3')
    fixtures.extend(attribute_controls(fixtures[0], temporary))
    return dict(schema='rea-independent-riscv-attributes-fixtures-v1',
        toolchains=tools, target_execution=False, software_acquisition=False,
        production_modules_imported=False,
        source=[dict(path=name, bytes=(OUT / name).stat().st_size, sha256=sha((OUT / name).read_bytes())) for name in sources],
        builder=dict(path='build_fixtures.py', sha256=sha(Path(__file__).read_bytes())),
        prior_independent_helpers=dict(path=str(PRIOR.relative_to(OUT.parents[1])), sha256=sha(PRIOR.read_bytes())),
        producer_scope='Relocation-free C/assembly objects wrapped as fixed ET_EXEC carriers; no linker, target execution, emulator or provider invocation.',
        binary_directory=str(temporary), compiler_objects=objects, fixtures=fixtures,
        status='producer-frozen-profile-expectations-not-provider-proof')


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--keep-binaries', action='store_true')
    args = parser.parse_args()
    temporary = Path(tempfile.mkdtemp(prefix='rea-riscv-attributes-oracles-'))
    try:
        receipt = produce(temporary)
        receipt['binary_directory_retained'] = args.keep_binaries
        (OUT / 'fixture-oracles.json').write_text(json.dumps(receipt, indent=2) + '\n')
        print(json.dumps(dict(fixtures=len(receipt['fixtures']), binary_directory=str(temporary), retained=args.keep_binaries)))
    finally:
        if not args.keep_binaries:
            shutil.rmtree(temporary)


if __name__ == '__main__':
    main()
