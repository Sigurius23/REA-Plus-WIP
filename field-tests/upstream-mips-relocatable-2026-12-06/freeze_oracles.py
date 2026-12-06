"""Freeze independently read-back facts only after an explicit root review.

Pass the exact draft digest reviewed by the coordinating root agent. This script
never edits the draft or replaces an existing frozen receipt.
"""
from pathlib import Path
import argparse
import hashlib
import json

OUT = Path(__file__).resolve().parent
parser = argparse.ArgumentParser()
parser.add_argument('--reviewed-draft-sha256', required=True)
args = parser.parse_args()
source = OUT / 'fixture-oracles-draft.json'
destination = OUT / 'fixture-oracles.json'
assert not destination.exists()
source_sha = hashlib.sha256(source.read_bytes()).hexdigest()
assert args.reviewed_draft_sha256 == source_sha
receipt = json.loads(source.read_text())
readback = json.loads((OUT / 'producer-readback.json').read_text())
assert receipt['status'] == 'draft-awaiting-root-review'
assert readback['status'] == 'passed' and readback['receipt_sha256'] == source_sha
assert all(isinstance(row['expected_provider_admission'], bool) for row in receipt['fixtures'])
receipt['status'] = 'frozen-independent-source-facts'
receipt['source_receipt'] = {'path': source.name, 'sha256': source_sha,
                           'review': 'Root agent reviewed this exact draft before freezing.',
                           'policy_expectations_are_separate_from_source_facts': True}
destination.write_text(json.dumps(receipt, indent=2) + '\n')
print(json.dumps({'receipt': str(destination), 'sha256': hashlib.sha256(destination.read_bytes()).hexdigest(),
                  'fixtures': len(receipt['fixtures']), 'binary_directory': receipt['binary_directory']}))
