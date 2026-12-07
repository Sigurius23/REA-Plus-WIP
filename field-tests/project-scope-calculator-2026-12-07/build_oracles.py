"""Independent Decimal cost oracle; no product imports, model calls or live prices."""
import copy,decimal,hashlib,json
from pathlib import Path
D=decimal.Decimal;decimal.getcontext().prec=120
O=Path(__file__).resolve().parent
R=lambda low,central=None,high=None:{'low':low,'central':low if central is None else central,'high':low if high is None else high}
zero=R('0');zt=R(0);axes=('low','central','high');buckets=('uncached_input','cached_input','cache_write','output')
base={'project':{'name':'Illustrative native feature','objective':'Trace and verify a source-bound feature','deliverables':['Feature report','Verification evidence'],'exclusions':['Live account tests'],'assumptions':['Tools already installed'],'unscoped_work':[]},'as_of':'2026-12-07','currency':'EUR','scenario_basis':{'low':'One direct routine per unit','central':'An additional alias and verification','high':'More indirection and repeated verification'},'labor_rates':[{'role':'analyst','hourly_rate':'100.1','as_of':'2026-12-01','source':'Illustrative caller rate, not market data'}],'model_rates':[{'model':'illustrative-model','per_tokens':1000000,'rates':{'uncached_input':'3','cached_input':'0.75','cache_write':'4','output':'12'},'as_of':'2026-12-02','source':'Illustrative caller rate card, not a provider quote'}],'work_packages':[{'id':'feature','title':'Trace feature','quantity':2,'unit':'feature','basis':{'method':'pilot','description':'Illustrative pilot assumption, not a measured real application','references':['caller:pilot-1']},'labor':[{'role':'analyst','hours_per_unit':R('1.25','2.5','5')}],'ai':[{'model':'illustrative-model','tokens_per_unit':{'uncached_input':R(10000,20000,30000),'cached_input':R(100000,150000,200000),'cache_write':R(2000,3000,4000),'output':R(5000,10000,20000)},'billing_basis':'Per feature: all root and delegated calls, retries, repeated context; cached/read/write disjoint, output includes reasoning'}],'other_cost_per_unit':R('0.1','0.2','0.3')}]}

def expected(i):
 sums={k:{'known_subtotal':{a:D(0) for a in axes},'unknowns':[]} for k in ('labor_hours','labor_cost','ai_api_cost','other_cost','combined_cost')};rows=[]
 roles={r['role']:r['hourly_rate'] for r in i['labor_rates']};models={r['model']:r['rates'] for r in i['model_rates']}
 for w in i['work_packages']:
  row={k:{'known_subtotal':{a:D(0) for a in axes},'unknowns':[]} for k in sums};q=D(w['quantity'])
  def unknown(k,c):row[k]['unknowns'].append({'package_id':w['id'],'component':c})
  for l in w['labor']:
   h=l['hours_per_unit'];rate=roles.get(l['role']);c='labor:'+l['role']
   if h is None:unknown('labor_hours',c);unknown('labor_cost',c);continue
   for a in axes:row['labor_hours']['known_subtotal'][a]+=D(h[a])*q
   if rate is None:
    if D(h['high'])!=0:unknown('labor_cost',c)
   else:
    for a in axes:row['labor_cost']['known_subtotal'][a]+=D(h[a])*D(rate)*q
  for l in w['ai']:
   for b in buckets:
    usage=l['tokens_per_unit'][b];rate=models.get(l['model'],{}).get(b);c='ai:'+l['model']+':'+b
    if usage is None:unknown('ai_api_cost',c);continue
    if rate is None:
     if usage['high']!=0:unknown('ai_api_cost',c)
    else:
     for a in axes:row['ai_api_cost']['known_subtotal'][a]+=D(usage[a])*D(rate)*q/D(1000000)
  if w['other_cost_per_unit'] is None:unknown('other_cost','other')
  else:
   for a in axes:row['other_cost']['known_subtotal'][a]=D(w['other_cost_per_unit'][a])*q
  for k in ('labor_cost','ai_api_cost','other_cost'):
   for a in axes:row['combined_cost']['known_subtotal'][a]+=row[k]['known_subtotal'][a]
   row['combined_cost']['unknowns']+=row[k]['unknowns']
  for k in sums:
   for a in axes:sums[k]['known_subtotal'][a]+=row[k]['known_subtotal'][a]
   sums[k]['unknowns']+=row[k]['unknowns']
  rows.append({'id':w['id'],**row})
 sums['combined_cost']['unknowns']+=[{'package_id':None,'component':'unscoped-work'} for _ in i['project']['unscoped_work']]
 spread=[{'package_id':r['id'],'known_cost_spread':r['combined_cost']['known_subtotal']['high']-r['combined_cost']['known_subtotal']['low'],'complete':not r['combined_cost']['unknowns']} for r in rows];spread.sort(key=lambda r:r['known_cost_spread'],reverse=True)
 def stringify(v):
  if isinstance(v,D):return format(v,'f').rstrip('0').rstrip('.') if '.' in format(v,'f') else str(v)
  if isinstance(v,list):return [stringify(x) for x in v]
  if isinstance(v,dict):
   r={k:stringify(x) for k,x in v.items()}
   if 'unknowns' in v:r['complete']=not v['unknowns']
   return r
  return v
 return stringify({**sums,'work_packages':rows,'range_contributions':spread})

