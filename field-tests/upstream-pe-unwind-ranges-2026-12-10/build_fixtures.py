"""Authored metadata graphs and inert copies of installed PE launchers."""
from pathlib import Path
import struct,json,hashlib,random,subprocess
O=Path(__file__).resolve().parent;R=O.parents[1];D=R/'rea-local/.cache/pe-unwind-fixtures-2026-12-10';D.mkdir();cases=[]
align=lambda n:(n+511)//512*512
# All records remain original source order; expected graph links are authored independently.
def build(name,n=3,parents=None,order=None,mode=None,rva_base=4096,raw_offset=512,machine=0x8664,bits=64,tail=0,base=0xfedcba9876500000):
 parents=parents if parents is not None else [None]+list(range(n-1));order=order if order is not None else list(range(n));xat=align(n*12+16);codeat=xat+n*16+256;rawsize=align(codeat+n*16+32);body=bytearray(rawsize);rows=[];index_of={logical:index for index,logical in enumerate(order)}
 for i in range(n):rows.append((rva_base+codeat+i*16,rva_base+codeat+i*16+8,rva_base+xat+i*16))
 if mode in ['duplicate','duplicate-indirect']:rows[1]=rows[0]
 for logical in range(n):
  at=xat+logical*16;parent=parents[logical]
  if parent is None:body[at]=1
  else:
   body[at]=33;descriptor=rows[parent] if isinstance(parent,int) else parent;struct.pack_into('<III',body,at+4,*descriptor)
 if mode=='unknown-version':body[xat+16]=3
 if mode=='unknown-flags':body[xat+16]=65
 if mode=='conflict-flags':body[xat+16]=41
 if mode=='unaligned':rows[1]=(rows[1][0],rows[1][1],rva_base+xat+18)
 if mode=='unmapped':rows[1]=(rows[1][0],rows[1][1],0x70000000)
 if mode in ['indirect','duplicate-indirect']:
  target=1 if mode=='duplicate-indirect' else 0;logical=n-1;rows[logical]=(rows[logical][0],rows[logical][1],rva_base+index_of[target]*12+1)
 if mode=='empty':rows[0]=(rows[0][0],rows[0][0],rows[0][2])
 if mode=='overlap':rows[1]=(rows[0][0]+1,rows[0][1]+1,rows[1][2])
 if mode=='codes-tail':body[xat+16+2]=255
 if mode=='version2':body[xat]=2
 for index,logical in enumerate(order):struct.pack_into('<III',body,index*12,*rows[logical])
 header=bytearray(512);struct.pack_into('<H',header,0,0x5a4d);struct.pack_into('<I',header,60,128);optsize=240 if bits==64 else 224;table=152+optsize
 struct.pack_into('<IHHIIIHH',header,128,0x4550,machine,1,0,0,0,optsize,0x22);struct.pack_into('<H',header,152,0x20b if bits==64 else 0x10b)
 if bits==64:struct.pack_into('<Q',header,176,base)
 else:struct.pack_into('<I',header,180,base&0xffffffff)
 struct.pack_into('<II',header,184,4096,512);struct.pack_into('<I',header,212,512);struct.pack_into('<I',header,152+(108 if bits==64 else 92),16)
 dirs=152+(112 if bits==64 else 96);directory_rva=rva_base;directory_size=n*12+tail
 if mode=='absent':directory_rva=directory_size=0
 if mode=='no-slot':struct.pack_into('<I',header,152+(108 if bits==64 else 92),3)
 if mode=='zero-rva':directory_rva=0
 if mode=='zero-size':directory_size=0
 if mode=='directory-outside':directory_rva=rva_base+rawsize-6;directory_size=12
 struct.pack_into('<II',header,dirs+24,directory_rva,directory_size)
 header[table:table+8]=b'.data\0\0\0';struct.pack_into('<IIII',header,table+8,rawsize,rva_base,rawsize,raw_offset);struct.pack_into('<I',header,table+36,0x40000040)
 if mode=='zero-fill':struct.pack_into('<I',header,table+16,xat+2)
 if mode in ['directory-alias','xdata-alias']:
  struct.pack_into('<H',header,134,2);header[table+40:table+80]=header[table:table+40]
  if mode=='xdata-alias':struct.pack_into('<IIII',header,table+48,16,rva_base+xat,16,raw_offset+xat)
 if mode=='codes-tail':struct.pack_into('<I',header,table+16,xat+16+4)
 path=D/(name+'.exe')
 with path.open('wb') as f:f.write(header);f.seek(raw_offset);f.write(body)
 case={'name':name,'path':str(path),'bytes':path.stat().st_size,'count':n,'parents':parents,'order':order,'rows':rows,'xdata_offset':raw_offset+xat,'directory_offset':raw_offset,'directory_rva':directory_rva,'directory_size':directory_size,'image_base':hex(base if bits==64 else base&0xffffffff),'mode':mode,'authored':True}
 if raw_offset>0xffff0000:case['sparse']=True
 else:case['sha256']=hashlib.sha256(path.read_bytes()).hexdigest()
 if mode in ['zero-rva','zero-size','directory-outside','directory-alias']:case['error']=True
 cases.append(case);return path
