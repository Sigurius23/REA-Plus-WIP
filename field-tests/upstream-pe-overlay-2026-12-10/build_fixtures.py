"""Authored PE coordinate controls and read-only copies of installed launchers."""
from pathlib import Path
import struct,json,hashlib,subprocess,io,zipfile
O=Path(__file__).resolve().parent;R=O.parents[1];D=R/'rea-local/.cache/pe-overlay-fixtures-2026-12-10';D.mkdir();cases=[]
def pe(name,bits=64,sections=None,tail=b'',security=None,align=512,anomaly=False):
 sections=sections if sections is not None else [(512,512,0x60000020)]
 optsize=240 if bits==64 else 224;table=128+24+optsize;headers=(table+40*len(sections)+511)//512*512
 if sections==[(512,512,0x60000020)]:sections=[(headers,512,0x60000020)]
 end=max([headers]+[p+s for p,s,f in sections if s and (not f&0x80 or f&0x60)])
 data=bytearray(end+len(tail));struct.pack_into('<H',data,0,0x5a4d);struct.pack_into('<I',data,60,128);struct.pack_into('<IHHIIIHH',data,128,0x4550,0x8664 if bits==64 else 0x14c,len(sections),0,0,0,optsize,0x22)
 opt=152;struct.pack_into('<H',data,opt,0x20b if bits==64 else 0x10b);struct.pack_into('<II',data,opt+32,align if align<512 else 4096,align);struct.pack_into('<I',data,opt+60,headers);struct.pack_into('<I',data,opt+(108 if bits==64 else 92),17 if anomaly else 16)
 if security:struct.pack_into('<II',data,opt+(112 if bits==64 else 96)+32,*security)
 for index,(p,s,f) in enumerate(sections):
  at=table+40*index;data[at:at+8]=(f's{index:07d}').encode();struct.pack_into('<IIII',data,at+8,s,4096+4096*index,s,p);struct.pack_into('<I',data,at+36,f)
 data[end:]=tail;path=D/(name+'.exe');path.write_bytes(data);cases.append({'name':name,'path':str(path),'image_end':end,'sections':len(sections),'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest(),'authored':True});return path,data,end,headers
pe('plain32',32);pe('plain64');pe('zip',tail=b'PK\x03\x04'+bytes(range(256))*20);pe('zero-tail',tail=bytes(8192));pe('gzip',tail=b'\x1f\x8b\x08'+bytes(64));pe('elf-tail',tail=b'\x7fELF'+bytes(64));pe('mach-tail',tail=bytes.fromhex('cffaedfe')+bytes(64));pe('pe-tail',tail=b'MZ'+bytes(64));pe('header-only',sections=[],tail=b'HEADER-TAIL')
pe('low-alignment',sections=[(512,512,0x60000020)],tail=b'LOW',align=32);pe('misaligned-pointer',sections=[(513,511,0x60000020)],tail=b'OFFSET');pe('bss',sections=[(0xffffffff,0xffffffff,0x80)],tail=b'BSS');pe('zero-sized',sections=[(0xffffffff,0,0x60000020)],tail=b'ZERO')
for name,offset,size in [('certificate',1032,16),('certificate-only',1024,24),('unaligned',1025,16),('bad-size',1032,9),('outside',4096,16),('in-headers',8,16),('zero-size',1032,0),('straddling',1016,16),('inside-image',512,16)]:
 pe(name,tail=b'BEFORE!!'+bytes(16)+b'AFTER',security=(offset,size))
pe('directory-overcount',tail=b'ANOMALY',anomaly=True)
# Later sections bound image_end even when not returned.
sects=[(0,0,0x80)]*120;sects[-1]=(8192,512,0x60000020);pe('many-sections',sections=sects,tail=b'LAST')
sects=[(0,0,0x80)]*65535;header=(392+len(sects)*40+511)//512*512;sects[-1]=(header+512,512,0x60000020);pe('uint16-sections',sections=sects,tail=b'LAST-65535')
base=bytearray((D/'plain64.exe').read_bytes())
for name,change in [('bad-signature',lambda b:b.__setitem__(slice(128,132),b'NOPE')),('bad-headers',lambda b:struct.pack_into('<I',b,212,1)),('raw-outside',lambda b:struct.pack_into('<I',b,392+20,0xfffffff0)),('short-optional',lambda b:struct.pack_into('<H',b,148,8)),('bad-dir',lambda b:(struct.pack_into('<H',b,148,144),struct.pack_into('<I',b,260,5))),('bad-magic',lambda b:struct.pack_into('<H',b,152,0x107))]:
 b=bytearray(base);change(b);path=D/(name+'.exe');path.write_bytes(b);cases.append({'name':name,'path':str(path),'error':True,'sha256':hashlib.sha256(b).hexdigest(),'bytes':len(b)})
for name,b in [('truncated',b'MZ'),('not-pe',bytes(128))]:
 path=D/(name+'.bin');path.write_bytes(b);cases.append({'name':name,'path':str(path),'error':True,'sha256':hashlib.sha256(b).hexdigest(),'bytes':len(b)})
# File dwords can sum above4 GiB. Keep bytes sparse and local, never commit them.
path=D/'sparse-wide.exe';b=bytearray(base[:512]);struct.pack_into('<I',b,392+20,0xffffff00);struct.pack_into('<I',b,392+16,512);end=0x100000100
with path.open('wb') as f:f.write(b);f.seek(end);f.write(b'WIDE')
cases.append({'name':'sparse-wide','path':str(path),'image_end':end,'bytes':end+4,'sections':1,'authored':True,'sparse':True})
installed=Path('/Users/sigur/anaconda3/lib/python3.10/site-packages/pip/_vendor/distlib');refs=O/'llvm';refs.mkdir()
for original in sorted(installed.glob('*.exe')):
 for appended in [False,True]:
  name='distlib-'+original.stem+('-appended' if appended else '');b=original.read_bytes()+(b'PK\x03\x04'+b'REA-STATIC-ONLY'*3 if appended else b'');path=D/(name+'.exe');path.write_bytes(b)
  llvm=subprocess.run(['/opt/homebrew/opt/llvm/bin/llvm-readobj','--file-headers','--sections',str(path)],capture_output=True,check=True,text=True);(refs/(name+'.txt')).write_text(llvm.stdout)
  cases.append({'name':name,'path':str(path),'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest(),'installed_source':str(original),'installed_sha256':hashlib.sha256(original.read_bytes()).hexdigest(),'authored':False})
(O/'fixtures.json').write_text(json.dumps({'root':str(D),'cases':cases,'target_executed':False},indent=2)+'\n');print(json.dumps({'files':len(cases),'directory':str(D)}))
