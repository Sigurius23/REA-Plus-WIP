"""Independent authored Mach-O carriers and sparse FAT64 source; no product imports."""
from pathlib import Path
import hashlib,json,struct
O=Path(__file__).resolve().parent;R=O.parents[1];C=R/'rea-local/.cache/macho-function-starts-fixtures-2026-12-09';C.mkdir(exist_ok=True)
def sha(path):
 h=hashlib.sha256()
 with path.open('rb') as f:
  for b in iter(lambda:f.read(1024*1024),b''):h.update(b)
 return h.hexdigest()
def uleb(n):
 a=[]
 while True:
  b=n&127;n>>=7;a.append(b|(128 if n else 0))
  if not n:return bytes(a)
def thin(bits=64,little=True,cpu=None,base=None,raw=None,data=None,duplicates=False,mis_size=16,textname='__TEXT',textoff=0):
 e='<' if little else '>';wide=bits==64;cpu=cpu if cpu is not None else (0x1000007 if wide else 7);base=base if base is not None else (0x100000000 if wide else 0x1000)
 pack=lambda fmt,*v:struct.pack(e+fmt,*v)
 def nm(s):return s.encode('latin1').ljust(16,b'\0')
 def seg(n,vaddr,vsize,off,sz,section=False):
  ss=nm('__text')+nm(n)+(pack('QQIIIIIIII',base+0x200,0x100,0x200,2,0,0,0x80000400,0,0,0) if wide else pack('IIIIIIIII',base+0x200,0x100,0x200,2,0,0,0x80000400,0,0)) if section else b''
  rest=nm(n)+(pack('QQQQIIII',vaddr,vsize,off,sz,7,5 if section else 1,1 if section else 0,0) if wide else pack('IIIIIIII',vaddr,vsize,off,sz,7,5 if section else 1,1 if section else 0,0))
  return pack('II',0x19 if wide else 1,8+len(rest)+len(ss))+rest+ss
 raw=raw if raw is not None else uleb(0x200)+uleb(0x20)+uleb(0x20)+b'\0\0'
 data=data if data is not None else [(0x210,4,1),(0x230,4,42)]
 starts=pack('II',0x26,mis_size)+(pack('II',0x400,len(raw)) if mis_size>=16 else b'')+bytes(max(0,mis_size-16))
 commands=[seg(textname,base,0x400,textoff,0x400,True),seg('__LINKEDIT',base+0x400,0x100,0x400,0x100),starts,pack('IIII',0x29,16,0x420,len(data)*8)]
 if duplicates:commands.append(pack('IIII',0x26,16,0x600,4))
 header=pack('IIIIIII',0xfeedfacf if wide else 0xfeedface,cpu,3,6,len(commands),sum(map(len,commands)),0)+(pack('I',0) if wide else b'')
 b=bytearray(0x500);b[:len(header)]=header;cur=len(header);positions=[]
 for c in commands:positions.append(cur);b[cur:cur+len(c)]=c;cur+=len(c)
 b[0x400:0x400+len(raw)]=raw
 for i,row in enumerate(data):b[0x420+i*8:0x428+i*8]=pack('IHH',*row)
 return b,{'bits':bits,'little':little,'cpu':cpu,'base':base,'command_positions':positions,'header_bytes':len(header)}
def fat(slices,wide=False,little=False,indices=None):
 e='<' if little else '>';stride=32 if wide else 20;rows=[];b=bytearray(0x1000*(len(slices)+1));b[:8]=struct.pack(e+'II',0xcafebabf if wide else 0xcafebabe,len(slices))
 for i,(payload,meta) in enumerate(slices):
  at=(i+1)*0x1000;record=struct.pack(e+('IIQQII' if wide else 'IIIII'),meta['cpu'],3,at,len(payload),12,*([0] if wide else []));b[8+i*stride:8+(i+1)*stride]=record;b[at:at+len(payload)]=payload;rows.append(at)
 return b,rows
fixtures=[];cases=[]
def add(label,b,expected=None,options=None,success=True):
 p=C/(label+'.bin')
 if p.exists():assert p.read_bytes()==b
 else:p.write_bytes(b)
 fixture={'id':label,'path':str(p),'bytes':len(b),'sha256':sha(p),'hex':bytes(b).hex()};fixtures.append(fixture)
 cases.append({'id':label,'input':{'path':str(p),**(options or {})},'success':success,'expected':expected or {}});return fixture
b,m=thin();base=m['base'];standard={'status':'complete','starts':[hex(base+x) for x in [0x200,0x220,0x240]],'owners':[0,1]}
add('thin64-le',b,standard)
for name,opts in [('thin32-le',{'bits':32}),('thin32-be',{'bits':32,'little':False,'cpu':18}),('thin64-be',{'little':False,'cpu':0x1000012}),('high-vmaddr',{'base':0xfedcba9800000000})]:
 v,meta=thin(**opts);add(name,v,{'status':'complete','starts':[hex(meta['base']+x) for x in [0x200,0x220,0x240]],'owners':[0,1]})
v,meta=thin(bits=32,cpu=12,raw=uleb(0x201)+uleb(0x1f)+uleb(0x21)+b'\0');add('arm-thumb-tags',v,{'status':'complete','starts':[hex(meta['base']+x) for x in [0x200,0x220,0x240]],'thumb':[True,False,True]})
for label,raw,counters,values in [('truncated-uleb',b'\x80',{'uleb_truncated':1},[]),('overflow-uleb',b'\x80'*9+b'\x02',{'uleb_overflow':1},[]),('unterminated',uleb(0x200)+uleb(0x20),{'unterminated_starts':1},[0x200,0x220]),('trailing-nonzero',uleb(0x200)+b'\0\x01',{'trailing_nonzero':1},[0x200]),('outside-text',uleb(0x500)+b'\0',{'out_of_text':1},[0x500])]:
 v,_=thin(raw=raw);add(label,v,{'status':'partial','counters':counters,'starts':[hex(base+x) for x in values]})