cases=[]
def case(name,mutate=None,accept=True):
 i=copy.deepcopy(base)
 if mutate:mutate(i)
 c={'id':name,'input':i,'expected_success':accept}
 if accept:c['expected']=expected(i)
 cases.append(c);return i
case('both-estimates')
case('no-rates-known-hours',lambda i:(i.update(labor_rates=[],model_rates=[])))
case('unknown-hours',lambda i:i['work_packages'][0]['labor'][0].update(hours_per_unit=None))
case('unknown-usage-bucket',lambda i:i['work_packages'][0]['ai'][0]['tokens_per_unit'].update(output=None))
case('unknown-other',lambda i:i['work_packages'][0].update(other_cost_per_unit=None))
case('missing-cache-price',lambda i:i['model_rates'][0]['rates'].update(cached_input=None))
case('explicit-unknown-hourly-rate',lambda i:i['labor_rates'][0].update(hourly_rate=None))
case('unscoped-work',lambda i:i['project']['unscoped_work'].append('Unknown vendor library behavior'))
def empty(i):
 i['labor_rates']=[];i['model_rates']=[];i['work_packages'][0].update(labor=[],ai=[],other_cost_per_unit=copy.deepcopy(zero))
case('explicit-no-work-cost',empty)
def zerousage(i):
 i['labor_rates']=[];i['model_rates']=[];w=i['work_packages'][0];w['labor'][0]['hours_per_unit']=copy.deepcopy(zero);w['ai'][0]['tokens_per_unit']={b:copy.deepcopy(zt) for b in buckets};w['other_cost_per_unit']=copy.deepcopy(zero)
case('zero-usage-needs-no-price',zerousage)
case('explicit-zero-rates',lambda i:(i['labor_rates'][0].update(hourly_rate='0'),i['model_rates'][0].update(rates={b:'0' for b in buckets})))
def tiny(i):
 i['labor_rates'][0]['hourly_rate']='0.000000001';i['model_rates'][0]['rates']={b:'0.000000001' for b in buckets};w=i['work_packages'][0];w['quantity']=1;w['labor'][0]['hours_per_unit']=R('0.000000001');w['ai'][0]['tokens_per_unit']={b:R(1) for b in buckets};w['other_cost_per_unit']=R('0.000000001')
case('exact-subcent-arithmetic',tiny)
def big(i):
 i['labor_rates'][0]['hourly_rate']='999999999999999999.999999999';i['model_rates'][0]['rates']={b:'999999999999999999.999999999' for b in buckets};w=i['work_packages'][0];w['quantity']=9007199254740991;w['labor'][0]['hours_per_unit']=R('999999999999999999.999999999');w['ai'][0]['tokens_per_unit']={b:R(9007199254740991) for b in buckets}
case('large-exact-values',big)
def multiple(i):
 w=copy.deepcopy(i['work_packages'][0]);w['id']='verification';w['title']='Independent verification';w['quantity']=3;i['work_packages'].append(w)
case('quantity-and-contributions',multiple)
def whitespace(i):
 i['project']['name']='  Project Δ  ';i['labor_rates'][0]['role']=' analyst ';i['work_packages'][0]['labor'][0]['role']=' analyst ';i['model_rates'][0]['source']=' https://example.invalid/rate?token=caller-text ';i['work_packages'][0]['basis']['references']=['caller:ß']
