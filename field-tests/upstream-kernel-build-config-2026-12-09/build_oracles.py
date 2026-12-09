"""Independent RFC1952/IKCFG and boot-header carriers; no product imports or target execution."""
from pathlib import Path
import hashlib, json, struct, subprocess, zlib
O=Path(__file__).resolve().parent; R=O.parents[1]
D=R/'rea-local/.cache/kernel-build-config-inputs-2026-12-09';D.mkdir(exist_ok=True)
assert not (O/'oracles.json').exists()
LLVM=Path('/opt/homebrew/opt/llvm/bin')
sha=lambda b:hashlib.sha256(b).hexdigest()
config=b'# fixture, not a Linux kernel build\nCONFIG_IKCONFIG=y\nCONFIG_DRIVER=m\n# CONFIG_UNUSED is not set\nCONFIG_DUP=1\nCONFIG_DUP=0xFF\nCONFIG_PATH="a\\\\b\\\"c"\nCONFIG_NEG=-7\nCONFIG_HEX=F0\nCONFIG_UNICODE="'+ '\u2028'.encode()+b'"\n'
options=[['CONFIG_IKCONFIG','y','y'],['CONFIG_DRIVER','m','m'],['CONFIG_UNUSED','not_set',None],['CONFIG_DUP','number','1'],['CONFIG_DUP','number','0xFF'],['CONFIG_PATH','string','a\\b"c'],['CONFIG_NEG','number','-7'],['CONFIG_HEX','number','F0'],['CONFIG_UNICODE','string','\u2028']]
banner=b'Linux version 6.12.0-fixture (builder@host) (Clang fixture compiler) #1 fixture\0'

def gzip_member(data, name=None, extra=b'', comment=None, hcrc=False, reserved=0):
    flags=(4 if extra else 0)|(8 if name else 0)|(16 if comment else 0)|(2 if hcrc else 0)|reserved
    head=b'\x1f\x8b\x08'+bytes([flags])+bytes(4)+b'\x00\x03'
    if extra:head+=struct.pack('<H',len(extra))+extra
    if name:head+=name+b'\0'
    if comment:head+=comment+b'\0'
    if hcrc:head+=struct.pack('<H',zlib.crc32(head)&0xffff)
    co=zlib.compressobj(9,zlib.DEFLATED,-15);body=co.compress(data)+co.flush()
    return head+body+struct.pack('<II',zlib.crc32(data),len(data)&0xffffffff)

def blob(data=config, **kw):return b'IKCFG_ST'+gzip_member(data,**kw)+b'IKCFG_ED'
def bz(member, declared=None, version=0x0208):
    off=5*512+19;b=bytearray(off);b[0x202:0x206]=b'HdrS';struct.pack_into('<H',b,0x206,version);struct.pack_into('<II',b,0x248,19,len(member) if declared is None else declared)
    return bytes(b)+member

fixtures=[];cases=[]
def record(id,data,expected=None,success=True,recipe=None,**overrides):
    p=D/(id+'.bin')
    if recipe:
        with p.open('wb')as f:
            f.truncate(recipe['bytes'])
            for row in recipe['writes']:f.seek(row['offset']);f.write(bytes.fromhex(row['hex']))
        b=p.read_bytes()
    else:p.write_bytes(data);b=data
    f={'id':id,'path':str(p),'bytes':len(b),'sha256':sha(b),'recipe':recipe} if recipe else {'id':id,'path':str(p),'bytes':len(b),'sha256':sha(b),'hex':b.hex()}
    fixtures.append(f);cases.append({'id':id,'input':{'path':str(p),**overrides},'expected_success':success,'expected':expected or {}})
    return p

