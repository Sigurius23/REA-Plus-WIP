"""Independent supplemental run-ranking oracle; original corpus stays frozen.

Every selected block is analytically either one repeated byte (entropy0) or all
256 byte values once (entropy8). Twenty-four alternating runs include varied
lengths, equal maxima, and a tie crossing the tenth-result cutoff.
"""
import hashlib,json
from decimal import Decimal,ROUND_HALF_UP,localcontext
from pathlib import Path
import tempfile

OUT=Path(__file__).resolve().parent
sha=lambda b:hashlib.sha256(b).hexdigest()
BASELINE='c3e0fed8d0f372cc1a6150f575d2479e9a6a820814321f8851d0fbee190e1931'
assert sha((OUT/'fixture-oracles.json').read_bytes())==BASELINE
assert not (OUT/'top-runs-oracles.json').exists(),'Do not overwrite a supplemental source seal.'
lengths=[6,5,6,4,7,3,6,2,6,1,6,5,6,7,6,3,6,2,6,1,6,5,6,4]
parts=[];blocks=[];runs=[];cursor=0
for index,count in enumerate(lengths):
    low=index%2==0;unit=b'Z'*256 if low else bytes(range(256));parts.append(unit*count)
    classification='low' if low else 'high'
    runs.append({'offset':cursor,'length':count*256,'classification':classification})
    for number in range(count):blocks.append({'offset':cursor+number*256,'length':256,'entropy':0 if low else 8})
    cursor+=count*256
data=b''.join(parts);assert len(data)==cursor
low_blocks=sum(lengths[::2]);high_blocks=sum(lengths[1::2]);counts=[high_blocks]*256;counts[90]+=low_blocks*256
assert sum(counts)==len(data)
with localcontext() as context:
    context.prec=64;n=Decimal(len(data))
    raw=(n*n.ln()-sum(Decimal(c)*Decimal(c).ln() for c in counts))/(n*Decimal(2).ln())
    file_entropy=float(raw.quantize(Decimal('0.0001'),rounding=ROUND_HALF_UP))
top=sorted(runs,key=lambda run:(-run['length'],run['offset']))[:10]
ranked=sorted(runs,key=lambda run:(-run['length'],run['offset']))
assert len(runs)>10 and ranked[9]['length']==ranked[10]['length']
assert ranked[9]['offset']<ranked[10]['offset']
assert len({r['length'] for r in top})>1
directory=Path(tempfile.mkdtemp(prefix='rea-byte-entropy-top-runs-'));path=directory/'alternating-runs.bin';path.write_bytes(data)
receipt={'version':1,'scope':'Independent supplemental source/run-ranking facts; no product/upstream imports or target execution',
  'original_frozen_oracle_sha256':BASELINE,'path':str(path),'bytes':len(data),'sha256':sha(data),
  'recipe':{'block_size':256,'run_lengths_in_blocks':lengths,'even_runs':'byte90 repeated','odd_runs':'counter0..255 repeated'},
  'counts':{str(i):c for i,c in enumerate(counts)},'file_entropy_decimal':str(raw),
  'input':{'path':str(path),'block_size':256},
  'expected':{'artifact':{'path':str(path),'bytes':len(data),'sha256':sha(data)},'block_size':256,
    'window':{'offset':0,'length':len(data)},'file_entropy':file_entropy,'thresholds':{'high':7.2,'low':1},
    'blocks':blocks,'runs':runs,'block_count':len(blocks),'run_count':len(runs),'top_runs':top},
  'cutoff_tie':{'last_included':ranked[9],'first_excluded':ranked[10]},
  'sources':[{'path':p.name,'bytes':len(p.read_bytes()),'sha256':sha(p.read_bytes()),'utf8':p.read_text()} for p in [OUT/'top_runs_fixture.py',OUT/'verify_top_runs.py']],
  'target_executed':False,'provider_invoked':False}
payload=(json.dumps(receipt,indent=2)+'\n').encode();(OUT/'top-runs-oracles.json').write_bytes(payload)
runtime=json.loads((OUT/'runtime-manifest.json').read_text())['runtime_root'];dest=OUT/'mcp-top-runs'
plan={'runtime_root':runtime,'output_dir':str(dest),'environment':{'REA_MCP_MAX_RESPONSE_BYTES':'10485760'},
  'oracle_receipt_sha256':sha(payload),'target_executed':False,'steps':[
    {'label':'summary-first','name':'inspect_byte_entropy','arguments':{**receipt['input'],'detail':'summary'},'expect_success':True},
    {'label':'retained-bundle','name':'get_evidence_bundle','arguments':{},'expect_success':True}]}
(OUT/'mcp-top-runs.plan.json').write_text(json.dumps(plan,indent=2)+'\n')
print(json.dumps({'binary_path':str(path),'bytes':len(data),'blocks':len(blocks),'runs':len(runs),'oracle_sha256':sha(payload),'top_ten_cutoff_tie_verified':True}))
