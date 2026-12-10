"""Compile inert public-workflow inputs and separate compiler DWARF oracles."""
from pathlib import Path
import subprocess, json, hashlib
O = Path(__file__).resolve().parent
R = O.parents[1]
D = R / 'rea-local/.cache/function-signature-fixtures-2026-12-10'
D.mkdir()
source = R / 'rea-local/tests/conformance/ghidra/function-signatures.c'
digest = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
run = lambda args: subprocess.run(args, text=True, capture_output=True, check=True).stdout
cases = []
for arch in ['x86_64', 'arm64']:
    d = D / arch
    d.mkdir()
    binary, obj = d / 'fixture.dylib', d / 'oracle.o'
    commands = [['/usr/bin/xcrun', 'clang', '-arch', arch, '-dynamiclib', '-g0', '-O1', '-fno-stack-protector', str(source), '-o', str(binary)],
                ['/usr/bin/xcrun', 'clang', '-arch', arch, '-c', '-g', '-fstandalone-debug', str(source), '-o', str(obj)]]
    for args in commands:
        run(args)
    symbols = run(['/usr/bin/nm', '-n', str(binary)])
    dwarf = run(['/opt/homebrew/opt/llvm/bin/llvm-dwarfdump', '--debug-info', str(obj)])
    (O / (arch + '-symbols.txt')).write_text(symbols)
    (O / (arch + '-dwarf.txt')).write_text(dwarf)
    entries = {name: '0x' + next(l.split()[0] for l in symbols.splitlines() if l.endswith(' _' + name)).lstrip('0')
               for name in ['rea_add', 'rea_scale', 'rea_touch', 'rea_apply']}
    seed = d / 'seeds.tsv'
    seed.write_text(''.join(v + '\tfunction\n' for v in entries.values()))
    cases.append({'architecture': arch, 'path': str(binary), 'sha256': digest(binary), 'bytes': binary.stat().st_size,
                  'oracle_path': str(obj), 'oracle_sha256': digest(obj), 'seeds': str(seed), 'entries': entries, 'commands': commands})
(O / 'fixtures.json').write_text(json.dumps({'compiler': run(['/usr/bin/xcrun', 'clang', '--version']),
    'source': str(source), 'source_sha256': digest(source), 'cases': cases, 'target_executed': False}, indent=2) + '\n')
