"""Independent ELF carriers and compiler observations, recorded before product calls.

No product imports, kernel headers, linking, loading, target execution or network.
Run once; restore_oracles.py restores exact recorded bytes without recompiling.
"""
from pathlib import Path
import hashlib, json, struct, subprocess
O = Path(__file__).resolve().parent
R = O.parents[1]
DEST = R / 'rea-local/.cache/upstream-kernel-module-inputs-2026-12-09'
DEST.mkdir(exist_ok=True)
assert not (O / 'oracles.json').exists()
LLVM = Path('/opt/homebrew/opt/llvm/bin')
fixtures, cases = [], []

def sha(b): return hashlib.sha256(b).hexdigest()
def carrier(bits=64, little=True, sections=None, kind=1, names=True, extended=False):
    endian = '<' if little else '>'
    eh, sh = (64, 64) if bits == 64 else (52, 40)
    entries = sections if sections is not None else [('.modinfo', b'license=GPL\0alias=a\0alias=b\0'), ('__versions', (0x12345678).to_bytes(bits//8, 'little' if little else 'big') + b'module_layout\0'.ljust(64-bits//8, b'\0'))]
    pool = b'\0.shstrtab\0'
    for row in entries: pool += row[0].encode('latin1') + b'\0'
    rows = [('.shstrtab', pool, 3, 0)] + entries
    b = bytearray(eh)
    loc = []
    for row in rows:
        name, data = row[:2]; typ = row[2] if len(row)>2 else 1; flags = row[3] if len(row)>3 else 2
        off = len(b); b.extend(data); loc.append((name, off, len(data), typ, flags))
    while len(b) % (bits//8): b.append(0)
    table = len(b); count = len(loc) + 1
    b.extend(bytes(sh * count))
    b[:16] = b'\x7fELF' + bytes([2 if bits==64 else 1, 1 if little else 2, 1]) + bytes(9)
    struct.pack_into(endian+'HHI', b, 16, kind, 62 if bits==64 else 3, 1)
    if bits == 64:
        struct.pack_into(endian+'QQQIHHHHHH', b, 24, 0, 0, table, 0, eh, 56, 0, sh, 0 if extended else count, 0xffff if extended else (1 if names else 0))
    else:
        struct.pack_into(endian+'IIIIHHHHHH', b, 24, 0, 0, table, 0, eh, 32, 0, sh, 0 if extended else count, 0xffff if extended else (1 if names else 0))
    for index, (name, off, size, typ, flags) in enumerate(loc, 1):
        values = (pool.index(name.encode('latin1')+b'\0'), typ, flags, 0, off, size, 0, 0, 1, 0)
        struct.pack_into(endian+('IIQQQQIIQQ' if bits==64 else 'IIIIIIIIII'), b, table+index*sh, *values)
    if extended:
        struct.pack_into(endian+('Q' if bits==64 else 'I'), b, table+(32 if bits==64 else 20), count)
        struct.pack_into(endian+'I', b, table+(40 if bits==64 else 24), 1 if names else 0)
    return bytes(b)

def record(id, b, expected=None, **extra):
    p = DEST / (id+'.bin'); p.write_bytes(b)
    row = {'id': id, 'path': str(p), 'bytes': len(b), 'sha256': sha(b), 'hex': b.hex(), 'provenance': extra.pop('provenance', 'authored ELF byte carrier')}
    result = subprocess.run([str(LLVM/'llvm-readelf'), '-h', '-S', '-x', '.modinfo', '-x', '__versions', str(p)], capture_output=True, text=True)
    (O/(id+'.llvm.txt')).write_text(result.stdout+result.stderr)
    row['llvm'] = {'file': id+'.llvm.txt', 'exit_code': result.returncode, 'sha256': sha((result.stdout+result.stderr).encode())}
    fixtures.append(row)
    cases.append({'id': id, 'input': {'path': str(p)}, 'expected_success': True, 'expected': expected or {}, **extra})

for bits in [32,64]:
    for little in [True,False]:
        record(f'{bits}-'+('le' if little else 'be'), carrier(bits, little), {'coverage': 'complete', 'modinfo': [['license','GPL'],['alias','a'],['alias','b']], 'crcs': ['0000000012345678' if bits==64 else '12345678'], 'version_names': ['module_layout']})
record('extended', carrier(extended=True), {'coverage':'complete','sections':4})
record('no-sections', bytes.fromhex('7f454c4602010100000000000000000001003e0001000000'+'00'*28+'400038000000400000000000'), {'coverage':'complete'})
record('no-names', carrier(names=False), {'coverage':'partial','modinfo_status':'unknown'})
record('nonrel', carrier(kind=3), {'applicability':'not_applicable'})
for id, entries, expected in [
    ('empty', [], {'coverage':'complete'}),
    ('duplicate-section', [('.modinfo',b'license=A\0',1,0),('.modinfo',b'license=B\0')], {'coverage':'partial','modinfo':[['license','A']], 'declarations':2}),
    ('unterminated', [('.modinfo',b'license=GPL')], {'coverage':'partial','entry_reason':'unterminated_modinfo_entry'}),
    ('missing-separator', [('.modinfo',b'LICENSE\0')], {'coverage':'partial','entry_reason':'modinfo_missing_separator'}),
    ('empty-key', [('.modinfo',b'=GPL\0')], {'coverage':'partial','entry_reason':'modinfo_empty_key'}),
    ('latin1', [('.modinfo',b'x=\xff\xfe\n\0')], {'coverage':'complete','modinfo':[['x','\xff\xfe\n']]}),
    ('compressed-section', [('.modinfo',b'invalid-compressed',1,0x802)], {'coverage':'partial','modinfo_status':'unsupported'}),
    ('nobits', [('.modinfo',b'license=GPL\0',8,2)], {'coverage':'partial','modinfo_status':'malformed'}),
    ('version-tail', [('__versions',b'X'*65)], {'coverage':'partial','versions_status':'malformed'}),
    ('version-name', [('__versions',bytes(8)+b'X'*56)], {'coverage':'partial','version_reason':'version_name_unterminated'}),
    ('extended-version', [('__version_ext_names',b'long_symbol\0'),('__version_ext_crcs',bytes(4))], {'coverage':'partial','declarations':2}),
    ('padding', [('.modinfo', bytes(8192)+b'x=y\0'+bytes(8192))], {'coverage':'complete','modinfo':[['x','y']]}),
    ('opaque', [('.gnu.linkonce.this_module',bytes(16)),('__ksymtab_one',bytes(12)),('__ksymtab_two',bytes(12)),('.init.text',bytes(4)),('.exit.text',bytes(8))], {'coverage':'complete','ksymtab':2}),
    ('long-field', [('.modinfo',b'K'*300+b'='+b'V'*4200+b'\0')], {'coverage':'partial','omitted':['key','value']}),
    ('shared-name-expansion', [('__ksymtab'+('X'*5000),b'')]*40, {'coverage':'complete','ksymtab':40}),
]: record(id, carrier(sections=entries), expected)
base = carrier()
for id, params in [('signature',(0,0,2,0,0,0,0,0,3)),('signature-id',(0,0,1,0,0,0,0,0,3)),('signature-pad',(0,0,2,0,0,1,0,0,3)),('signature-length',(0,0,2,0,0,0,0,0,0xffffffff)),('signature-empty',(0,0,2,0,0,0,0,0,0))]:
    record(id, base+b'abc'+struct.pack('>8BI',*params)+b'~Module signature appended~\n', {'signature_status': 'present' if id in ['signature','signature-empty'] else ('unsupported' if id=='signature-id' else 'malformed')})
for id, b in [('gzip',b'\x1f\x8b'),('xz',bytes.fromhex('fd377a585a00')),('zstd',bytes.fromhex('28b52ffd'))]: record(id,b,{'applicability':'unsupported'})
for id, b in [('truncated',base[:30]),('not-elf',b'not an ELF'),('unsupported-class',base[:4]+b'\x03'+base[5:])]: record(id,b,expected_success=False)
for id, triple in [('producer-x64','x86_64-linux-gnu'),('producer-x86','i386-linux-gnu'),('producer-ppc','powerpc-linux-gnu'),('producer-ppc64','powerpc64-linux-gnu')]:
    p=DEST/(id+'.o')
    args=[str(LLVM/'clang'),'--target='+triple,'-O1','-ffreestanding','-fno-builtin','-fno-stack-protector','-c',str(O/'module_fixture.c'),'-o',str(p)]
    result=subprocess.run(args,capture_output=True,text=True)
    assert result.returncode==0,result.stderr
    (O/(id+'.compile.json')).write_text(json.dumps({'argv':args,'exit_code':result.returncode,'stderr':result.stderr,'target_executed':False},indent=2)+'\n')
    record(id,p.read_bytes(),{'coverage':'complete','modinfo':[['license','GPL'],['depends','alpha,beta'],['alias','first'],['alias','second'],['vermagic','fixture only']], 'version_names':['module_layout','fixture_symbol'],'crcs':['0000000012345678','0000000089abcdef'] if '64' in id else ['12345678','89abcdef']},provenance='Clang compiled inert declaration fixture; not a Linux kernel build or loadable module')
basepath=next(f['path'] for f in fixtures if f['id']=='64-le')
for id, args, success in [('entry-budget',{'max_entries':1},False),('section-budget',{'max_sections':1},False),('decoded-budget',{'max_decoded_bytes':1},False),('file-budget',{'max_file_bytes':1},False),('omit-value',{'max_modinfo_value_bytes':1},True),('omit-raw',{'max_raw_bytes':0},True),('raised',{'max_entries':64,'max_decoded_bytes':1000000},True)]:
    cases.append({'id':id,'input':{'path':basepath,**args},'expected_success':success,'expected':{'coverage':'partial'} if id=='omit-value' else {}})
longpath=next(f['path'] for f in fixtures if f['id']=='long-field')
cases.append({'id':'long-field-raised','input':{'path':longpath,'max_modinfo_key_bytes':300,'max_modinfo_value_bytes':4200,'max_raw_bytes':5000},'expected_success':True,'expected':{'coverage':'complete'}})
large=next(f['path'] for f in fixtures if f['id']=='shared-name-expansion')
cases.append({'id':'name-budget','input':{'path':large,'max_decoded_bytes':100000},'expected_success':False,'expected':{}})
receipt={'version':1,'scope':'classic module metadata only; no loading, linking or trust validation','llvm_version':subprocess.check_output([str(LLVM/'clang'),'--version'],text=True),'fixtures':fixtures,'cases':cases,'target_executed':False}
(O/'oracles.json').write_text(json.dumps(receipt,indent=2)+'\n')
print({'fixtures':len(fixtures),'cases':len(cases),'sha256':sha((O/'oracles.json').read_bytes())})
