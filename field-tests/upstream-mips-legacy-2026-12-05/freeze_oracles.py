"""Freeze independently read-back source facts; never rewrite a frozen receipt."""
from pathlib import Path
import hashlib,json
OUT=Path(__file__).resolve().parent
source=OUT/'fixture-oracles-draft.json';destination=OUT/'fixture-oracles.json';assert not destination.exists()
receipt=json.loads(source.read_text());readback=json.loads((OUT/'producer-readback.json').read_text());source_sha=hashlib.sha256(source.read_bytes()).hexdigest()
assert readback['status']=='passed' and readback['receipt_sha256']==source_sha
assert len(receipt['fixtures'])==63 and all(isinstance(row['expected_provider_admission'],bool) for row in receipt['fixtures'])
receipt['status']='frozen-independent-source-facts'
receipt['source_receipt']={'path':source.name,'sha256':source_sha,'policy_expectations_are_separate_from_source_facts':True}
destination.write_text(json.dumps(receipt,indent=2)+'\n')
print(json.dumps({'receipt':str(destination),'sha256':hashlib.sha256(destination.read_bytes()).hexdigest(),'fixtures':len(receipt['fixtures']),'binary_directory':receipt['binary_directory']}))
