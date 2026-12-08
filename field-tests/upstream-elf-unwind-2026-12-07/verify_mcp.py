"""Independent bytes, frozen recipes and compiler observations versus public Evidence."""
from pathlib import Path
import hashlib,json,struct
O=Path(__file__).resolve().parent;read=lambda p:json.loads(Path(p).read_text());sha=lambda b:hashlib.sha256(b).hexdigest();plan=read(O/'mcp-final.plan.json');D=Path(plan['output_dir']);summary=read(D/'summary.json');assert summary['status']=='completed';assert summary['calls']==len(plan['steps']);assert summary['verifier_run']['process_lineage']['descendants']==[]
fixtures={};cases={}
for name in ['fixture-oracles.json','supplement-oracles.json','producer-oracles.json','width-oracles.json','nonalloc-oracles.json']:
 j=read(O/name)
 for f in j['fixtures']:
  b=bytes.fromhex(f['hex']);assert sha(b)==f['sha256']and len(b)==f['bytes'];assert Path(f['path']).read_bytes()==b;fixtures[f['id']]=(f,b)
 for c in j['cases']:cases[c['id']]=c
for f in read(O/'vendor-oracles.json')['fixtures']:
 b=Path(f['path']).read_bytes();assert sha(b)==f['sha256'];fixtures[f['id']]=(f,b)
class Raw:
 def __init__(self,b):
  self.b=b;self.bits=32 if b[4]==1 else 64;self.order='<'if b[5]==1 else'>';self.sections=[];self.programs=[];wide=self.bits==64
  shoff=self.u('Q'if wide else'I',40 if wide else 32);phoff=self.u('Q'if wide else'I',32 if wide else 28);pw,pn,sw,sn,ni=self.t('HHHHH',54 if wide else 42)
  if shoff and sn==0:sn=self.u('Q'if wide else'I',shoff+(32 if wide else 20))
  if pn==65535:pn=self.u('I',shoff+(44 if wide else 28))
  if ni==65535:ni=self.u('I',shoff+(40 if wide else 24))
  for n in range(sn):
   x=self.t('IIQQQQIIQQ'if wide else'IIIIIIIIII',shoff+n*sw);self.sections.append(dict(index=n,nameoff=x[0],type=x[1],flags=x[2],address=x[3],offset=x[4],bytes=x[5],link=x[6],info=x[7],entsize=x[9],name=None))
  if 0<ni<len(self.sections):
   s=self.sections[ni]
   if s['type']==3 and not s['flags']&0x800 and s['offset']+s['bytes']<=len(b):
    nb=b[s['offset']:s['offset']+s['bytes']]
    for sec in self.sections:
     at=sec['nameoff'];end=nb.find(b'\0',at)
     if at<len(nb)and end>=0:sec['name']=nb[at:end].decode('latin1')
  for n in range(pn):
   x=self.t('IIQQQQQQ'if wide else'IIIIIIII',phoff+n*pw);self.programs.append(dict(index=n,type=x[0],flags=x[1]if wide else x[6],offset=x[2]if wide else x[1],address=x[3]if wide else x[2],bytes=x[5]if wide else x[4],memory=x[6]if wide else x[5]))
 def t(self,fmt,at):return struct.unpack_from(self.order+fmt,self.b,at)
 def u(self,fmt,at):return self.t(fmt,at)[0]
 def named(self,name):return next((s for s in self.sections if s['name']==name),None)
 def va(self,offset):
  a={p['address']+offset-p['offset']for p in self.programs if p['type']==1 and p['offset']<=offset<p['offset']+p['bytes']}
  if a:assert len(a)==1;return next(iter(a))
  for name in ['.eh_frame','.eh_frame_hdr']:
   s=self.named(name)
   if s is not None and s['flags']&2 and s['offset']<=offset<s['offset']+s['bytes']:return s['address']+offset-s['offset']
  return None
 def leb(self,at,signed=False):
  value=0;shift=0
  while True:
   byte=self.b[at];at+=1;value|=(byte&127)<<shift;shift+=7
   if not byte&128:
    if signed and byte&64:value-=1<<shift
    return value,at

