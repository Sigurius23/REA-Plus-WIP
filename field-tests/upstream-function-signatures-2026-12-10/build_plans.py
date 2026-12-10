"""Public native annotation scenarios; inputs select authored functions explicitly."""
from pathlib import Path
import json
O = Path(__file__).resolve().parent
R = O.parents[1]
runtime = json.loads((O / 'runtime-manifest.json').read_text())['runtime_root']
fixtures = json.loads((O / 'fixtures.json').read_text())['cases']

def build(f, label, checkpoint=False):
    environment = {'GHIDRA_INSTALL_DIR': '/opt/homebrew/Cellar/ghidra/12.1.4/libexec',
                   'JAVA_HOME': '/opt/homebrew/Cellar/openjdk/27/libexec/openjdk.jdk/Contents/Home',
                   'REA_GHIDRA_STARTUP_TIMEOUT_MS': '330000', 'REA_GHIDRA_SEED_FILE': f['seeds']}
    if checkpoint:
        environment['REA_GHIDRA_CHECKPOINT_DIR'] = str(R / 'rea-local/.cache/function-signature-checkpoints-2026-12-10' / f['architecture'])
    return {'runtime_root': runtime, 'output_dir': str(O / label), 'environment': environment, 'timeout_ms': 390000, 'steps': []}

def add(p, name, label, args=None, success=True):
    p['steps'].append({'name': name, 'label': label, 'arguments': args or {}, 'expect_success': success})

def open_(p, f, label='open'):
    add(p, 'open_binary', label, {'path': f['path'], 'provider_id': 'ghidra'})

def finish(p):
    add(p, 'get_evidence_bundle', 'get', {'detail': 'complete'})
    add(p, 'export_evidence_bundle', 'export', {'path': p['output_dir'] + '-bundle.json'})
    add(p, 'close_binary', 'close')

def save(p, name):
    assert len({s['label'] for s in p['steps']}) == len(p['steps'])
    (O / (name + '.plan.json')).write_text(json.dumps(p, indent=2) + '\n')

for f in fixtures:
    arch = f['architecture']
    p = build(f, arch + '-main03')
    open_(p, f)
    entry = f['entries']['rea_add']
    def edit(label, signature=None, success=True, **extra):
        add(p, 'annotate_native_function', label, {'procedure': entry, **({'signature': signature} if signature is not None else {}), **extra}, success)
    add(p, 'read_function_instructions', 'body-before', {'procedure': entry})
    edit('initial', 'int placeholder(int value)', comment='retained finding', inline_comment='retained inline')
    edit('repeat', 'int different_placeholder(int value)')
    edit('qualified', 'const int placeholder(volatile int value)')
    edit('grouped-refused', 'int placeholder(int (((value))))', False, parenthesis_max_depth=2, comment='must roll back')
    edit('grouped-admitted', 'int placeholder(int (((value))))', parenthesis_max_depth=8)
    exact = 'int placeholder(int value)'
    edit('length-refused', exact, False, signature_max_utf16=len(exact)-1, comment='must roll back')
    edit('length-exact', exact, signature_max_utf16=len(exact))
    maximum = exact + ' /*' + 'x' * (4096-len(exact)-6) + '*/ '
    assert len(maximum) == 4096
    edit('maximum-admitted', maximum, signature_max_utf16=4096)
    edit('maximum-refused', maximum+' ', False, signature_max_utf16=4096)
    invalid = {
        'unknown-type': 'int placeholder(struct missing_signature_type *value)',
        'duplicate-parameter': 'int placeholder(int x, int x)',
        'untyped-parameter': 'int placeholder(value)',
        'unknown-parameter': 'int placeholder(unknown_parameter)',
        'empty-parameters': 'int placeholder()',
        'body': 'int placeholder(int value) { return value; }',
        'two-prototypes': 'int first(int value); int second(int value);',
        'directive': '#include <anything.h>\nint placeholder(int value)',
        'attribute': 'int __attribute__((unused)) placeholder(int value)',
        'function-pointer': 'int placeholder(int (*callback)(int))',
        'default-argument': 'int placeholder(int value=1)',
        'array-parameter': 'int placeholder(int value[4])',
        'typedef': 'typedef int callback(int value);',
        'type-depth': 'int placeholder(int ' + '*'*257 + 'value)',
        'nul': 'int placeholder(int value)\0',
    }
    for label, signature in invalid.items():
        edit(label, signature, False, comment='must roll back')
        edit(label+'-readback', inline_comment='retained inline')
    edit('line-comment', 'int placeholder(int value) // preserved source coordinates')
    edit('rename', 'int ignored_name(int value)', name='rea_renamed', comment='retained finding')
    add(p, 'read_function_instructions', 'body-after', {'procedure': entry})
    add(p, 'annotate_native_function', 'scale', {'procedure': f['entries']['rea_scale'], 'signature': 'double placeholder(double value, int count)'})
    add(p, 'define_native_data_types', 'define', {'declarations': 'struct rea_session { int count; unsigned mask; }; typedef int (*rea_callback)(int value);'})
    add(p, 'annotate_native_function', 'touch', {'procedure': f['entries']['rea_touch'], 'signature': 'struct rea_session *placeholder(struct rea_session *session, unsigned mask)'})
    add(p, 'annotate_native_function', 'callback', {'procedure': f['entries']['rea_apply'], 'signature': 'int placeholder(rea_callback callback, int value)'})
    edit('varargs', 'int placeholder(int value, ...)')
    edit('restore', 'int placeholder(int value)')
    add(p, 'close_binary', 'ephemeral-close')
    open_(p, f, 'ephemeral-reopen')
    add(p, 'procedure_info', 'ephemeral-original', {'procedure': entry})
    add(p, 'inspect_native_data_type', 'ephemeral-type-absent', {'type': '/rea_caller_defined/rea_session'})
    finish(p)
    save(p, arch + '-main03')
    q = build(f, arch + '-checkpoint03', True)
    open_(q, f)
    add(q, 'annotate_native_function', 'persist', {'procedure': entry, 'signature': exact, 'comment': 'saved finding'})
    add(q, 'close_binary', 'saved-close')
    open_(q, f, 'saved-reopen')
    add(q, 'annotate_native_function', 'restored', {'procedure': entry, 'inline_comment': 'restored finding'})
    finish(q)
    save(q, arch + '-checkpoint03')
    for label, signature, extra, success in [
        ('simple', exact, {}, True),
        ('combined', exact, {'name':'rea_cli_name', 'comment':'CLI/MCP finding','inline_comment':'inline finding'}, True),
        ('length-refused', exact, {'signature_max_utf16':len(exact)-1}, False),
        ('depth-refused','int placeholder(int (((value))))', {'parenthesis_max_depth':2}, False),
        ('length-exact',exact,{'signature_max_utf16':len(exact)},True),
    ]:
        name = arch + '-parity-' + label + '03'
        q = build(f, name)
        open_(q, f)
        add(q, 'annotate_native_function', label, {'procedure': entry, 'signature': signature, **extra}, success)
        finish(q)
        save(q, name)