v,_=thin(duplicates=True);add('duplicate-command',v,{'status':'partial','counters':{'duplicate_commands':1,'outside_linkedit':1,'truncated_commands':1},'starts':standard['starts']})
for size in [8,24]:
 v,_=thin(mis_size=size);add('command-size-'+str(size),v,{'status':'partial','counters':{'mis_sized_commands':1},'starts':[] if size==8 else standard['starts']})
v,_=thin(textname='__CODE');add('missing-text-anchor',v,{'status':'partial','counters':{'missing_text_anchor':1},'starts':[]})
v,_=thin(textoff=0x100);add('disputed-base',v,{'status':'partial','counters':{'text_not_at_header':1,'unmapped_data':2},'starts':standard['starts']})
v,meta=thin();struct.pack_into('<II',v,meta['command_positions'][2]+8,0x4fe,6);v[0x4fe:]=b'\x80\x04';add('table-crosses-slice',v,{'status':'partial','counters':{'truncated_commands':1,'outside_linkedit':1,'unterminated_starts':1},'starts':standard['starts'][:1]})
v,_=thin(data=[(0x210,0,1),(0x20f,4,2),(0x2fe,4,3),(0x800,2,4)]);add('data-issues',v,{'status':'partial','counters':{'zero_length_data':1,'unsorted_data':1,'section_crossings':1,'unmapped_data':1}})
v,meta=thin();struct.pack_into('<I',v,meta['command_positions'][3]+12,17);add('data-tail',v,{'status':'partial','counters':{'data_trailing_bytes':1}})
v=bytearray(32);struct.pack_into('<IIIIIIII',v,0,0xfeedfacf,0x1000007,3,6,0,0,0,0);add('absent-tables',v,{'status':'complete','starts':[]})
v,meta=thin();struct.pack_into('<I',v,meta['command_positions'][0]+4,7);add('bad-command',v,success=False)
add('not-macho',b'not-macho',success=False)
arm,am=thin(cpu=0x100000c);f,offsets=fat([(b,m),(arm,am)]);add('fat32-arm64',f,{'status':'complete','starts':standard['starts'],'slice_index':1,'slice_offset':offsets[1]},options={'architecture':'arm64'})
f,offsets=fat([(b,m),(arm,am)],wide=True,little=True);add('fat64-swapped-x86',f,{'status':'complete','starts':standard['starts'],'slice_index':0,'slice_offset':offsets[0]},options={'slice_index':0})
f,offsets=fat([(b,m),(b,m)]);add('fat-ambiguous',f,options={'architecture':'x86_64'},success=False);add('fat-index',f,{'status':'complete','starts':standard['starts'],'slice_index':1,'slice_offset':offsets[1]},options={'slice_index':1})
for name,extra in [('source-budget',{'max_file_bytes':1}),('read-budget',{'max_read_bytes':1}),('structure-budget',{'max_structure_bytes':1}),('metadata-budget',{'max_metadata_entries':1}),('entry-budget',{'max_entries':1}),('output-budget',{'max_output_bytes':1})]:cases.append({'id':name,'input':{'path':str(C/'thin64-le.bin'),**extra},'success':False,'expected':{'error':'resource_constraint'}})
for name,extra in [('counts',{'limit':0}),('second-page',{'offset':1,'limit':1}),('starts-only',{'kind':'starts'}),('data-only',{'kind':'data'}),('raised-page',{'limit':5000})]:cases.append({'id':name,'input':{'path':str(C/'thin64-le.bin'),**extra},'success':True,'expected':{'status':'complete'}})
cross,cm=thin();struct.pack_into('<II',cross,cm['command_positions'][2]+8,0x4fe,6);cross[0x4fe:]=b'\x80\x04'
f,offsets=fat([(cross,cm),(b,m)]);add('fat-slice-boundary',f,{'status':'partial','counters':{'truncated_commands':1,'outside_linkedit':1,'unterminated_starts':1},'starts':standard['starts'][:1],'slice_index':0,'slice_offset':offsets[0]},options={'slice_index':0})
# Real sparse FAT64 container: actual selected link-edit bytes are beyond 4 GiB.
p=C/'sparse-fat64.bin';off=0x100000000;prefix=struct.pack('>IIIIQQII',0xcafebabf,1,m['cpu'],3,off,len(b),12,0)
if not p.exists():
 with p.open('wb') as f:f.write(prefix);f.seek(off);f.write(b)
assert p.stat().st_size==off+len(b)
fixtures.append({'id':'sparse-fat64','path':str(p),'bytes':p.stat().st_size,'sha256':sha(p),'sparse_recipe':{'prefix_hex':prefix.hex(),'slice_offset':off,'slice_hex':bytes(b).hex()}})
cases.append({'id':'sparse-fat64','input':{'path':str(p),'slice_index':0,'max_file_bytes':8*1024**3},'success':True,'expected':{'status':'complete','starts':standard['starts'],'slice_index':0,'slice_offset':off}})
(O/'oracles.json').write_text(json.dumps({'fixtures':fixtures,'cases':cases},indent=2)+'\n');print(json.dumps({'fixtures':len(fixtures),'cases':len(cases),'source_bytes':sum(f['bytes'] for f in fixtures)}))
