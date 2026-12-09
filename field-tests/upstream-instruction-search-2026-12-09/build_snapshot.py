"""Seal only this study and its changed product/docs source; retain binary exclusion hashes."""
from pathlib import Path
import hashlib,json,subprocess
O=Path(__file__).resolve().parent;R=O.parents[1];destination=O/'snapshot-manifest.json';assert not destination.exists()
paths={p for p in O.rglob('*') if p.is_file() and '__pycache__' not in p.parts};paths.add(O.with_suffix('.md'))
for base in ['rea-local/src','rea-local/tests','rea-local/docs','rea-local/bridge','rea-local/scripts']:
 paths.update(R/p for p in subprocess.check_output(['git','ls-files','--others','--exclude-standard','--',base],cwd=R,text=True).splitlines())
paths.update(R/p for p in subprocess.check_output(['git','diff','--name-only'],cwd=R,text=True).splitlines())
records=[];local=[]
for p in sorted(paths):
 b=p.read_bytes();row={'path':str(p.relative_to(R)),'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
 if p.suffix=='.dylib' and p.is_relative_to(O):
  row['reason']='Inert source-built compiler output; local only. Retained fixture source, producer versions, verifier command and nm/LLVM receipts reproduce the analysis.';local.append(row);continue
 b.decode('utf8');assert len(b)<100*1024*1024;records.append(row)
assert not any(r['path'] in ['Arc-1.172.1-90370.dmg','field-tests/rize-macos-1.1.52/evidence.json','field-tests/rize-macos-1.1.52/summary-view.json'] for r in records)
report={'version':1,'source_parent':subprocess.check_output(['git','rev-parse','HEAD'],cwd=R,text=True).strip(),'scope':'Analyzed instruction-search integration, public native fixture qualification, source-bound cold/warm Arc controls and documented continuation/work ownership fixes','target_executed':False,'files':records,'local_binary_exclusions':local}
destination.write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({'files':len(records),'bytes':sum(r['bytes'] for r in records),'largest':max(r['bytes'] for r in records),'local_binary_exclusions':len(local)}))
