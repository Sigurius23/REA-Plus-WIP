"""Seal this completed text-only study, changed source/docs and explicit retirements."""
from pathlib import Path
import hashlib,json,subprocess
O=Path(__file__).resolve().parent;R=O.parents[1];destination=O/'snapshot-manifest.json';assert not destination.exists()
paths={p for p in O.rglob('*') if p.is_file() and '__pycache__' not in p.parts};paths.add(O.with_suffix('.md'));retired=[]
for base in ['rea-local/src','rea-local/tests','rea-local/docs','rea-local/bridge','rea-local/scripts']:
 paths.update(R/p for p in subprocess.check_output(['git','ls-files','--others','--exclude-standard','--',base],cwd=R,text=True).splitlines())
for name in subprocess.check_output(['git','diff','--name-only'],cwd=R,text=True).splitlines():
 p=R/name
 if p.exists():paths.add(p)
 else:retired.append(name)
records=[]
for p in sorted(paths):
 b=p.read_bytes();b.decode('utf8');assert len(b)<100*1024*1024
 records.append({'path':str(p.relative_to(R)),'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()})
for name in ['Arc-1.172.1-90370.dmg','field-tests/rize-macos-1.1.52/evidence.json','field-tests/rize-macos-1.1.52/summary-view.json']:assert name not in {r['path'] for r in records}
report={'version':1,'source_parent':subprocess.check_output(['git','rev-parse','HEAD'],cwd=R,text=True).strip(),'scope':'PE overlay core, streamed source ownership, exact coordinates and anomaly provenance, independent LLVM/byte controls, CLI/MCP and unchanged static Arc Evidence','target_executed':False,'retired_source_paths':retired,'files':records}
destination.write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({'files':len(records),'bytes':sum(r['bytes'] for r in records),'largest':max(r['bytes'] for r in records),'retired':retired}))