record('raw',banner+blob(),{'status':'present','coverage':'complete','options':options,'config_sha256':sha(config),'banner':'present'})
record('gzip-options',blob(name=b'IKCFG_ED-inside-name',extra=b'EXTRA',comment=b'comment',hcrc=True),{'status':'present','coverage':'complete','config_sha256':sha(config)})
record('empty',b'',{'status':'absent','coverage':'complete','banner':'absent'})
record('literal',b'literal IKCFG_ST no gzip\0Linux version fake\0',{'status':'absent','coverage':'complete'})
record('padding',bytes(65531)+banner+blob(),{'status':'present','coverage':'complete'})
record('marker-window',bytes(1048572)+blob(),{'status':'present','coverage':'complete'})
member=gzip_member(config);bad=bytearray(member);bad[-8]^=1
record('bad-crc',b'IKCFG_ST'+bytes(bad)+b'IKCFG_ED',{'status':'malformed','coverage':'unknown','reason':'config_gzip_invalid'})
bad=bytearray(member);bad[-4]^=1
record('bad-isize',b'IKCFG_ST'+bytes(bad)+b'IKCFG_ED',{'status':'malformed','coverage':'unknown'})
record('reserved-flags',blob(reserved=0x20),{'status':'malformed','coverage':'unknown'})
bad=bytearray(gzip_member(config,hcrc=True));bad[10]^=1
record('bad-fhcrc',b'IKCFG_ST'+bytes(bad)+b'IKCFG_ED',{'status':'malformed','coverage':'unknown'})
record('bad-utf8',blob(b'CONFIG_X="\xff"\n'),{'status':'malformed','coverage':'unknown','reason':'config_text_invalid'})
record('bad-grammar',blob(b'not config text\n'),{'status':'malformed','coverage':'unknown'})
record('bad-escape',blob(b'CONFIG_X="bad\\n"\n'),{'status':'malformed','coverage':'unknown'})
record('comment-only',blob(b'# only a comment\n'),{'status':'malformed','coverage':'unknown'})
record('truncated',b'IKCFG_ST'+member[:-5],{'status':'incomplete','coverage':'partial','reason':'config_gzip_truncated'})
record('end-prefix',b'IKCFG_ST'+member+b'IKCF',{'status':'incomplete','coverage':'partial'})
record('wrong-end',b'IKCFG_ST'+member+b'NOT_AN_END',{'status':'absent','coverage':'complete'})
record('decoy-then-valid',blob(b'not a config\n')+blob(),{'status':'present','coverage':'complete'})
record('candidate-cap',blob(b'invalid text\n')*16+blob(),{'status':'incomplete','coverage':'partial','stopped_by':'max_candidates'})
record('oversize-then-valid',blob(b'CONFIG_BIG="'+b'x'*1000+b'"\n')+blob(b'CONFIG_OK=y\n'),{'status':'present','coverage':'partial'},max_config_bytes=64)
record('total-work',blob(b'\xff\xfe')+blob(b'CONFIG_OK=y\n'),{'status':'incomplete','coverage':'partial','stopped_by':'max_total_config_bytes','spent':8},max_total_config_bytes=8)
record('crlf',blob(b'CONFIG_X=y\r\n# CONFIG_OFF is not set\r\n'),{'status':'present','coverage':'complete'})
record('bom',blob(b'\xef\xbb\xbfCONFIG_X=y\n'),{'status':'present','coverage':'complete'})
longbanner=b'Linux version 6.12 (builder) (compiler) #1 '+b'x'*600+b'\0'
record('long-banner',longbanner+blob(),{'status':'present','coverage':'partial','banner':'unknown','omitted_banners':1})
record('long-nondigit',b'Linux version fake '+b'x'*600+b'\0',{'status':'absent','coverage':'complete','banner':'absent'})
record('placeholder-banner',b'Linux version 6.12 (builder) (compiler) #BUILD_SALT\0'+banner+blob(),{'status':'present','coverage':'complete'})
inner=banner+blob();compressed=gzip_member(inner)
record('bzimage',bz(compressed),{'status':'present','coverage':'complete','payload':'inflated','space':'inflated_payload','config_sha256':sha(config),'inflated_sha256':sha(inner)})
record('bz-old-header',bz(compressed,version=0x0207),{'status':'incomplete','coverage':'unknown','payload':'unavailable'})
record('bz-outside',bz(compressed,declared=len(compressed)+200),{'status':'incomplete','coverage':'unknown','payload':'truncated'})
record('bz-short-gzip',bz(compressed[:-5]),{'status':'incomplete','coverage':'unknown','payload':'truncated'})
bad=bytearray(compressed);bad[-8]^=1
record('bz-bad-crc',bz(bytes(bad)),{'status':'incomplete','coverage':'unknown','payload':'malformed'})
record('bz-xz',bz(bytes.fromhex('fd377a585a00')),{'status':'unsupported','coverage':'unsupported','payload':'unsupported'})
record('bz-unknown',bz(b'unknown-payload'),{'status':'unsupported','coverage':'unsupported'})
for id,magic in [('whole-gzip',compressed),('whole-xz',bytes.fromhex('fd377a585a00')),('whole-zstd',bytes.fromhex('28b52ffd')),('whole-lz4',bytes.fromhex('02214c18')),('whole-bzip2',b'BZh'),('whole-lzma',bytes.fromhex('5d0000')),('whole-lzo',bytes.fromhex('894c5a'))]:record(id,magic,{'status':'unsupported','coverage':'unsupported'})
# Sparse source controls retain an exact write recipe instead of hundreds of MiB of hex.
size=96*1024*1024;record('sparse-large',None,{'status':'present','coverage':'complete','config_sha256':sha(config)},recipe={'bytes':size,'writes':[{'offset':1048572,'hex':blob().hex()},{'offset':size-len(banner),'hex':banner.hex()}]},max_file_bytes=128*1024*1024)
stored=48*1024*1024;header=bz(compressed,declared=stored)[:5*512+19]
record('bz-padded-large',None,{'status':'present','coverage':'complete','payload':'inflated','inflated_sha256':sha(inner)},recipe={'bytes':len(header)+stored,'writes':[{'offset':0,'hex':header.hex()},{'offset':len(header),'hex':compressed.hex()}]})
# Real compiler output contains the same inert, independently specified declarations.
source=O/'fixture.c';source.write_text('/* Inert metadata fixture; not a kernel build. Never linked or executed. */\n__attribute__((used,section(".rodata"))) const unsigned char metadata[] = {'+','.join(str(v)for v in banner+blob())+'};\n')
for id,triple in [('clang-x64','x86_64-linux-gnu'),('clang-ppc','powerpc-linux-gnu')]:
    p=D/(id+'.o');argv=[str(LLVM/'clang'),'--target='+triple,'-O1','-ffreestanding','-c',str(source),'-o',str(p)];r=subprocess.run(argv,capture_output=True,text=True);assert r.returncode==0,r.stderr
    record(id,p.read_bytes(),{'status':'present','coverage':'complete','config_sha256':sha(config),'banner':'present'})
    rows=subprocess.run([str(LLVM/'llvm-readelf'),'-h','-S','-x','.rodata',str(D/(id+'.bin'))],capture_output=True,text=True)
    (O/(id+'.producer.json')).write_text(json.dumps({'argv':argv,'compile_stderr':r.stderr,'llvm_readelf_exit':rows.returncode,'llvm_readelf':rows.stdout+rows.stderr,'target_executed':False},indent=2)+'\n')
