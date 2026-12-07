"""Independent frozen bytes/format facts versus complete public Evidence; no product imports."""
from pathlib import Path
import hashlib,json,struct,itertools,re
O=Path(__file__).resolve().parent;read=lambda p:json.loads(Path(p).read_text());sha=lambda b:hashlib.sha256(b).hexdigest();plan=read(O/'mcp-final.plan.json');dest=Path(plan['output_dir']);summary=read(dest/'summary.json');assert summary['status']=='completed';assert summary['calls']==len(plan['steps']);assert summary['verifier_run']['process_lineage']['descendants']==[]
fixtures={};cases={}
for name in ['fixture-oracles.json','supplement-oracles.json','string-size-oracles.json','version-budget-oracles.json','version-threshold-oracles.json']:
 j=read(O/name)
 for f in j['fixtures']:
  b=bytes.fromhex(f['hex']);assert len(b)==f['bytes'] and sha(b)==f['sha256'];assert Path(f['path']).read_bytes()==b;fixtures[f['id']]=(f,b)
 for c in j['cases']:cases[c['id']]=c
for f in read(O/'vendor-oracles.json')['fixtures']:
 b=Path(f['path']).read_bytes();assert sha(b)==f['sha256'];fixtures[f['id']]=(f,b)
records=[];source_spans=0;dynamic_rows=0;symbol_rows=0;imports=0
class Raw:
 def __init__(self,b):
  self.b=b;self.bits=32 if b[4]==1 else 64;self.order='<'if b[5]==1 else'>';self.width=16 if self.bits==32 else 24
  phoff=self.u('I'if self.bits==32 else'Q',28 if self.bits==32 else 32);shoff=self.u('I'if self.bits==32 else'Q',32 if self.bits==32 else 40)
  pe,pn,se,sn=self.t('HHHH',42 if self.bits==32 else 54)
  self.sections=[]
  if shoff and sn==0:sn=self.u('I'if self.bits==32 else'Q',shoff+(20 if self.bits==32 else 32))
  if pn==65535:pn=self.u('I',shoff+(28 if self.bits==32 else 44))
  for n in range(sn):
   x=self.t('IIIIIIIIII'if self.bits==32 else'IIQQQQIIQQ',shoff+n*se);self.sections.append(dict(index=n,type=x[1],flags=x[2],address=x[3],offset=x[4],bytes=x[5],link=x[6],info=x[7],entry_size=x[9]))
  self.programs=[]
  for n in range(pn):
   x=self.t('IIIIIIII'if self.bits==32 else'IIQQQQQQ',phoff+n*pe)
   self.programs.append(dict(index=n,type=x[0],offset=x[1]if self.bits==32 else x[2],address=x[2]if self.bits==32 else x[3],bytes=x[4]if self.bits==32 else x[5],memory=x[5]if self.bits==32 else x[6]))
  self.rows=[];self.tags={}
  for p in self.programs:
   if p['type']!=2:continue
   for at in range(p['offset'],p['offset']+p['bytes']-(self.bits//4)+1,self.bits//4):
    tag,val=self.t('II'if self.bits==32 else'QQ',at);self.rows.append(dict(index=len(self.rows),location={'offset':at,'bytes':self.bits//4},tag_hex=hex(tag),tag_signed_decimal=str(tag-(1<<self.bits)if tag>>(self.bits-1)else tag),value_hex=hex(val)));self.tags.setdefault(tag,[]).append((val,at))
    if tag==0:break
 def t(self,fmt,at):return struct.unpack_from(self.order+fmt,self.b,at)
 def u(self,fmt,at):return self.t(fmt,at)[0]
 def one(self,tag):
  a=self.tags.get(tag,[])
  return a[0][0]if a and len({v for v,_ in a})==1 else None
 def mapped(self,addr,n):
  if addr is None:return None
  loads=[p for p in self.programs if p['type']==1];offsets={p['offset']+addr-p['address']for p in loads if addr>=p['address'] and addr+n<=p['address']+p['bytes']}
  if len(offsets)!=1:return None
  off=next(iter(offsets))
  if off<0 or off+n>len(self.b):return None
  for p in loads:
   lo=max(addr,p['address']);hi=min(addr+n,p['address']+p['memory'])
   if lo<hi and (hi>p['address']+p['bytes']or p['offset']+lo-p['address']!=off+lo-addr):return None
  return off
 def encoded(self,off,n):return any(s['type']!=8 and s['flags']&0x800 and off<s['offset']+s['bytes']and s['offset']<off+n for s in self.sections)
 def name(self,index):
  addr=self.one(5);size=self.one(10)
  if addr is None or size is None or index>=size:return None
  off=self.mapped(addr,size)
  if off is None:return None
  for s in self.sections:
   if s['type']==3 and s['address']==addr and s['offset']==off and s['bytes']<size:return None
  if self.encoded(off,size):return None
  end=self.b.find(b'\0',off+index,off+size)
  return None if end<0 else self.b[off+index:end].decode('latin1')
 def requirements(self):
  addr=self.one(0x6ffffffe);num=self.one(0x6fffffff);off=self.mapped(addr,16);result={}
  if off is None or num is None:return result
  for n in range(num):
   revision,count,file,aux,next=self.t('HHIII',off)
   if revision!=1 or aux<16 and count:break
   child=off+aux
   for _ in range(count):
    if child+16>len(self.b):break
    _,_,index,name,step=self.t('IHHII',child);result.setdefault(index&32767,[]).append((self.name(name),self.name(file)));child+=step
    if not step:break
   if not next:break
   off+=next
  return result

def spans(v,b):
 global source_spans
 if isinstance(v,list):
  for x in v:spans(x,b)
 elif isinstance(v,dict):
  if set(v)=={'offset','bytes'}:assert 0<=v['offset']<=len(b)-v['bytes'];source_spans+=1
  if {'offset_hex','text','bytes_hex','encoding','location','reason'}==set(v):
   loc=v['location']
   if loc is not None:
    raw=b[loc['offset']:loc['offset']+loc['bytes']]
    if v['text']is not None:assert raw.endswith(b'\0');raw=raw[:-1];assert raw.decode('latin1')==v['text']
    assert raw.hex()==v['bytes_hex']
  for x in v.values():spans(x,b)

def check_report(f,b,e,c):
 global dynamic_rows,symbol_rows,imports
 r=e['normalized_result'];raw=Raw(b);assert r['artifact']=={'path':f['path'],'sha256':f['sha256'],'bytes':f['bytes']};assert e['subject']['digest']['sha256']==f['sha256'];assert e['subject']['local_path']==f['path'];assert e['provider']['id']=='elf-dependency-reader';assert e['operation']=='inspect_elf_dependencies';spans(r,b)
 assert r['machine']==raw.u('H',18) and r['type']==raw.u('H',16) and r['format']=='elf'+str(raw.bits);assert r['byte_order']==('little'if raw.order=='<'else'big')
 assert len(r['dynamic']['entries'])==len(raw.rows)
 for a,z in zip(r['dynamic']['entries'],raw.rows):
  for k,v in z.items():assert a[k]==v,(c['id'],k,a[k],v)
 dynamic_rows+=len(raw.rows)
 expected=[(index,v,at)for index,(v,at)in enumerate(raw.tags.get(1,[]))];assert len(r['needed'])==len(expected)
 for row,(index,val,at)in zip(r['needed'],expected):assert row['index']==index and row['name']['text']==raw.name(val);assert row['location']['offset']==at
 for tag,field in [(14,'sonames'),(0x7ffffffd,'auxiliary'),(0x7fffffff,'filters'),(0x6ffffefc,'audit'),(0x6ffffefb,'depaudit'),(15,'rpaths'),(29,'runpaths')]:
  assert len(r[field])==len(raw.tags.get(tag,[]))
  for a,(value,at)in zip(r[field],raw.tags.get(tag,[])):
   name=raw.name(value);assert a['name']['text']==name;assert a['location']['offset']==at
   if field in ['rpaths','runpaths']:assert a['entries']==([]if name is None else name.split(':'))
 for tag,field,known in [(30,'flags',31),(0x6ffffffb,'flags_1',0x7fffffff)]:
  assert len(r[field])==len(raw.tags.get(tag,[]))
  for a,(value,at)in zip(r[field],raw.tags.get(tag,[])):assert a['raw_hex']==hex(value)and a['unrecognized_hex']==hex(value&~known)and a['location']['offset']==at
 for row in r['section_declarations']:
  s=raw.sections[row['index']]
  for k in ['type','link','info']:assert row[k]==s[k]
  for k in ['address','offset','bytes','flags','entry_size']:assert row[k+'_hex']==hex(s[k])
 # Independently validate every GNU version record's binary fields and declared chain locations.
 req=raw.requirements()
 for row in r['version_requirements']:
  at=row['location']['offset'];rev,count,file,aux,nxt=raw.t('HHIII',at);assert rev==1 and row['file']['text']==raw.name(file)and row['declared_count']==count
  expected=at+aux
  for v in row['versions']:
   assert v['location']['offset']==expected;h,flags,index,name,step=raw.t('IHHII',expected);assert (v['raw_index'],v['index'],v['hash_hex'],v['flags_hex'],v['weak'],v['name']['text'])==(index,index&32767,hex(h),hex(flags),bool(flags&2),raw.name(name));expected+=step
 for row in r['version_definitions']:
  at=row['location']['offset'];rev,flags,index,count,h,aux,nxt=raw.t('HHHHIII',at);assert rev==1;assert(row['version_index'],row['raw_version_index'],row['flags_hex'],row['hash_hex'],row['base'])==(index&32767,index,hex(flags),hex(h),bool(flags&1));expected=at+aux
  for v in row['names']:
   assert v['location']['offset']==expected;name,step=raw.t('II',expected);assert v['name']['text']==raw.name(name);expected+=step
 sym=raw.one(6);base=raw.mapped(sym,0)
 if sym is None:assert not r['imports'] and r['symbols']['examined']==0
 count=r['symbols']['selected_count']
 if count is not None:
  for candidate in r['symbols']['count_candidates']:
   at=candidate['location']['offset']
   if candidate['kind']=='section':assert any(s['type']==11 and s['offset']==at and s['bytes']//raw.width==candidate['count']for s in raw.sections)
   elif candidate['kind']=='dt-symtabsz':assert candidate['count']==raw.one(39)//raw.width
   elif candidate['kind']=='sysv-hash':assert candidate['count']==raw.u('I',at+4)
   elif candidate['kind']=='gnu-hash-derived':
    nb,first,bloom,shift=raw.t('IIII',at);buckets=at+16+bloom*(raw.bits//8);highest=max([raw.u('I',buckets+i*4)for i in range(nb)]+[0]);n=first
    if highest:
     n=highest
     while not raw.u('I',buckets+nb*4+(n-first)*4)&1:n+=1
     n+=1
    assert candidate['count']==n
  assert count==min(x['count']for x in r['symbols']['count_candidates'])
 for row in r['imports']:
  index=row['symbol_index'];at=raw.mapped(sym+index*raw.width,raw.width);assert at==row['location']['offset']
  if raw.bits==64:name,info,other,section,value,size=raw.t('IBBHQQ',at)
  else:name,value,size,info,other,section=raw.t('IIIBBH',at)
  extended=section
  if section==65535:extended=raw.u('I',raw.mapped(raw.one(34)+index*4,4))
  assert extended==0 and row['raw_section_index']==section and row['section_index']==extended;assert row['name']['text']==raw.name(name);assert(row['binding'],row['type'],row['other'],row['visibility'],row['value_hex'],row['size_hex'])==(info>>4,info&15,other,other&3,hex(value),hex(size))
  v=row['version'];vp=raw.one(0x6ffffff0)
  if vp is None:assert v['status']=='unversioned'
  if v['location']is not None:
   at=raw.mapped(vp+2*index,2);assert at==v['location']['offset'];word=raw.u('H',at);assert v['index']==word&32767 and v['hidden']==bool(word&32768)
   if v['status']=='resolved':assert set(req.get(v['index'],[]))=={(v['name'],v['file'])}
 imports+=len(r['imports']);symbol_rows+=r['symbols']['examined']
 if r['coverage']['status']=='complete' and base is not None and count is not None:
  expected=[]
  for index in range(1,count):
   at=base+index*raw.width;section=raw.u('H',at+(6 if raw.bits==64 else 14))
   if section==65535:section=raw.u('I',raw.mapped(raw.one(34)+index*4,4))
   if section==0:expected.append(index)
  assert [i['symbol_index']for i in r['imports']]==expected
 pol=c.get('policy',{})
 if pol.get('partial'):assert r['coverage']['status']=='partial',(c['id'],r['issues'])
 if pol.get('no_section_fallback'):assert all(n['name']['text']is None for n in r['needed'])
 if pol.get('no_section_imports'):assert not r['imports']
 if pol.get('no_section_versions'):assert not r['version_requirements']and not r['version_definitions']and all(i['version']['status']=='unversioned'for i in r['imports'])
 if pol.get('unreadable_needed'):assert all(n['name']['text']is None for n in r['needed'])
 if 'first_version'in pol:assert r['imports'][0]['version']['status']==pol['first_version']
 if 'symbols'in pol:assert r['symbols']['examined']==pol['symbols']
 if 'imports'in pol:assert len(r['imports'])==pol['imports']
 if 'rpath_components'in pol:assert len(r['rpaths'][0]['entries'])==pol['rpath_components']
 if 'need_rows'in pol:assert len(r['version_requirements'])==pol['need_rows']
 if 'need_aux'in pol:assert sum(len(v['versions'])for v in r['version_requirements'])==pol['need_aux']
 if 'version_components'in pol:assert any(len(v['maximum'].split('_',1)[1].split('.'))==pol['version_components']for v in r['derived_version_maxima']if v['namespace']=='V')
 if 'issue'in pol:assert pol['issue']in [i['code']for i in r['issues']]
 if c['id']in ['32-le','32-be','64-le','64-be','gnu-hash','stripped-gnu-hash','stripped-sysv-hash','size-declared-no-hash','extended-numbering','extended-symbol-index','executable-type']:
  assert r['coverage']['status']=='complete';assert r['derived_version_maxima']==[{'namespace':'GLIBC','maximum':'GLIBC_2.10','evidence_kind':'derived','requirement_indices':[1]}]
 return {'case':c['id'],'evidence_id':e['evidence_id'],'coverage':r['coverage']['status'],'raw_bytes_verified':True}

for step in plan['steps']:
 id=step['label'];reply=read(dest/(id+'.reply.json'))
 if step.get('reference_evidence'):assert read(dest/(id+'.evidence.json'))==read(step['reference_evidence']);continue
 if step['name']!='inspect_elf_dependencies':continue
 key=step.get('vendor_fixture',cases.get(id,{}).get('fixture',id))
 if key not in fixtures:continue
 f,b=fixtures[key];c=cases.get(id,{'id':key,'expected_success':True,'policy':{}})
 if c['expected_success']:records.append(check_report(f,b,read(dest/(id+'.evidence.json')),c))
 else:
  e=json.loads(reply['content'][0]['text'])['error'];pol=c['policy']
  if pol.get('code')!='invalid_request':assert e['retryable']is False
  if pol.get('limit'):
   assert e['code']=='resource_constraint'and pol['limit']in e['remediation']['action'];assert'Unchanged limits'in e['remediation']['action']
  elif pol.get('code'):assert e['code']==pol['code']
  partial=e.get('details',{}).get('partial_observation')
  if id=='source-budget':assert partial is None
  else:
   assert partial['predicate_type']=='rea.elf-dependencies-source-read';assert partial['normalized_result']=={'phase':'source-read-complete','artifact':{'path':f['path'],'sha256':f['sha256'],'bytes':f['bytes']},'inventory_status':'unavailable'}
  records.append({'case':id,'typed_refusal':e['code'],'source_only_partial':partial is not None})
bundle=read(O/'dependencies-evidence.json');assert read(dest/'retained-parent.reply.json')['structuredContent']['result']==bundle
ids={e['evidence_id']for e in bundle['records']}
for r in records:
 if r.get('evidence_id'):assert r['evidence_id']in ids
probe=read(O/'upstream-probe.json');p={r['id']:r['result']for r in probe['results']};assert all(len(p[id]['imports'])==2 for id in ['64-le','missing-strtab-tag','missing-symbol-tag','orphan-version-sections']);assert p['orphan-version-sections']['version_requirements']['files'];assert len(p['extended-symbol-index']['imports'])==1
result={'status':'passed','calls':summary['calls'],'complete_reports':sum('evidence_id'in r for r in records),'typed_fixture_refusals':sum('typed_refusal'in r for r in records),'source_spans_verified':source_spans,'dynamic_rows_verified':dynamic_rows,'symbol_slots_examined':symbol_rows,'import_rows_verified':imports,'retained_evidence_records':len(ids),'whole_get_export_equal':True,'reader_regressions':4,'upstream_missing_tag_and_extended_index_controls_confirmed':True,'target_executed':False,'records':records}
(O/'mcp-independent-verification.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({k:v for k,v in result.items()if k!='records'}))
