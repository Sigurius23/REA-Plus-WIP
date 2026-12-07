"""Independent inert byte-entropy source corpus. No REA+ or upstream imports.

Decimal natural-log count identity supplies the numerical oracle, independently
from the product's floating-point probability summation. Binary artifacts are
source data, never executable programs, and remain in an owned temporary root.
Only this source, recipes, source identities and JSON readbacks belong in Git.
"""
from __future__ import annotations
import argparse
from collections import Counter
from decimal import Decimal, ROUND_HALF_UP, localcontext
import hashlib
import json
from functools import lru_cache
from pathlib import Path
import tempfile

OUT = Path(__file__).resolve().parent
BLOCK = 65536
CAP = 32768
SHA = lambda data: hashlib.sha256(data).hexdigest()


def entropy(counts: dict[int, int], count: int) -> tuple[str, float]:
    return entropy_by_counts(tuple(sorted(counts.values())), count)


@lru_cache(maxsize=None)
def entropy_by_counts(values: tuple[int, ...], count: int) -> tuple[str, float]:
    if count == 0:
        return '0', 0.0
    assert sum(values) == count
    if len(set(values))==1 and len(values)&(len(values)-1)==0:
        value=len(values).bit_length()-1
        return str(value),float(value)
    with localcontext() as context:
        context.prec = 64
        n = Decimal(count)
        # H = (N ln N - sum(c ln c)) / (N ln 2).
        weighted = sum(Decimal(c) * Decimal(c).ln() for c in values if c)
        exact = (n*n.ln() - weighted) / (n*Decimal(2).ln())
        assert Decimal(0) <= exact <= Decimal(8)
        rounded = exact.quantize(Decimal('0.0001'), rounding=ROUND_HALF_UP)
        return str(exact), float(rounded)


def histogram(data: bytes) -> dict[int, int]:
    return dict(sorted(Counter(data).items()))


def distribution(counts: list[int]) -> bytes:
    assert len(counts) <= 256 and all(c >= 0 for c in counts)
    return b''.join(bytes([value])*count for value, count in enumerate(counts))


def high_counts(heavy: int) -> list[int]:
    base, remainder = divmod(BLOCK-heavy, 255)
    return [heavy]+[base+1]*remainder+[base]*(255-remainder)