case('preserve-caller-identity',whitespace)
def allunknown(i):
 i['labor_rates']=[];i['model_rates']=[];w=i['work_packages'][0];w['labor'][0]['hours_per_unit']=None;w['ai'][0]['tokens_per_unit']={b:None for b in buckets};w['other_cost_per_unit']=None;i['project']['unscoped_work']=['Unquantified dependency']
case('all-unknown',allunknown)
case('rate-after-estimate',lambda i:i['model_rates'][0].update(as_of='2026-12-08'),False)
case('invalid-calendar-date',lambda i:i.update(as_of='2026-02-30'),False)
case('invalid-currency',lambda i:i.update(currency='usd'),False)
case('duplicate-package',lambda i:i['work_packages'].append(copy.deepcopy(i['work_packages'][0])),False)
case('duplicate-rate',lambda i:i['model_rates'].append(copy.deepcopy(i['model_rates'][0])),False)
case('duplicate-role-rate',lambda i:i['labor_rates'].append(copy.deepcopy(i['labor_rates'][0])),False)
case('duplicate-package-model',lambda i:i['work_packages'][0]['ai'].append(copy.deepcopy(i['work_packages'][0]['ai'][0])),False)
case('duplicate-package-role',lambda i:i['work_packages'][0]['labor'].append(copy.deepcopy(i['work_packages'][0]['labor'][0])),False)
case('zero-quantity',lambda i:i['work_packages'][0].update(quantity=0),False)
case('unordered-hours',lambda i:i['work_packages'][0]['labor'][0].update(hours_per_unit=R('3','2','4')),False)
case('unordered-tokens',lambda i:i['work_packages'][0]['ai'][0]['tokens_per_unit'].update(output=R(3,2,4)),False)
case('decimal-exponent',lambda i:i['work_packages'][0]['labor'][0]['hours_per_unit'].update(low='1e-3'),False)
case('malformed-decimal',lambda i:i['work_packages'][0]['labor'][0]['hours_per_unit'].update(low='abc'),False)
case('negative-rate',lambda i:i['model_rates'][0]['rates'].update(output='-1'),False)
case('excess-decimal-precision',lambda i:i['labor_rates'][0].update(hourly_rate='0.0000000001'),False)
case('unsafe-token-number',lambda i:i['work_packages'][0]['ai'][0]['tokens_per_unit'].update(output=R(9007199254740992)),False)
case('double-counted-reasoning-field',lambda i:i['work_packages'][0]['ai'][0]['tokens_per_unit'].update(reasoning=R(100)),False)
case('unsupported-pricing-unit',lambda i:i['model_rates'][0].update(per_tokens=1000),False)
case('blank-scope',lambda i:i['project'].update(objective='   '),False)
case('missing-deliverables',lambda i:i['project'].update(deliverables=[]),False)
# Hand arithmetic cross-checks, independent of the per-package oracle loop.
e=cases[0]['expected'];assert e['labor_hours']['known_subtotal']==R('2.5','5','10');assert e['labor_cost']['known_subtotal']==R('250.25','500.5','1001');assert e['ai_api_cost']['known_subtotal']==R('0.346','0.609','0.992');assert e['combined_cost']['known_subtotal']==R('250.796','501.509','1002.592')
e=next(c for c in cases if c['id']=='exact-subcent-arithmetic')['expected'];assert e['labor_cost']['known_subtotal']['central']=='0.000000000000000001';assert e['ai_api_cost']['known_subtotal']['central']=='0.000000000000004'
receipt={'version':1,'calculator':'Python standard-library Decimal, precision120; no product imports','rates':'Illustrative, caller-authored; no current provider/market price assertions','target_executed':False,'network_requests':0,'cases':cases}
f=O/'fixture-oracles.json';assert not f.exists();f.write_text(json.dumps(receipt,indent=2,ensure_ascii=False)+'\n');print(json.dumps({'cases':len(cases),'accepted':sum(c['expected_success'] for c in cases),'sha256':hashlib.sha256(f.read_bytes()).hexdigest()}));(O/'example-input.json').write_text(json.dumps(base,indent=2)+'\n')
