"""Independent byte-reader checks, reusing sealed reader function definitions.
Only definitions are loaded; the old study's driver does not run. No producer
or REA+ parser is imported. Source reader identity is recorded explicitly.
"""
import ast, hashlib, json
from pathlib import Path
OUT=Path(__file__).resolve().parent
reader=OUT.parent/'upstream-mips-recordless-2026-12-06/verify_producer.py'
sha=lambda b:hashlib.sha256(b).hexdigest()
tree=ast.parse(reader.read_text());namespace={}
exec(compile(ast.Module(body=[node for node in tree.body if isinstance(node,ast.FunctionDef)],type_ignores=[]),str(reader),'exec'),namespace)
elf,symbols,attributes=[namespace[k] for k in ['elf','symbols','attributes']]
receipt=OUT/'fixture-oracles.json';r=json.loads(receipt.read_text());scratch=Path(r['binary_directory']);variants=[]
for p in r['producer_variants']:
 original=bytes.fromhex(p['original_object']['hex']);assembled=bytes.fromhex(p['carrier_input_object']['hex'])
 assert sha(original)==p['original_object']['sha256'] and sha(assembled)==p['carrier_input_object']['sha256']
 a,b=elf(original),elf(assembled)
 aa={s['name']:s for s in a['section_headers']};bb={s['name']:s for s in b['section_headers']}
 def payload(data,s):return data[s['offset']:s['offset']+s['size']]
 assert payload(original,aa['.text'])==payload(assembled,bb['.text'])
 assert payload(original,aa['.MIPS.abiflags'])==payload(assembled,bb['.MIPS.abiflags'])
 assert not [s for s in b['section_headers'] if s['type'] in (4,9) and s['size']]
 assert p['flags']==a['e_flags']==b['e_flags'] and p['flags']&0xf000==0x1000
 assert (scratch/(p['id']+'-original.o')).read_bytes()==original
 assert (scratch/(p['id']+'-carrier-input.o')).read_bytes()==assembled
 variants.append({'id':p['id'],'assembled':assembled,'header':b,'symbols':symbols(assembled,b)})
records=[];function_count=0
for f in r['fixtures']:
 data=(scratch/f['filename']).read_bytes();assert data.hex()==f['hex'] and sha(data)==f['sha256']
 facts=elf(data)
 for key in ['elf_class','byte_order','elf_type','machine','identification','e_flags','entry_point','program_headers','section_headers','tables']:assert facts[key]==f[key],(f['id'],key)
 # Match all slices against one compiler object; mutated metadata cannot stand
 # in for code provenance, and partial section tables cannot hide code changes.
 matches=[]
 for v in variants:
  if v['header']['byte_order']!=f['byte_order']:continue
  syms={s['name']:s for s in v['symbols']};valid=True
  for fn in f['functions']:
   s=syms.get(fn['name'])
   if s is None:valid=False;break
   sec=v['header']['section_headers'][s['section_index']]
   code=v['assembled'][sec['offset']+s['value']:sec['offset']+s['value']+s['size']]
   if code.hex()!=fn['hex'] or fn['size']!=s['size']:valid=False;break
   assert data[fn['file_offset']:fn['file_offset']+fn['size']]==code
  if valid:matches.append(v['id'])
 assert matches,f['id'];function_count+=len(f['functions'])
 for source in f['abi_sources']+f['sources']:
  raw=data[source['offset']:source['offset']+source['declared_bytes']]
  assert raw.hex()==source['hex'] and sha(raw)==source['sha256']
  if source in f['abi_sources'] and f['expected_provider_admission']:
   assert any(raw==payload(v['assembled'],next(s for s in v['header']['section_headers'] if s['name']=='.MIPS.abiflags')) for v in variants if v['id'] in matches)
 for source in f['sources']:assert attributes(bytes.fromhex(source['hex']),f['byte_order'])['interpretation']=='complete-A-layout'
 call=f['direct_call'];offset=call['source_address']-0x10000;word=int.from_bytes(data[offset:offset+4],f['byte_order']);delta=word&65535;delta-=65536 if delta&32768 else 0
 assert word>>26==1 and word>>21&31==0 and word>>16&31==17
 assert call['source_address']+4+4*delta==call['target_address']
 assert data[offset+4:offset+8]==bytes(4)
 records.append({'fixture':f['id'],'sha256':f['sha256'],'compiler_code_matches':matches,'function_slices':len(f['functions']),
  'sources':[{**s,'attributes':attributes(bytes.fromhex(s['hex']),f['byte_order'])} for s in f['sources']]})
report={'status':'passed','receipt_sha256':sha(receipt.read_bytes()),'reader_source':{'path':str(reader),'sha256':sha(reader.read_bytes())},'fixtures':len(records),'compiler_variants':len(variants),'function_slices':function_count,'target_executed':False,'records':records}
(OUT/'producer-readback.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({k:v for k,v in report.items() if k!='records'}))