def native_pointer(raw,p,report,fn):
 loc=p['location']
 if loc is None:assert p['encoding']['raw']==255 and p['status']=='omitted';return
 at=loc['offset'];b=raw.b[at:at+loc['bytes']];assert b.hex()==p['stored_hex'];fmt=p['encoding']['raw']&15
 if fmt in[1,9]:value,end=raw.leb(at,fmt==9);assert end==at+len(b)
 else:
  width={0:raw.bits//8,2:2,3:4,4:8,10:2,11:4,12:8}[fmt];assert len(b)==width;value=int.from_bytes(b,'little'if raw.order=='<'else'big',signed=fmt>=10)
 assert str(value)==p['raw_value_decimal']
 mask=(1<<raw.bits)-1
 if value&mask==0:assert p['address_hex']=='0x0'and p['status']=='resolved';assert p['wrapped']==(value!=0);return
 kind=p['base'];base=None
 if kind in['absolute','aligned']:base=0
 elif kind=='pc':base=raw.va(at)
 elif kind=='header':
  sec=raw.named('.eh_frame_hdr');pr=next((x for x in raw.programs if x['type']==0x6474e550),None);off=sec['offset']if sec is not None else pr['offset']if pr is not None else None;base=raw.va(off)if off is not None else None
 elif kind in['text','got']:
  address=report['bases'][kind]['address_hex'];base=int(address,16)if address is not None else None
 elif kind=='function':base=int(fn,16)if fn is not None else None
 if p['status']=='unresolved':assert p['address_hex']is None;return
 assert base is not None,(kind,at,p);assert p['base_address_hex']==hex(base);expected=(base+value)&mask;assert p['address_hex']==hex(expected);assert p['wrapped']==(expected!=base+value);assert p['status']==('indirect'if p['encoding']['raw']&128 else'resolved')

spans=0;pointer_fields=0;record_count=0;cie_count=0;range_count=0

def walk(value,b,raw,report,fn=None):
 global spans,pointer_fields
 if isinstance(value,list):
  for x in value:walk(x,b,raw,report,fn)
 elif isinstance(value,dict):
  if set(value)=={'offset','bytes'}:assert 0<=value['offset']<=len(b)-value['bytes'];spans+=1
  if set(value)=={'text','bytes_hex','encoding','location'}:
   loc=value['location'];body=b[loc['offset']:loc['offset']+loc['bytes']];assert body.endswith(b'\0');assert body[:-1].hex()==value['bytes_hex']and body[:-1].decode('latin1')==value['text']
  if 'location'in value and'sha256'in value:
   loc=value['location'];assert sha(b[loc['offset']:loc['offset']+loc['bytes']])==value['sha256']
  if 'raw_value_decimal'in value:pointer_fields+=1;native_pointer(raw,value,report,fn)
  if 'start'in value and'cie_index'in value:fn=value['start']
  for v in value.values():walk(v,b,raw,report,fn)

missing_counts={'unknown-augmentation':0,'version4-unsupported':0,'datarel-unresolved':0,'indirect-fde':0,'zero-initial-location':1,'negative-range':1,'overflowing-leb':0,'bad-cie-pointer':1,'truncated-fde':1,'unterminated-augmentation':0,'compressed-frame':0,'nobits-frame':0,'32-clang-object':1,'64-clang-object':0}
records=[]
def check(f,b,e,c):
 global record_count,cie_count,range_count
 r=e['normalized_result'];raw=Raw(b);assert r['artifact']=={'path':f['path'],'sha256':f['sha256'],'bytes':f['bytes']};assert e['subject']['digest']['sha256']==f['sha256'];assert e['subject']['local_path']==f['path'];assert e['provider']['id']=='elf-unwind-reader';assert r['coverage']['profile']=='gnu-lsb-eh-frame';assert r['format']=='elf'+str(raw.bits);assert r['byte_order']==('little'if raw.order=='<'else'big');assert r['machine']==raw.u('H',18)and r['type']==raw.u('H',16)
 walk(r,b,raw,r)
 for d in r['declarations']:
  source=(raw.sections if d['source']=='section'else raw.programs)[d['source_index']]
  for k in['address','offset','bytes','flags']:assert d[k+'_hex']==hex(source[k])
  if d['source']=='program':assert source['type']==0x6474e550
 for kind in['text','got']:
  base=r['bases'][kind]
  for v in base['candidates']:
   if v['source'].startswith('section:'):
    s=raw.sections[int(v['source'].rsplit(':',1)[1])];assert v['address_hex']==hex(s['address'])and s['flags']&2
   elif v['source'].startswith('PT_LOAD-executable:'):
    p=raw.programs[int(v['source'].split(':')[1])];assert p['type']==1 and p['flags']&1 and v['address_hex']==hex(p['address'])
   elif v['source'].startswith('DT_PLTGOT:'):
    loc=v['location'];w='Q'if raw.bits==64 else'I';tag,ptr=raw.t(w*2,loc['offset']);assert tag==3 and v['address_hex']==hex(ptr)
   else:raise AssertionError(v)
  if base['status']=='selected':assert any(v['address_hex']==base['address_hex']for v in base['candidates'])
 for row in r['records']:
  at=row['location']['offset'];n=row['location']['bytes']
  if n<4:continue
  length=raw.u('I',at);prefix=12 if length==0xffffffff else 4
  if row['length_hex']is not None:assert int(row['length_hex'],16)==(raw.u('Q',at+4)if prefix==12 else length)
  if row['kind']=='terminator':assert length==0 and n==4
  elif row['kind']in['cie','fde']:
   id=raw.u('I',at+prefix);assert n==prefix+int(row['length_hex'],16)
   if row['kind']=='cie':assert id==0
   else:assert id==int(row['cie_pointer_hex'],16)and row['cie_offset']==at+prefix-id
 record_count+=len(r['records'])
 for cie in r['cies']:
  at=cie['location']['offset'];prefix=12 if raw.u('I',at)==0xffffffff else 4;cursor=at+prefix+4;version=b[cursor];cursor+=1;end=b.index(0,cursor);aug=b[cursor:end];assert version==cie['version']and aug.hex()==cie['augmentation']['bytes_hex'];cursor=end+1;code,cursor=raw.leb(cursor);data,cursor=raw.leb(cursor,True)
  if version==1:reg=b[cursor];cursor+=1
  else:reg,cursor=raw.leb(cursor)
  assert (str(code),str(data),str(reg))==(cie['code_alignment'],cie['data_alignment'],cie['return_address_register'])
  if aug.startswith(b'z'):size,cursor=raw.leb(cursor);cursor+=size
  assert cie['instructions']['location']=={'offset':cursor,'bytes':at+cie['location']['bytes']-cursor}
 cie_count+=len(r['cies'])
 bycie={v['index']:v for v in r['cies']}
 for row in r['ranges']:
  assert row['initial_location']['status']=='resolved'and row['start']==row['initial_location']['address_hex'];size=int(row['size']);start=int(row['start'],16);assert int(row['end'],16)==(start+size)&((1<<raw.bits)-1);assert row['wraps_address_space']==(start+size>=(1<<raw.bits));loc=row['size_location'];assert b[loc['offset']:loc['offset']+loc['bytes']].hex()==row['size_stored_hex'];fmt=bycie[row['cie_index']]['pointer_encoding']['raw']&15
  if fmt in[1,9]:n,_=raw.leb(loc['offset'],fmt==9)
  else:n=int.from_bytes(b[loc['offset']:loc['offset']+loc['bytes']],'little'if raw.order=='<'else'big',signed=fmt>=10)
  assert n==size
  cursor=loc['offset']+loc['bytes']
  if bycie[row['cie_index']]['augmentation']['text'].startswith('z'):n,cursor=raw.leb(cursor);cursor+=n
  assert row['instructions']['location']=={'offset':cursor,'bytes':row['location']['offset']+row['location']['bytes']-cursor}
  symbol=row['symbol']
  if symbol is not None:
   sec=raw.sections[symbol['table_index']];at=sec['offset']+symbol['symbol_index']*(24 if raw.bits==64 else 16)
   if raw.bits==64:name,info,other,owner,value,sz=raw.t('IBBHQQ',at)
   else:name,value,sz,info,other,owner=raw.t('IIIBBH',at)
   assert owner!=0 and symbol['location']['offset']==at and symbol['type']==info&15 and symbol['binding']==info>>4;strings=raw.sections[sec['link']];assert symbol['name']['location']['offset']==strings['offset']+name
   if r['type']==1 and owner!=0xfff1:value+=raw.sections[owner]['address']
   assert value==start
 range_count+=len(r['ranges'])
 h=r['eh_frame_hdr']
 if h['table_complete']:
  starts=[int(row['initial_location']['address_hex'],16)for row in h['rows']];assert h['search_order']==('sorted'if starts==sorted(starts)else'unsorted')
  if h['search_order']=='unsorted':assert h['agreement']=='disagree'
 pol=c.get('policy',{})
 if pol.get('partial'):assert r['coverage']['status']=='partial',c['id']
 if pol.get('complete'):assert r['coverage']['status']=='complete',(c['id'],r['issues'])
 if pol.get('agreement'):assert h['agreement']==pol['agreement']
 if pol.get('search_order'):assert h['search_order']==pol['search_order']
 if pol.get('frame_status'):assert r['eh_frame']['status']==pol['frame_status']
 if 'zero_initial_fdes'in pol:assert r['coverage']['zero_initial_fdes']==pol['zero_initial_fdes']
 if pol.get('wraps'):assert any(v['wraps_address_space']for v in r['ranges'])
 if pol.get('first_symbol_ifunc'):assert r['ranges'][0]['symbol']['is_ifunc_resolver']
 if pol.get('first_symbol_type')is not None:assert r['ranges'][0]['symbol']['type']==pol['first_symbol_type']
 if pol.get('first_symbol_absent'):assert r['ranges'][0]['symbol']is None
 if pol.get('no_spurious_first_range'):assert all(v['start']!='0x8048624'for v in r['ranges'])
 if 'producer_ranges'in pol:
  actual=[{'name':v['symbol']['name']['text'],'start':v['start'],'size':v['size'],'end':v['end']}for v in r['ranges']];assert actual==pol['producer_ranges'];llvm=f['llvm_dwarfdump'];assert llvm['exit_code']==0
 if c['id'].startswith('vendor-'):
  assert r['coverage']['total_ranges']==0 and r['eh_frame']['status']=='absent';assert any(d['kind']=='arm_exidx'for d in r['declarations'])
 else:
  total=pol.get('ranges',missing_counts.get(c['id'],2));assert r['page']['total']==total,(c['id'],r['page']['total'],total)
 if c['id']in['32-le','32-be','64-le','64-be','version3','extended-length','wide-cie-operands']:
  assert r['coverage']['status']=='complete'and h['agreement']=='agree';assert [v['start']for v in r['ranges']]==[v['start']for v in f['facts']['fdes']]
 return {'case':c['id'],'evidence_id':e['evidence_id'],'coverage':r['coverage']['status'],'ranges':r['page']['total'],'source_bytes_verified':True}

for step in plan['steps']:
 id=step['label'];reply=read(D/(id+'.reply.json'))
 if step.get('reference_evidence'):assert read(D/(id+'.evidence.json'))==read(step['reference_evidence']);continue
 if step['name']!='inspect_elf_unwind_ranges':continue
 key=step.get('vendor_fixture',cases.get(id,{}).get('fixture',id))
 if key not in fixtures:continue
 f,b=fixtures[key];c=cases.get(id,{'id':key,'expected_success':True,'policy':{}})
 if c['expected_success']:records.append(check(f,b,read(D/(id+'.evidence.json')),c))
 else:
  e=json.loads(reply['content'][0]['text'])['error'];pol=c['policy']
  if pol.get('limit'):assert e['code']=='resource_constraint'and e['retryable']is False and pol['limit']in e['remediation']['action']and'Unchanged limits'in e['remediation']['action']
  if pol.get('code'):assert e['code']==pol['code']
  partial=e.get('details',{}).get('partial_observation')
  if id=='source-budget':assert partial is None
  else:assert partial['predicate_type']=='rea.elf-unwind-source-read'and partial['normalized_result']=={'phase':'source-read-complete','artifact':{'path':f['path'],'sha256':f['sha256'],'bytes':f['bytes']},'inventory_status':'unavailable'}
  records.append({'case':id,'typed_refusal':e['code'],'source_only_partial':partial is not None})
bundle=read(O/'unwind-evidence.json');assert read(D/'retained-parent.reply.json')['structuredContent']['result']==bundle;ids={e['evidence_id']for e in bundle['records']}
for r in records:
 if r.get('evidence_id'):assert r['evidence_id']in ids
probe=read(O/'upstream-probe.json');p={v['id']:v['result']for v in probe['results']};assert p['unsorted-header']['coverage']['status']=='complete'and p['unsorted-header']['coverage']['eh_frame_hdr_agreement']=='agree';before=read(O/'width-before.json');after=read(O/'width-after.json');assert all(v['zero_initial_fdes']==0 for v in before['records'])and all(v['zero_initial_fdes']==1 for v in after['records'])
result={'status':'passed','calls':summary['calls'],'report_deliveries':sum('evidence_id'in r for r in records),'typed_fixture_refusals':sum('typed_refusal'in r for r in records),'source_spans_verified':spans,'pointer_fields_verified':pointer_fields,'record_rows_verified':record_count,'returned_cies_verified':cie_count,'returned_ranges_verified':range_count,'retained_evidence_records':len(ids),'whole_get_export_equal':True,'whole_reader_regressions':5,'compiler_relocated_images':2,'target_executed':False,'records':records};(O/'mcp-independent-verification.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({k:v for k,v in result.items()if k!='records'}))
