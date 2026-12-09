from pathlib import Path
import hashlib,json
O=Path(__file__).resolve().parent
j=json.loads((O/'oracles.json').read_text())
for f in j['fixtures']:
 b=bytes.fromhex(f['hex']);assert len(b)==f['bytes'] and hashlib.sha256(b).hexdigest()==f['sha256']
 p=Path(f['path']);p.parent.mkdir(parents=True,exist_ok=True)
 if p.exists():assert p.read_bytes()==b
 else:p.write_bytes(b)
print({'verified_or_restored':len(j['fixtures']),'target_executed':False})
