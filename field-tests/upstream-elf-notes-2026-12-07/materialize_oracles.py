"""Recreate frozen bytes at new owned paths, recording path-only provenance."""
import hashlib,json,tempfile
from pathlib import Path
OUT=Path(__file__).resolve().parent
receipt=OUT/'fixture-oracles.json';raw=receipt.read_bytes()
assert hashlib.sha256(raw).hexdigest()=='4a459e78a68ac74c118fa64c137ba119bb834a2efc47f3464062e083354e2579'
oracle=json.loads(raw);directory=Path(tempfile.mkdtemp(prefix='rea-elf-note-rematerialized-'));records=[]
for fixture in oracle['fixtures']:
 data=bytes.fromhex(fixture['hex']);assert len(data)==fixture['bytes'] and hashlib.sha256(data).hexdigest()==fixture['sha256']
 path=directory/fixture['filename'];path.write_bytes(data)
 records.append({'fixture':fixture['id'],'original_path':fixture['path'],'materialized_path':str(path),'bytes':len(data),'sha256':fixture['sha256']})
index=1
while (OUT/f'path-remap-{index:02}.json').exists():index+=1
destination=OUT/f'path-remap-{index:02}.json'
destination.write_text(json.dumps({'receipt_sha256':hashlib.sha256(raw).hexdigest(),'binary_directory':str(directory),'records':records,'target_executed':False},indent=2)+'\n')
print(json.dumps({'binary_directory':str(directory),'path_remap':str(destination),'files':len(records)}))
