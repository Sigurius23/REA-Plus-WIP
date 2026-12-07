"""Public CLI/MCP qualification inputs from the independent frozen byte oracle."""
import hashlib,json
from pathlib import Path
OUT=Path(__file__).resolve().parent;ROOT=OUT.parents[1]
raw=(OUT/'fixture-oracles.json').read_bytes();assert hashlib.sha256(raw).hexdigest()=='c3e0fed8d0f372cc1a6150f575d2479e9a6a820814321f8851d0fbee190e1931'
j=json.loads(raw);runtime=json.loads((OUT/'runtime-manifest.json').read_text())['runtime_root'];dest=OUT/'mcp-final';steps=[]
def add(label,name,args,success=True,**facts):steps.append({'label':label,'name':name,'arguments':args,'expect_success':success,**facts})
large=next(c for c in j['cases'] if c['id']=='raised-block-cap')
add('raised-block-cap-summary','inspect_byte_entropy',{**large['input'],'detail':'summary'},oracle={'case':large['id'],'kind':'summary'})
parent={'kind':'retained-evidence','evidence_id':{'$json_file':str(dest/'raised-block-cap-summary.evidence.json'),'select':['normalized_result','parent_evidence_id']}}
add('retained-summary','inspect_analysis_view',{'source':parent,'view':{'kind':'summary'}},oracle={'case':large['id'],'kind':'replay-summary'})
add('unsupported-facet','inspect_analysis_view',{'source':parent,'view':{'kind':'facet','facet':'linkage'}},False,oracle={'kind':'view-refusal'})
for case in j['cases']:
 if case['id']=='raised-block-cap':continue
 add(case['id'],'inspect_byte_entropy',case['input'],case['expected_success'],oracle={'case':case['id'],'kind':'complete' if case['expected_success'] else 'refusal'})
add('inline-summary','inspect_analysis_view',{'source':{'kind':'inline','evidence':{'$json_file':str(dest/'threshold-classification-after-rounding.evidence.json')}},'view':{'kind':'summary'}},oracle={'case':'threshold-classification-after-rounding','kind':'inline-summary'})
for label,values in [('nonpower-block',{'block_size':257}),('negative-offset',{'offset':-1}),('fractional-length',{'length':1.5}),('zero-budget',{'max_blocks':0})]:
 add(label,'inspect_byte_entropy',{'path':j['cases'][0]['input']['path'],**values},False,expect_input_valid=False,oracle={'kind':'schema-refusal'})
add('relative-path','inspect_byte_entropy',{'path':'relative.bin'},False,oracle={'kind':'path-refusal'})
add('retained-bundle','get_evidence_bundle',{},oracle={'kind':'bundle'})
add('export','export_evidence_bundle',{'path':str(OUT/'entropy-evidence.json')},oracle={'kind':'export'})
plan={'runtime_root':runtime,'output_dir':str(dest),'environment':{'REA_MCP_MAX_RESPONSE_BYTES':'10485760'},'steps':steps,'oracle_receipt_sha256':hashlib.sha256(raw).hexdigest(),'target_executed':False}
(OUT/'mcp-final.plan.json').write_text(json.dumps(plan,indent=2)+'\n');print({'calls':len(steps),'source_cases':len(j['cases'])})