base=next(f for f in fixtures if f['id']=='raw')
for id,args,success,expected in [
 ('entry-budget',{'max_entries':2},False,{}),('config-budget',{'max_config_bytes':8},False,{}),('decoded-budget',{'max_decoded_bytes':1},False,{}),('file-budget',{'max_file_bytes':1},False,{}),('compressed-budget',{'max_compressed_bytes':12},False,{}),
 ('page',{'offset':2,'limit':3},True,{'status':'present','coverage':'complete','returned':3}),('past-page',{'offset':999,'limit':3},True,{'status':'present','coverage':'complete','returned':0}),('exact-name',{'name':'CONFIG_DUP'},True,{'status':'present','coverage':'complete','returned':2}),('missing-name',{'name':'CONFIG_MISSING'},True,{'status':'present','coverage':'complete','returned':0}),('zero-candidates',{'max_candidates':0},True,{'status':'incomplete','coverage':'partial','stopped_by':'max_candidates'}),('zero-total',{'max_total_config_bytes':0},True,{'status':'incomplete','coverage':'partial','stopped_by':'max_total_config_bytes'})]:cases.append({'id':id,'input':{'path':base['path'],**args},'expected_success':success,'expected':expected})
for id,fixture,args,expected in [
 ('candidate-raised','candidate-cap',{'max_candidates':17},{'status':'present','coverage':'complete'}),('oversize-raised','oversize-then-valid',{'max_config_bytes':2048},{'status':'present','coverage':'complete'}),('total-raised','total-work',{'max_total_config_bytes':64},{'status':'present','coverage':'complete'}),('banner-raised','long-banner',{'max_banner_bytes':1024},{'status':'present','coverage':'complete','banner':'present'}),('sparse-default-budget','sparse-large',{},{}),('payload-budget','bzimage',{'max_payload_bytes':8},{}),('payload-compressed-budget','bzimage',{'max_compressed_bytes':12},{})]:
    f=next(f for f in fixtures if f['id']==fixture);cases.append({'id':id,'input':{'path':f['path'],**args},'expected_success':id not in ['sparse-default-budget','payload-budget','payload-compressed-budget'],'expected':expected})
probe=subprocess.run(['/usr/bin/gzip','-dc'],input=member,capture_output=True);assert probe.returncode==0 and probe.stdout==config
receipt={'schema':1,'scope':'authored byte carriers and two inert Clang objects; no kernel build, boot, target execution or runtime configuration claim','fixtures':fixtures,'cases':cases,'config_hex':config.hex(),'config_sha256':sha(config),'options':options,'system_gzip':{'argv':['/usr/bin/gzip','-dc'],'exit_code':probe.returncode,'stdout_sha256':sha(probe.stdout)},'python_zlib':zlib.ZLIB_RUNTIME_VERSION,'target_executed':False}
(O/'oracles.json').write_text(json.dumps(receipt,indent=2)+'\n');print({'fixtures':len(fixtures),'cases':len(cases),'receipt_sha256':sha((O/'oracles.json').read_bytes())})