build('primary',n=1);build('chain-65',n=65);build('chain-65536',n=65536)
build('cycle',n=2,parents=[1,0]);build('cycle-tail',n=4,parents=[1,0,1,2]);build('missing',parents=[None,(0x70000000,0x70000008,0x71000000),1])
# A begin match with an otherwise different descriptor is not a missing parent.
xat=align(3*12+16);codeat=xat+3*16+256;begin=4096+codeat
build('mismatch',parents=[None,(begin,begin+9,4096+xat),1])
for mode in ['unknown-version','unknown-flags','conflict-flags','unaligned','unmapped','empty','overlap','zero-fill','codes-tail','version2','xdata-alias','directory-alias','absent','no-slot','zero-rva','zero-size','directory-outside']:
 build(mode,mode=mode)
build('indirect',mode='indirect');build('duplicate',parents=[None,None,0],mode='duplicate');build('duplicate-indirect',parents=[None,None,0],mode='duplicate-indirect');build('high-rva',mode='indirect',rva_base=0x80000000);build('trailing',tail=5);build('short-directory',n=0,tail=5)
rng=random.Random(92173);n=1024;parents=[None if i%7==0 else rng.randrange(i) for i in range(n)];order=list(range(n));rng.shuffle(order);build('shuffled-forest',n=n,parents=parents,order=order)
build('arm64-declared',machine=0xaa64);build('pe32-absent',machine=0x14c,bits=32,mode='absent');build('x64-pe32-invalid',bits=32);cases[-1]['error']=True
build('sparse-wide',n=64,raw_offset=0xffffff00)
# Existing local launchers supply real compiler/linker metadata; never execute them.
refs=O/'llvm';refs.mkdir()
for original in sorted(Path('/Users/sigur/anaconda3/lib/python3.10/site-packages/pip/_vendor/distlib').glob('*.exe')):
 name='distlib-'+original.stem;path=D/(name+'.exe');b=original.read_bytes();path.write_bytes(b)
 result=subprocess.run(['/opt/homebrew/opt/llvm/bin/llvm-readobj','--file-headers','--sections','--unwind',str(path)],capture_output=True,check=True,text=True);(refs/(name+'.txt')).write_text(result.stdout)
 cases.append({'name':name,'path':str(path),'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest(),'installed_source':str(original),'installed_sha256':hashlib.sha256(b).hexdigest(),'authored':False})
(O/'fixtures.json').write_text(json.dumps({'root':str(D),'cases':cases,'target_executed':False},indent=2)+'\n');print({'files':len(cases),'directory':str(D)})
