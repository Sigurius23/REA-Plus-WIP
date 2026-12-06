"""Compile inert C to assembly only, retaining explicit tool/source/output identity."""
import hashlib,json,subprocess
from pathlib import Path
out=Path(__file__).resolve().parent
clang=Path('/opt/homebrew/opt/llvm/bin/clang').resolve()
sha=lambda x:hashlib.sha256(x).hexdigest()
def run(argv):
 p=subprocess.run([str(x) for x in argv],capture_output=True,timeout=45)
 result={'argv':[str(x) for x in argv],'exit_code':p.returncode,'stdout':p.stdout.decode(),'stderr':p.stderr.decode()}
 if p.returncode:raise RuntimeError(result)
 return result
report={'scope':'Assembly-only independent ABI register significance; no MIPS execution','clang':str(clang),'clang_sha256':sha(clang.read_bytes()),'version':run([clang,'--version']),'source_sha256':sha((out/'pair-significance.c').read_bytes()),'compiles':[]}
for order,triple in [('little','mipsel-unknown-linux-gnu'),('big','mips-unknown-linux-gnu')]:
 assembly=out/f'pair-significance-{order}.s'
 result=run([clang,'-target',triple,'-march=mips32r2','-mabi=o32','-msoft-float','-ffreestanding','-fno-pic','-mno-abicalls','-O2','-S',out/'pair-significance.c','-o',assembly])
 result.update(byte_order=order,assembly=str(assembly),assembly_sha256=sha(assembly.read_bytes()))
 report['compiles'].append(result)
(out/'pair-significance.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps({'status':'passed','clang':str(clang),'byte_orders':['little','big'],'target_executed':False}))
