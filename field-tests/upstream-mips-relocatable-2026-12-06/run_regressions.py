"""Serialize real-provider positive import regressions after completed CLI parity."""
from pathlib import Path
import json,shutil,subprocess
O=Path(__file__).resolve().parent;assert json.loads((O/'cli-final/verification.json').read_text())['status']=='passed';node=shutil.which('node');assert node
for family in ['legacy','gnu','soft','riscv','powerpc','dol','raw-before','raw','arc']:
 print(json.dumps({'starting':family}),flush=True)
 plan=O/(family+'.plan.json' if family=='raw-before' else family+'-regression.plan.json')
 with (O/(family+'-regression.log')).open('wb') as log:result=subprocess.run([node,str(O/'mcp.mjs'),str(plan)],stdout=log,stderr=subprocess.STDOUT)
 print(json.dumps({'completed':family,'exit_code':result.returncode}),flush=True)
 if result.returncode:raise SystemExit(result.returncode)
