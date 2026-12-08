"""Compile owned functions, then independently apply only EH PC32 relocations.
No code is executed; the relocated files are declaration carriers, not full linked programs.
"""
from pathlib import Path
import hashlib,json,struct,tempfile,subprocess
O=Path(__file__).resolve().parent;D=Path(tempfile.mkdtemp(prefix='rea-elf-unwind-clang-',dir='/private/tmp'));LLVM=Path('/opt/homebrew/opt/llvm/bin');sha=lambda b:hashlib.sha256(b).hexdigest();source='__attribute__((noinline)) long alpha(long x) { volatile long y=x+7; return y*3; }\n__attribute__((noinline)) long beta(long x) { return alpha(x)-2; }\n';(D/'functions.c').write_text(source);fixtures=[];cases=[]
for bits,target in [(32,'i386-linux-gnu'),(64,'x86_64-linux-gnu')]:
 p=D/('functions-'+str(bits)+'.o');argv=[str(LLVM/'clang'),'--target='+target,'-O1','-g0','-fno-omit-frame-pointer','-fasynchronous-unwind-tables','-c',str(D/'functions.c'),'-o',str(p)];r=subprocess.run(argv,capture_output=True,text=True);assert r.returncode==0,(argv,r.stderr);original=p.read_bytes();b=bytearray(original);wide=bits==64;u=lambda fmt,at:struct.unpack_from('<'+fmt,b,at);shoff=u('Q'if wide else'I',40 if wide else 32)[0];shwidth=u('H',58 if wide else 46)[0];shnum=u('H',60 if wide else 48)[0];stridx=u('H',62 if wide else 50)[0];sections=[]
 for index in range(shnum):
  x=u('IIQQQQIIQQ'if wide else'IIIIIIIIII',shoff+index*shwidth);sections.append(dict(index=index,nameoff=x[0],type=x[1],flags=x[2],address=x[3],offset=x[4],size=x[5],link=x[6],info=x[7],entsize=x[9]))
 strings=sections[stridx];names=bytes(b[strings['offset']:strings['offset']+strings['size']])
 for s in sections:s['name']=names[s['nameoff']:].split(b'\0')[0].decode()
 byname={s['name']:s for s in sections};text=byname['.text'];frame=byname['.eh_frame'];addresses={text['index']:0x400000,frame['index']:0x401000};symtab=byname['.symtab'];width=24 if wide else 16;symbols=[]
 for index in range(symtab['size']//width):
  at=symtab['offset']+index*width
  if wide:name,info,other,owner,value,size=u('IBBHQQ',at)
  else:name,value,size,info,other,owner=u('IIIBBH',at)
  symbols.append(dict(index=index,at=at,nameoff=name,type=info&15,owner=owner,value=value,size=size))
 patches=[]
 for rel in sections:
  if rel['type']not in[4,9]or rel['info']!=frame['index']:continue
  step=24 if wide else 8
  for at in range(rel['offset'],rel['offset']+rel['size'],step):
   if wide:offset,info,addend=u('QQq',at);symindex=info>>32;kind=info&0xffffffff
   else:offset,info=u('II',at);symindex=info>>8;kind=info&255;addend=u('i',frame['offset']+offset)[0]
   assert kind==2;symbol=symbols[symindex];assert symbol['owner']in addresses;S=addresses[symbol['owner']]+symbol['value'];P=0x401000+offset;value=S+addend-P;assert -(1<<31)<=value<(1<<31);struct.pack_into('<i',b,frame['offset']+offset,value);patches.append(dict(file_offset=frame['offset']+offset,type='R_X86_64_PC32'if wide else'R_386_PC32',symbol_value=S,addend=addend,place=P,stored_signed_decimal=str(value)))
  struct.pack_into('<Q'if wide else'I',b,shoff+rel['index']*shwidth+(32 if wide else 20),0)
 for index,address in addresses.items():struct.pack_into('<Q'if wide else'I',b,shoff+index*shwidth+(16 if wide else 12),address)
 for s in symbols:
  if s['owner']in addresses:struct.pack_into('<Q'if wide else'I',b,s['at']+(8 if wide else 4),addresses[s['owner']]+s['value'])
 struct.pack_into('<H',b,16,2);struct.pack_into('<Q'if wide else'I',b,24,0x400000);q=D/('functions-'+str(bits)+'-relocated.elf');q.write_bytes(b)
 strtab=sections[symtab['link']];sb=original[strtab['offset']:strtab['offset']+strtab['size']];expected=[{'name':sb[s['nameoff']:].split(b'\0')[0].decode(),'start':hex(addresses[s['owner']]+s['value']),'size':str(s['size']),'end':hex(addresses[s['owner']]+s['value']+s['size'])}for s in symbols if s['type']==2 and s['owner']in addresses]
 for label,path,data,policy in [(str(bits)+'-clang-object',p,original,{'partial':True,'unapplied_relocations':True}),(str(bits)+'-clang-relocated',q,bytes(b),{'producer_ranges':expected})]:
  llvm=subprocess.run([str(LLVM/'llvm-dwarfdump'),'--eh-frame',str(path)],capture_output=True,text=True);assert llvm.returncode==0;fixtures.append({'id':label,'path':str(path),'bytes':len(data),'sha256':sha(data),'hex':data.hex(),'origin':'Clang source object'if path==p else'Clang EH records in independently relocated inert carrier','source':source,'compile_argv':argv,'compile_stdout':r.stdout,'compile_stderr':r.stderr,'relocations':patches if path==q else[],'expected_function_symbols':expected,'llvm_dwarfdump':{'exit_code':llvm.returncode,'stdout':llvm.stdout,'stderr':llvm.stderr}});cases.append({'id':label,'fixture':label,'input':{'path':str(path)},'expected_success':True,'policy':policy})
r={'version':1,'target_executed':False,'product_imported':False,'producer':'Installed LLVM 23.1.6 Clang, then independent Python PC32 relocation arithmetic; no linker/runtime claim','fixtures':fixtures,'cases':cases};f=O/'producer-oracles.json';assert not f.exists();f.write_text(json.dumps(r,indent=2)+'\n');print(json.dumps({'fixtures':len(fixtures),'sha256':sha(f.read_bytes()),'scratch':str(D)}))
