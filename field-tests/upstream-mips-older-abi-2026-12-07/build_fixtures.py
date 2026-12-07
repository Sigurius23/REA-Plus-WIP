"""Independent older explicit-ABI compiler/carrier controls; no REA+ imports.

Reuses the sealed recordless study's carrier writer/readers, with the original
modern ABI bytes and explicit o32 field retained. These are authored ET_EXEC
carriers, not linked programs. No target code is executed or instruction patched.
"""
import hashlib, importlib.util, json, struct, tempfile
from pathlib import Path
OUT = Path(__file__).resolve().parent
PRIOR = OUT.parent / 'upstream-mips-recordless-2026-12-06/build_fixtures.py'
spec = importlib.util.spec_from_file_location('older_carrier_support', PRIOR)
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
m.OUT = OUT
m.FUNCTIONS.update({
 'add_double': 'Source double addition; native instruction/ABI observations remain separate from complete prototype recovery.',
 'choose_double': 'Source integer conditional selection of two doubles.',
 'store_double': 'Source stores double value through first pointer argument.'})
scratch = Path(tempfile.mkdtemp(prefix='rea-mips-older-abi-oracles-'))
fixtures = []; producers = []; objects = {}
for endian in ['little', 'big']:
 for march, fp in [('mips1','mfp32'), ('mips32','mfp32'), ('mips32','mfpxx')]:
  obj, producer = m.compile_variant(scratch, endian, march, fp)
  objects[(endian,march,fp)] = obj; producers.append(producer)

def add(ident, obj, data, accepted, note):
 path = scratch / (ident+'.elf'); path.write_bytes(data)
 facts = m.elf_facts(data); functions, call = m.function_facts(obj)
 for fn in functions:
  assert data[fn['file_offset']:fn['file_offset']+fn['size']].hex()==fn['hex']
 fixtures.append({'id':ident,'filename':path.name,'bytes':len(data),
  'sha256':m.sha(data),'hex':data.hex(),'expected_provider_admission':accepted,
  'policy_note':note,**facts,'functions':functions,'direct_call':call,
  'llvm_readelf':m.run([m.LLVM/'llvm-readelf','-h','-S','-s','-r','-A',path],require=accepted),
  'llvm_objdump':m.run([m.LLVM/'llvm-objdump','-d','--no-show-raw-insn',path],require=accepted)})

for key,obj in objects.items():
 ident='-'.join(key); add(ident,obj,m.wrap(obj),True,
  'Original explicit-o32 compiler flags and modern ABI record retained; whole code copied unchanged into authored relocation-free ET_EXEC carrier.')
for endian in ['little','big']:
 obj=objects[(endian,'mips32','mfpxx')]
 add(endian+'-mips32-gnu-fpxx',obj,m.wrap(obj,m.gnu(obj['order'],[m.integer(4,5)])),True,
  'Authored matching GNU FPXX declaration; compiler ABI record and code unchanged.')
obj=objects[('little','mips1','mfp32')]
add('little-mips1-noreorder-zero',obj,m.wrap(obj,flags=obj['flags']&~1),True,
 'Only authored omission of NOREORDER declaration; no instruction changes.')
obj=objects[('little','mips32','mfp32')];base=m.wrap(obj);order=obj['order']
for name,extra in [('pic',2),('cpic',4),('abi-on32',0x40),('32bitmode',0x100),('fp64',0x200),('nan2008',0x400),('mips16',0x04000000),('unknown-low',0x80)]:
 add('refuse-'+name,obj,m.wrap(obj,flags=obj['flags']|extra),False,'Authored incompatible/unqualified header flag; code unchanged.')
for name,offset,value in [('osabi',7,3),('abi-version',8,1)]:
 data=bytearray(base);data[offset]=value;add('refuse-'+name,obj,bytes(data),False,'Authored identification declaration; no code changes.')
for name,kind in [('rel',1),('shared',3)]:
 add('refuse-'+name,obj,m.wrap(obj,elf_type=kind),False,'Authored ELF type outside older modern-record ET_EXEC scope; not a linked shared object.')
for name,field,value in [('version',0,1),('isa-level',2,1),('isa-revision',3,2),('fp-soft',7,3),('fp-unknown',7,0),('gpr64',4,2)]:
 data=bytearray(base)
 for abi in m.elf_facts(base)['abi_sources']:
  if field==0:struct.pack_into(order+'H',data,abi['offset'],value)
  else:data[abi['offset']+field]=value
 add('refuse-'+name,obj,bytes(data),False,'Authored conflicting/unsupported modern ABI record; PT/SHT aliases agree and code unchanged.')
obj=objects[('little','mips1','mfp32')];data=bytearray(m.wrap(obj))
for abi in m.elf_facts(data)['abi_sources']:data[abi['offset']+7]=5
add('refuse-mips1-fpxx',obj,bytes(data),False,'FPXX requires at least MIPS II; only record changed, not a compiler-generated FPXX MIPS-I sample.')
obj=objects[('little','mips32','mfp32')]
add('refuse-gnu-conflict',obj,m.wrap(obj,m.gnu(order,[m.integer(4,3)])),False,'Authored GNU soft-float conflicts with original double ABI record.')
base=m.wrap(obj);tables=m.elf_facts(base)['tables'];cut=tables[0]['offset']+2*40+17
add('refuse-partial-section-table',obj,base[:cut],False,'Unexamined section declarations cannot establish absent conflicts.')
assert len({f['id'] for f in fixtures})==len(fixtures)
receipt={'version':1,'status':'independent-source-facts','binary_directory':str(scratch),
 'target_executed':False,'provider_invoked':False,'source_linked_executables':False,
 'code_bytes_patched':False,'shared_toolchain':{'gnu_mips_assembler_found':False,'gnu_mips_linker_found':False,'llvm_lld_found':False,'tools_installed':False},
 'carrier_support':{'path':str(PRIOR.relative_to(OUT.parent)),'sha256':m.sha(PRIOR.read_bytes())},
 'sources':[{'path':p.name,'sha256':m.sha(p.read_bytes()),'utf8':p.read_text()} for p in [OUT/'controls.c',OUT/'caller.S',OUT/'build_fixtures.py']],
 'producer_variants':producers,'fixtures':fixtures,
 'claim_limits':['Authored carriers preserve compiled code and modern ABI records; they do not prove source linking or a kernel/dynamic-loader layout.','All execution, device, original compiler, complete prototype and hardware conformance claims remain outside this study.','GNU matching/conflicting declarations and all negative mutations are explicitly authored.']}
dest=OUT/'fixture-oracles.json';assert not dest.exists();dest.write_text(json.dumps(receipt,indent=2)+'\n')
print(json.dumps({'fixtures':len(fixtures),'accepted':sum(f['expected_provider_admission'] for f in fixtures),'sha256':m.sha(dest.read_bytes()),'binary_directory':str(scratch)}))
