"""Independent readback via direct byte bins and floating probability sums.

This does not import the producer, product, or upstream. Byte reconstruction from
recipes is separate from the producer's builders; source digests, exact window
coverage and rounding-sensitive boundaries are verified before freezing use.
"""
from __future__ import annotations
import hashlib
import json
import math
from pathlib import Path

OUT=Path(__file__).resolve().parent
sha=lambda b:hashlib.sha256(b).hexdigest()


def payload(recipe:dict)->bytes:
    kind=recipe['kind']
    if kind=='literal-hex':return bytes.fromhex(recipe['hex'])
    if kind=='repeat-byte':return bytes([recipe['byte']])*recipe['count']
    if kind=='counter-256':return bytes(range(256))*recipe['cycles']+bytes(range(recipe['suffix_bytes']))
    if kind=='counter-16':return bytes(range(16))*recipe['cycles']
    if kind=='concatenate':
        rows=[]
        for r in recipe['parts']:
            if 'repeat_byte' in r:rows.append(bytes([r['repeat_byte']])*r['count'])
            elif 'counter_256_cycles' in r:rows.append(bytes(range(256))*r['counter_256_cycles'])
            else:rows.append(bytes.fromhex(r['hex'])*r['cycles'])
        return b''.join(rows)
    assert kind=='65536-byte-block-distributions'
    blocks=[]
    for r in recipe['blocks']:
        if 'counts' in r:
            block=bytearray()
            for value,count in enumerate(r['counts']):block.extend([value]*count)
            blocks.append(bytes(block))
        elif 'uniform256_cycles' in r:blocks.append(bytes(range(256))*r['uniform256_cycles'])
        else:blocks.append(bytes([r['repeat_byte']])*r['count'])
    return b''.join(blocks)


def independent(data:bytes):
    bins=[0]*256
    for byte in data:bins[byte]+=1
    n=len(data)
    h=math.fsum(-(c/n)*math.log2(c/n) for c in bins if c) if n else 0
    rounded=math.floor(h*10000+0.5)/10000
    return bins,h,rounded


def expand_blocks(series):
    if isinstance(series,list):return series
    assert series['representation']=='repeated'
    return [{'offset':series['first_offset']+i*series['offset_stride'],
      'length':series['length'],'entropy':series['entropy']} for i in range(series['count'])]


def main():
    path=OUT/'fixture-oracles.json';sealed=path.read_bytes();j=json.loads(sealed)
    assert not j['target_executed'] and not j['provider_invoked']
    files={};readbacks=[]
    for f in j['fixtures']:
        data=Path(f['path']).read_bytes();assert data==payload(f['recipe'])
        assert len(data)==f['bytes'] and sha(data)==f['sha256']
        counts,raw,rounded=independent(data)
        assert {str(i):c for i,c in enumerate(counts) if c}==f['counts']
        assert rounded==f['file_entropy'] and abs(raw-float(f['file_entropy_decimal']))<1e-12
        files[f['id']]=data
        readbacks.append({'fixture':f['id'],'bytes':len(data),'sha256':sha(data),'file_entropy':rounded})
    # Analytic identities don't depend on either numerical implementation.
    for ident,h in [('empty',0),('constant',0),('binary',1),('alphabet-sixteen',4)]:
        f=next(f for f in j['fixtures'] if f['id']==ident);assert f['file_entropy']==h
    assert independent(bytes(range(256)))[2]==8
    assert abs(independent(files['tiny-seven'])[1]-math.log2(7))<1e-14
    results=[];decoded_blocks=0;thresholds=[]
    for c in j['cases']:
        data=files[c['fixture']];i=c['effective_input'];offset=i['offset'];length=i['length'];size=i['block_size']
        requested=(length+size-1)//size
        if not c['expected_success']:
            if c['expected_failure_kind']=='max_blocks':assert requested>i['max_blocks'] and requested==c['expected_block_count']
            else:assert offset>len(data) or length>len(data)-offset
            results.append({'case':c['id'],'expected_failure_kind':c['expected_failure_kind']});continue
        e=c['expected'];rows=expand_blocks(e['blocks']);expected_positions=list(range(offset,offset+length,size))
        assert [r['offset'] for r in rows]==expected_positions and len(rows)==e['block_count']==requested
        cursor=offset;runs=[];numeric_cache={}
        for row in rows:
            n=min(size,offset+length-cursor);block=data[cursor:cursor+n]
            assert row['length']==n and row['offset']==cursor
            # Repeated counter data can be evaluated once without weakening
            # every block's exact byte-range comparison.
            signature=sha(block)
            if signature not in numeric_cache:numeric_cache[signature]=independent(block)
            counts,raw,rounded=numeric_cache[signature];assert row['entropy']==rounded
            classification='high' if rounded>=7.2 else 'low' if rounded<=1 else None
            if classification:
                if runs and runs[-1]['classification']==classification and runs[-1]['offset']+runs[-1]['length']==cursor:runs[-1]['length']+=n
                else:runs.append({'offset':cursor,'length':n,'classification':classification})
            if c['fixture']=='thresholds':thresholds.append({'offset':cursor,'unrounded_entropy':raw,'rounded_entropy':rounded,'classification':classification})
            cursor+=n;decoded_blocks+=1
        assert cursor==offset+length and runs==e['runs']
        assert independent(data)[2]==e['file_entropy']
        results.append({'case':c['id'],'blocks':len(rows),'runs':len(runs),'selected_bytes':length})
    assert any(t['unrounded_entropy']<7.2 and t['rounded_entropy']==7.2 and t['classification']=='high' for t in thresholds)
    assert any(t['unrounded_entropy']>1 and t['rounded_entropy']==1 and t['classification']=='low' for t in thresholds)
    assert any(t['rounded_entropy']==1.0001 and t['classification'] is None for t in thresholds)
    assert any(t['rounded_entropy']==7.1999 and t['classification'] is None for t in thresholds)
    report={'status':'passed','oracle_receipt_sha256':sha(sealed),'fixtures':len(files),'cases':len(results),
      'independently_read_blocks':decoded_blocks,'threshold_checks':thresholds,'source_readbacks':readbacks,'case_checks':results,
      'producer_imported':False,'production_or_upstream_imported':False,'target_executed':False}
    (OUT/'oracle-readback.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps({k:v for k,v in report.items() if k not in ['source_readbacks','case_checks','threshold_checks']}))


if __name__=='__main__':main()