def build_files() -> dict[str, tuple[bytes, dict]]:
    uniform = bytes(range(256))
    low_down = [32188, BLOCK-32188-1, 1]
    low_middle = [32294, BLOCK-32294-1, 1]
    high_middle = high_counts(12196)
    high_up = high_counts(12195)
    thresholds = (bytes(BLOCK) + distribution(low_down) +
        distribution(low_middle) + distribution(high_middle) +
        distribution(high_up) + uniform*256 + distribution(high_up) + b'Z'*128)
    return {
      'empty': (b'', {'kind':'literal-hex','hex':''}),
      'constant': (b'Z'*513, {'kind':'repeat-byte','byte':90,'count':513}),
      'binary': (bytes(512)+b'\xff'*512, {'kind':'concatenate','parts':[
        {'repeat_byte':0,'count':512},{'repeat_byte':255,'count':512}]}),
      'uniform': (uniform*300+uniform[:37], {'kind':'counter-256','cycles':300,'suffix_bytes':37}),
      'tiny-seven': (bytes(range(7)), {'kind':'literal-hex','hex':'00010203040506'}),
      'alphabet-sixteen': (bytes(range(16))*512, {'kind':'counter-16','cycles':512}),
      'nonaligned': (bytes(BLOCK)+uniform*512+bytes([0,255])*32768+b'Z'*257,
        {'kind':'concatenate','parts':[{'repeat_byte':0,'count':BLOCK},
          {'counter_256_cycles':512},{'hex':'00ff','cycles':32768},
          {'repeat_byte':90,'count':257}]}),
      'thresholds': (thresholds, {'kind':'65536-byte-block-distributions',
        'blocks':[{'counts':[BLOCK]}, {'counts':low_down}, {'counts':low_middle},
          {'counts':high_middle}, {'counts':high_up}, {'uniform256_cycles':256},
          {'counts':high_up}, {'repeat_byte':90,'count':128}]}),
      'over-default-cap': (uniform*(CAP+1), {'kind':'counter-256','cycles':CAP+1,'suffix_bytes':0}),
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--rematerialize', action='store_true', help='Write only fresh binaries plus a path-remap receipt, preserving frozen oracles.')
    args = parser.parse_args()
    directory = Path(tempfile.mkdtemp(prefix='rea-byte-entropy-oracles-'))
    files = build_files()
    if args.rematerialize:
        sealed = json.loads((OUT/'fixture-oracles.json').read_text())
        remaps = []
        for row in sealed['fixtures']:
            data, _ = files[row['id']]
            assert SHA(data) == row['sha256'] and len(data) == row['bytes']
            path = directory/row['filename']; path.write_bytes(data)
            remaps.append({'fixture':row['id'],'original_path':row['path'],
                'path':str(path),'sha256':row['sha256'],'bytes':row['bytes']})
        receipt = {'scope':'Exact source rematerialization at fresh owned paths; not old Evidence identity','remaps':remaps,
            'frozen_oracle_sha256':SHA((OUT/'fixture-oracles.json').read_bytes())}
        (directory/'path-remap.json').write_text(json.dumps(receipt,indent=2)+'\n')
        print(json.dumps({'binary_directory':str(directory),'path_remap':str(directory/'path-remap.json')}))
        return
    assert not (OUT/'fixture-oracles.json').exists(), 'Frozen source receipt must not be overwritten.'
    fixtures=[]
    for ident,(data,recipe) in files.items():
        filename = 'uniform δ with space.bin' if ident=='uniform' else ident+'.bin'
        path=directory/filename;path.write_bytes(data)
        exact, rounded=entropy(histogram(data),len(data))
        fixtures.append({'id':ident,'filename':filename,'path':str(path),'bytes':len(data),
          'sha256':SHA(data),'recipe':recipe,'counts':{str(k):v for k,v in histogram(data).items()},
          'file_entropy_decimal':exact,'file_entropy':rounded,
          'prefix_hex':data[:64].hex(),'suffix_hex':data[-64:].hex() if data else ''})
    by_id={row['id']:row for row in fixtures}
    cases=[]
    def case(ident:str, fixture:str, **selection):
        row=by_id[fixture]; data=files[fixture][0]
        block_size=selection.get('block_size',4096);offset=selection.get('offset',0)
        length=selection.get('length',len(data)-offset)
        max_blocks=selection.get('max_blocks',CAP)
        item={'id':ident,'fixture':fixture,'input':{'path':row['path'],**selection},
          'effective_input':{'path':row['path'],'block_size':block_size,'offset':offset,'length':length,'max_blocks':max_blocks}}
        if offset>len(data) or length>len(data)-offset:
            item['expected_success']=False;item['expected_failure_kind']='range';cases.append(item);return
        count=(length+block_size-1)//block_size
        if count>max_blocks:
            item['expected_success']=False;item['expected_failure_kind']='max_blocks';item['expected_block_count']=count;cases.append(item);return
        rows=[];runs=[];detailed=[]
        for position in range(offset,offset+length,block_size):
            block=data[position:min(position+block_size,offset+length)]
            counts=histogram(block);exact, rounded=entropy(counts,len(block))
            entry={'offset':position,'length':len(block),'entropy':rounded};rows.append(entry)
            if fixture=='thresholds':detailed.append({**entry,'entropy_decimal':exact,'counts':{str(k):v for k,v in counts.items()}})
            classification='high' if rounded>=7.2 else 'low' if rounded<=1 else None
            if classification:
                if runs and runs[-1]['classification']==classification and runs[-1]['offset']+runs[-1]['length']==position:
                    runs[-1]['length']+=len(block)
                else:runs.append({'offset':position,'length':len(block),'classification':classification})
        # Compact repeated rows preserve every numerical expectation without
        # expanding the 32769-block source receipt into several megabytes.
        series=rows
        if rows and all(r['length']==rows[0]['length'] and r['entropy']==rows[0]['entropy'] for r in rows):
            series={'representation':'repeated','count':len(rows),'first_offset':offset,
              'offset_stride':block_size,'length':rows[0]['length'],'entropy':rows[0]['entropy']}
        item.update({'expected_success':True,'expected':{
          'artifact':{'path':row['path'],'bytes':len(data),'sha256':row['sha256']},
          'block_size':block_size,'window':{'offset':offset,'length':length},
          'file_entropy':row['file_entropy'],'thresholds':{'high':7.2,'low':1.0},
          'blocks':series,'block_count':len(rows),'runs':runs},
          'threshold_source_counts':detailed})
        cases.append(item)
    case('empty-default','empty')
    case('constant-short-tail','constant',block_size=256)
    case('whole-file-versus-low-window','binary',block_size=256,length=512)
    case('uniform-unaligned-start','uniform',block_size=256,offset=17,length=65793)
    case('uniform-short-final-block','uniform',block_size=65536)
    case('tiny-short-block','tiny-seven')
    case('exact-four-bit-alphabet','alphabet-sixteen',block_size=256)
    case('unaligned-window-crosses-physical-read','nonaligned',block_size=65536,offset=17,length=131113)
    case('unaligned-4096-series','nonaligned',block_size=4096,offset=65533,length=131077)
    case('offset-past-64k-then-tail','nonaligned',block_size=256,offset=70003,length=192398)
    case('threshold-classification-after-rounding','thresholds',block_size=65536)
    case('explicit-zero-length-interior','nonaligned',offset=12345,length=0)
    case('implicit-zero-length-eof','uniform',offset=76837)
    case('explicit-zero-length-eof','uniform',offset=76837,length=0)
    case('over-default-block-cap','over-default-cap',block_size=256)
    case('raised-block-cap','over-default-cap',block_size=256,max_blocks=CAP+1)
    case('offset-beyond-file','uniform',offset=76838,length=0)
    case('length-beyond-file','uniform',offset=76836,length=2)
    assert len({c['id'] for c in cases})==len(cases)
    result={'version':1,'scope':'Independent inert source bytes and numerical oracles; no REA+ or target execution',
      'binary_directory':str(directory),'target_executed':False,'provider_invoked':False,
      'external_tools_installed_or_downloaded':False,'rounding':'Decimal 64-digit count-log identity, half-up to4 decimal places; product uses JS nonnegative Math.round semantics',
      'thresholds':{'high':7.2,'low':1.0},'default_max_blocks':CAP,
      'analytic_controls':{'empty':0,'constant':0,'binary':1,'alphabet-sixteen':4,
        'uniform256-full-block':8,'tiny-seven':'log2(7)'},
      'fixtures':fixtures,'cases':cases,
      'sources':[{'path':p.name,'bytes':len(p.read_bytes()),'sha256':SHA(p.read_bytes()),'utf8':p.read_text()} for p in [OUT/'build_oracles.py',OUT/'verify_oracles.py']],
      'claim_limits':['No compressed/encrypted classification, compiler identity or target runtime behavior is inferred.','File-wide statistics always cover the entire selected file; block/run series only cover the selected window.','The capacity case is a caller-budget refusal rather than a byte-format maximum.','Fixture paths carry identity. Rematerialized new paths require distinct source-path provenance.']}
    payload=(json.dumps(result,indent=2,ensure_ascii=False)+'\n').encode()
    (OUT/'fixture-oracles.json').write_bytes(payload)
    print(json.dumps({'fixtures':len(fixtures),'cases':len(cases),'positive_cases':sum(c['expected_success'] for c in cases),'expected_refusals':sum(not c['expected_success'] for c in cases),'sha256':SHA(payload),'binary_directory':str(directory)}))


if __name__=='__main__':main()
