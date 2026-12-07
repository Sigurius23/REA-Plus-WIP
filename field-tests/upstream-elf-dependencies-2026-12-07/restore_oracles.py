"""Restore only the recorded inert carriers/explicit APK members; never execute them."""
from pathlib import Path
import json,hashlib,zipfile,io
O=Path(__file__).resolve().parent
for file in ['fixture-oracles.json','supplement-oracles.json','string-size-oracles.json','version-budget-oracles.json','version-threshold-oracles.json']:
 for f in json.loads((O/file).read_text())['fixtures']:
  b=bytes.fromhex(f['hex']);assert hashlib.sha256(b).hexdigest()==f['sha256'];p=Path(f['path']);p.parent.mkdir(parents=True,exist_ok=True)
  if p.exists():assert p.read_bytes()==b
  else:p.write_bytes(b)
j=json.loads((O/'vendor-oracles.json').read_text());x=Path(j['source_xapk']).read_bytes();assert hashlib.sha256(x).hexdigest()==j['source_xapk_sha256']
with zipfile.ZipFile(io.BytesIO(x)) as z:a=z.read(j['apk_entry'])
assert hashlib.sha256(a).hexdigest()==j['apk_sha256']
with zipfile.ZipFile(io.BytesIO(a)) as z:
 for f in j['fixtures']:
  b=z.read(f['apk_member']);assert hashlib.sha256(b).hexdigest()==f['sha256'];p=Path(f['path']);p.parent.mkdir(parents=True,exist_ok=True)
  if p.exists():assert p.read_bytes()==b
  else:p.write_bytes(b)
print('Verified/restored inert bytes; no target executed.')
