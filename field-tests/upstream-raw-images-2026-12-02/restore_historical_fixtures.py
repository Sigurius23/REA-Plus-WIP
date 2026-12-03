"""Restore absent owned scratch fixtures byte-exact from immutable textual receipts."""
from pathlib import Path
import hashlib,json
O=Path(__file__).resolve().parent;R=O.parents[1];records=[]
for study in ['upstream-uf2-dfuse-2026-11-25','upstream-uimage-fit-esp-2026-11-25','upstream-esp-flash-2026-11-26','upstream-android-firmware-2026-11-26','upstream-ota-reconstruction-2026-11-26']:
 for row in json.loads((R/'field-tests'/study/'fixture-receipt.json').read_text())['files']:
  p=Path(row['path']);b=bytes.fromhex(row['hex']);assert len(b)==row['bytes'];assert hashlib.sha256(b).hexdigest()==row['sha256']
  restored=not p.exists()
  if restored:
   assert p.is_absolute() and ('rea-' in str(p.parent)) and (str(p).startswith('/private/tmp/') or str(p).startswith('/var/folders/'))
   p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(b)
  assert p.read_bytes()==b
  records.append({'study':study,'path':str(p),'sha256':row['sha256'],'restored':restored})
(O/'historical-fixture-restoration.json').write_text(json.dumps({'records':records},indent=2)+'\n')
print(json.dumps({'fixtures':len(records),'restored':sum(r['restored'] for r in records)}))
