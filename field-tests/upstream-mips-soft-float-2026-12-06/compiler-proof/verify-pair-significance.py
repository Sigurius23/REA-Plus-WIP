"""Check compiler assembly as text; this does not execute or emulate a target."""
import hashlib,json,re
from pathlib import Path
out=Path(__file__).resolve().parent
report={'status':'passed','scope':'Independent static Clang assembly expectations','target_executed':False,'byte_orders':{}}
for order in ['little','big']:
 source=(out/f'pair-significance-{order}.s').read_text()
 def body(name):
  match=re.search(r'^'+name+r':[^\n]*\n(.*?)^\s*\.end\s+'+name+r'$',source,re.M|re.S)
  assert match,name
  return [line.strip() for line in match[1].splitlines() if line.strip() and not line.strip().startswith(('.', '#'))]
 lo,hi=(4,5) if order=='little' else (5,4)
 for suffix in ['u64','double']:
  assert body('low_word_'+suffix)==['jr\t$ra',f'move\t$2, ${lo}']
  assert body('high_word_'+suffix)==['jr\t$ra',f'move\t$2, ${hi}']
 constants=(0x55667788,0x11223344) if order=='little' else (0x11223344,0x55667788)
 for name in ['return_u64_constant','return_double_constant']:
  a,b=constants
  assert body(name)==[f'lui\t$1, {a>>16}',f'ori\t$2, $1, {a&65535}',f'lui\t$1, {b>>16}','jr\t$ra',f'ori\t$3, $1, {b&65535}']
 report['byte_orders'][order]={'input_low_word_register':f'a{lo-4}','input_high_word_register':f'a{hi-4}','return_v0':hex(constants[0]),'return_v1':hex(constants[1]),'assembly_sha256':hashlib.sha256(source.encode()).hexdigest()}
(out/'pair-significance-verification.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps(report))
