"""Read back the immutable oracle receipt and actual inert files; no REA imports."""
from pathlib import Path
import hashlib,json
OUT=Path(__file__).resolve().parent
receipt=OUT/'fixture-oracles.json'
j=json.loads(receipt.read_text())
sha=lambda b:hashlib.sha256(b).hexdigest()
files={f['id']:f for f in j['fixtures']}
function_slices=0
for fixture in files.values():
 data=Path(j['binary_directory'],fixture['filename']).read_bytes()
 assert len(data)==fixture['bytes'] and sha(data)==fixture['sha256']
 assert data.hex()==fixture['hex']
 for function in fixture['functions']:
  start=function['file_offset'];end=start+function['size']
  assert data[start:end].hex()==function['hex']
  assert sum(function['instruction_sizes'])==function['size']
  assert len(function['instruction_sizes'])==function['instruction_count']
  function_slices+=1
 if fixture['id'].startswith('rv32-attrs-'):
  assert fixture['text_hex']==files['rv32-soft']['text_hex']
  assert data[fixture['text_file_offset']:fixture['text_file_offset']+fixture['text_bytes']].hex()==fixture['text_hex']
  for source in fixture['source_oracle']['sources']:
   assert sha(bytes.fromhex(source['hex']))==source['sha256']
   assert source['complete']==(source['available_bytes']==source['declared_bytes'])
optional=files['rv32-attrs-unknown-optional']['source_oracle']['sources'][0]['attributes']
attrs=optional['vendors'][0]['subsections'][0]['attributes']
assert next(a for a in attrs if a['tag']=='64')['value']=='9007199254740993'
assert next(a for a in attrs if a['tag']=='65')['value_hex']=='ff806f7061717565'
wide=files['rv32-attrs-wide-optional']['source_oracle']['sources'][0]['attributes']['vendors'][0]['subsections'][0]['attributes']
assert next(a for a in wide if a['tag']=='192')['value']==str((1<<100)+9)
assert next(a for a in wide if a['tag']==str((1<<140)+65))['value_hex']==b'future'.hex()
identical=files['rv32-attrs-duplicate-identical']['source_oracle']['sources'][0]['attributes']['vendors'][0]['subsections'][0]['attributes']
assert [a['tag'] for a in identical]==['4','5','5','4']
for ident,aliased in [('rv32-attrs-program-alias',True),('rv32-attrs-sections-identical',False)]:
 sources=files[ident]['source_oracle']['sources'];assert len(sources)==2
 assert sources[0]['sha256']==sources[1]['sha256']
 assert (sources[0]['offset']==sources[1]['offset'])==aliased
for ident,entries in [('rv32-attrs-partial-table',2),('rv32-attrs-partial-after-attributes',3)]:
 table=next(t for t in files[ident]['source_oracle']['tables'] if t['kind']=='section')
 assert table['coverage']=='partial' and table['available_complete_entries']==entries and table['declared_entries']==6
report={'status':'passed','receipt_sha256':sha(receipt.read_bytes()),'fixture_files':len(files),
 'binary_bytes':sum(f['bytes'] for f in files.values()),'function_slice_readbacks':function_slices,
 'unknown_integer_and_string_bytes_preserved':True,'duplicates_and_alias_origins_preserved':True,
 'partial_table_coverage_is_not_absence':True,'target_executed':False,'provider_invoked':False,
 'scope':'Independent byte/compiler producer readback only; not a REA+ parser/provider qualification.'}
(OUT/'producer-readback.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps(report))
