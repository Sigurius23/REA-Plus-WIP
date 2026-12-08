"""Verify/restore inert carriers and only explicit members of the original user XAPK."""
from pathlib import Path
import hashlib,json,zipfile,io
O=Path(__file__).resolve().parent;sha=lambda b:hashlib.sha256(b).hexdigest()
for name in ['fixture-oracles.json','supplement-oracles.json','producer-oracles.json','width-oracles.json','nonalloc-oracles.json']:
 for f in json.loads((O/name).read_text())['fixtures']:
  b=bytes.fromhex(f['hex']);assert sha(b)==f['sha256'];p=Path(f['path']);p.parent.mkdir(parents=True,exist_ok=True)
  if p.exists():assert p.read_bytes()==b
  else:p.write_bytes(b)
j=json.loads((O/'vendor-oracles.json').read_text());b=Path(j['source_xapk']).read_bytes();assert sha(b)==j['source_xapk_sha256']
with zipfile.ZipFile(io.BytesIO(b))as z:apk=z.read(j['apk_entry'])
assert sha(apk)==j['apk_sha256']
with zipfile.ZipFile(io.BytesIO(apk))as z:
 for f in j['fixtures']:
  b=z.read(f['apk_member']);assert sha(b)==f['sha256'];p=Path(f['path']);p.parent.mkdir(parents=True,exist_ok=True)
  if p.exists():assert p.read_bytes()==b
  else:p.write_bytes(b)
print('Verified/restored inert source bytes; no target executed.')
