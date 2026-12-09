from pathlib import Path
import hashlib,json
O=Path(__file__).resolve().parent
j=json.loads((O/'oracles.json').read_text())
for f in j['fixtures']:
 p=Path(f['path']);p.parent.mkdir(parents=True,exist_ok=True)
 if not p.exists():
  if 'hex'in f:p.write_bytes(bytes.fromhex(f['hex']))
  else:
   with p.open('wb')as h:
    h.truncate(f['recipe']['bytes'])
    for w in f['recipe']['writes']:h.seek(w['offset']);h.write(bytes.fromhex(w['hex']))
 digest=hashlib.sha256()
 with p.open('rb')as h:
  for chunk in iter(lambda:h.read(1048576),b''):digest.update(chunk)
 assert p.stat().st_size==f['bytes']and digest.hexdigest()==f['sha256'],f['id']
print({'verified_or_restored':len(j['fixtures']),'target_executed':False})
