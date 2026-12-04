"""Serialize real JVM runs and retain each frozen-input plan and log."""
from pathlib import Path
import subprocess,os,json
out=Path(__file__).resolve().parent
node='/Users/sigur/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node'
env=os.environ.copy();env['PATH']=str(Path(node).parent)+':/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin'
for name in ['matrix-final','selections-final','seeded-final','arc-final','riscv-regression','powerpc-regression']:
 print(json.dumps({'starting':name}),flush=True)
 with (out/(name+'.log')).open('wb') as log:
  subprocess.run([node,str(out/'mcp.mjs'),str(out/(name+'.plan.json'))],stdout=log,stderr=subprocess.STDOUT,env=env,check=True)
 print(json.dumps({'completed':name}),flush=True)
with (out/'cli-final.log').open('wb') as log:
 subprocess.run([node,str(out/'verify_cli.mjs')],stdout=log,stderr=subprocess.STDOUT,env=env,check=True)
print(json.dumps({'completed':'cli-final'}),flush=True)
