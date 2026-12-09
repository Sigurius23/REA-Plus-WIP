"""Installed compiler/linker and LLVM observations, never execute a fixture."""
from pathlib import Path
import hashlib,json,re,subprocess
O=Path(__file__).resolve().parent;R=O.parents[1];C=R/'rea-local/.cache/macho-function-starts-compiler-2026-12-09';source=R/'rea-local/tests/conformance/apple/macho-function-starts.S';rows=[]
for arch in ['arm64','x86_64']:
 p=C/(arch+'.dylib');listing=subprocess.check_output(['/opt/homebrew/opt/llvm/bin/llvm-objdump','--macho','--function-starts','--data-in-code',str(p)],text=True);symbols=subprocess.check_output(['/usr/bin/nm','-n',str(p)],text=True)
 (O/(arch+'.llvm.txt')).write_text(listing);(O/(arch+'.nm.txt')).write_text(symbols)
 starts=[hex(int(line,16)) for line in listing.splitlines() if re.fullmatch(r'[0-9a-f]{16}',line)]
 data=[{'offset':int(m[1],16),'length':int(m[2]),'kind':m[3]} for line in listing.splitlines() if (m:=re.fullmatch(r'(0x[0-9a-f]+)\s+(\d+)\s+(\S+)',line))]
 expected=[hex(int(line.split()[0],16)) for line in symbols.splitlines() if line.endswith(' _rea_macho_entry') or line.endswith(' _rea_macho_second')]
 assert starts==expected and len(starts)==2 and len(data)==1
 rows.append({'id':'compiler-'+arch,'input':{'path':str(p)},'success':True,'expected':{'status':'complete','starts':starts,'llvm_data':data},'sha256':hashlib.sha256(p.read_bytes()).hexdigest()})
for arch in ['arm64','x86_64']:
 p=C/(arch+'.o');listing=subprocess.check_output(['/opt/homebrew/opt/llvm/bin/llvm-objdump','--macho','--function-starts','--data-in-code',str(p)],text=True);(O/(arch+'-object.llvm.txt')).write_text(listing)
 data=[{'offset':int(m[1],16),'length':int(m[2]),'kind':m[3]} for line in listing.splitlines() if (m:=re.fullmatch(r'(0x[0-9a-f]+)\s+(\d+)\s+(\S+)',line))];assert len(data)==1
 rows.append({'id':'compiler-object-'+arch,'input':{'path':str(p)},'success':True,'expected':{'status':'complete','starts':[],'llvm_data':data},'sha256':hashlib.sha256(p.read_bytes()).hexdigest()})
fat=C/'universal.dylib'
if not fat.exists():subprocess.run(['/usr/bin/lipo','-create',str(C/'arm64.dylib'),str(C/'x86_64.dylib'),'-output',str(fat)],check=True)
rows.append({'id':'compiler-universal-arm64','input':{'path':str(fat),'architecture':'arm64'},'success':True,'expected':rows[0]['expected'],'sha256':hashlib.sha256(fat.read_bytes()).hexdigest()})
report={'source_sha256':hashlib.sha256(source.read_bytes()).hexdigest(),'compiler':subprocess.check_output(['/usr/bin/xcrun','clang','--version'],text=True),'llvm':subprocess.check_output(['/opt/homebrew/opt/llvm/bin/llvm-objdump','--version'],text=True),'cases':rows,'target_executed':False};(O/'compiler-oracles.json').write_text(json.dumps(report,indent=2)+'\n');print(json.dumps({'compiler_cases':len(rows),'starts':4,'data_entries':2}))
