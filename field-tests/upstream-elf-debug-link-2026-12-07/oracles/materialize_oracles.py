"""Restore frozen inert fixture bytes to a new scratch directory; never execute them."""
import hashlib,json,tempfile
from pathlib import Path
O=Path(__file__).resolve().parent;r=O/'fixture-oracles.json';assert hashlib.sha256(r.read_bytes()).hexdigest()=='8702a4750bd02c893eaa8f1ed038de61665f113bb2874528a0791d873814368f';j=json.loads(r.read_text());dest=Path(tempfile.mkdtemp(prefix='rea-elf-debug-link-restored-',dir='/private/tmp'));records=[]
for f in j['fixtures']:
 target=dest/f['id'];assert target.parent==dest
 with target.open('xb') as out:
  if 'hex' in f:out.write(bytes.fromhex(f['hex']))
  else:
   recipe=f['recipe'];out.write(bytes.fromhex(recipe['prefix_hex']));remaining=recipe['tail_zero_bytes']
   while remaining:
    n=min(remaining,65536);out.write(bytes(n));remaining-=n
 assert target.stat().st_size==f['bytes'];h=hashlib.sha256()
 with target.open('rb') as source:
  for b in iter(lambda:source.read(65536),b''):h.update(b)
 assert h.hexdigest()==f['sha256'];records.append({'original':f['path'],'restored':str(target),'sha256':f['sha256']})
print(json.dumps({'scratch':str(dest),'records':records},indent=2))
