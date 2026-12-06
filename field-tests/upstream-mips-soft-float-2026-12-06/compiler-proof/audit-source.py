"""Independently compare private compiler transformation with stock XML semantics."""
import copy,hashlib,json,re,xml.etree.ElementTree as ET
from pathlib import Path
out=Path(__file__).resolve().parent
root=out.parents[2]
pkg=root/'rea-local'
install=Path('/opt/homebrew/Cellar/ghidra/12.1.4/libexec')
module=pkg/'src/ghidra/GhidraMipsSoftFloat.ts'
text=module.read_text()
recipe=text.split('const COMPILER_REMOVALS = [',1)[1].split('] as const;',1)[0]
removals=re.findall(r'offsets: \{ little: (\d+), big: (\d+) \},\s*bytes: (\d+),\s*sha256: "([0-9a-f]{64})"',recipe)
assert len(removals)==4
sha=lambda x:hashlib.sha256(x).hexdigest()
def semantic(node):
 return (node.tag,dict(node.attrib),(node.text or '').strip(),[semantic(child) for child in node])
report={'status':'passed','scope':'Independent stock/private XML semantic comparison; no Ghidra runtime claim','sources':[],'transforms':{}}
for n in ['mips.ldefs','mips32.pspec','mips.dwarf','mips32le.sla','mips32be.sla','mips32le.cspec','mips32be.cspec']:
 p=install/'Ghidra/Processors/MIPS/data/languages'/n;b=p.read_bytes();report['sources'].append({'path':str(p),'bytes':len(b),'sha256':sha(b)})
for order,suffix,index in [('little','le',0),('big','be',1)]:
 stock=(install/'Ghidra/Processors/MIPS/data/languages'/f'mips32{suffix}.cspec').read_bytes()
 retained=[];start=0
 for row in removals:
  offset=int(row[index]);size=int(row[2]);assert sha(stock[offset:offset+size])==row[3]
  retained.append(stock[start:offset]);start=offset+size
 retained.append(stock[start:]);generated=b''.join(retained)
 expected=ET.fromstring(stock)
 removed=[]
 for container in expected.findall('./default_proto/prototype/input')+expected.findall('./default_proto/prototype/output'):
  for child in list(container):
   if (child.tag=='pentry' and child.get('metatype')=='float') or (child.tag=='rule' and child.find('./datatype[@name="float"]') is not None):
    removed.append({'tag':child.tag,'attributes':child.attrib,'xml':ET.tostring(child,encoding='unicode')});container.remove(child)
 assert len(removed)==8 # three pentries + five float-only rules
 assert semantic(expected)==semantic(ET.fromstring(generated))
 target=out/f'independent-private-mips32{suffix}.cspec';target.write_bytes(generated)
 report['transforms'][order]={'generated_bytes':len(generated),'generated_sha256':sha(generated),'removed':removed,'all_other_xml_semantics_preserved':True,'floating_only_rules_remaining':False}
for p in [module,pkg/'.cache/upstream-integration-2026-11-24/bridge/ghidra/ReaGhidraMipsSoftFloat.java']:
 b=p.read_bytes();report['sources'].append({'path':str(p),'bytes':len(b),'sha256':sha(b)})
with __import__('zipfile').ZipFile(install/'Ghidra/Framework/SoftwareModeling/lib/SoftwareModeling-src.zip') as archive:
 for n in ['ghidra/program/model/lang/PrototypeModel.java','ghidra/program/model/lang/PrototypePieces.java','ghidra/program/model/lang/ParameterPieces.java','ghidra/program/model/listing/VariableStorage.java','ghidra/program/model/lang/protorules/VarargsFilter.java']:
  b=archive.read(n);report['sources'].append({'archive':str(archive.filename),'member':n,'bytes':len(b),'sha256':sha(b)})
(out/'source-audit.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps({'status':'passed','byte_orders':['little','big'],'all_other_xml_semantics_preserved':True}))
