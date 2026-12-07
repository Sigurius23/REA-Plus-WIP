"""Serialize real public import regressions after completed CLI parity."""
import json, shutil, subprocess
from pathlib import Path
OUT=Path(__file__).resolve().parent
assert json.loads((OUT/'cli-final/verification.json').read_text())['status']=='passed'
node=shutil.which('node');assert node
for name in json.loads((OUT/'regression-plans.json').read_text()):
 plan=Path(name);family=plan.name.removesuffix('-regression.plan.json')
 print(json.dumps({'starting':family}),flush=True)
 with (OUT/(family+'-regression.log')).open('wb') as log:
  completed=subprocess.run([node,str(OUT/'mcp.mjs'),str(plan)],stdout=log,stderr=subprocess.STDOUT)
 print(json.dumps({'completed':family,'exit_code':completed.returncode}),flush=True)
 if completed.returncode:raise SystemExit(completed.returncode)
