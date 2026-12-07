"""Compare pre-product LLVM observations of real vendor images with public Evidence."""
from pathlib import Path
import json,re
O=Path(__file__).resolve().parent;load=lambda p:json.loads(Path(p).read_text());records=[]
for f in load(O/'vendor-oracles.json')['fixtures']:
 llvm=f['llvm_readelf'];assert llvm['exit_code']==0;label=f['id'].replace('+','p');report=load(O/'mcp-final'/(label+'.evidence.json'))['normalized_result'];text=llvm['stdout'];needed=re.findall(r'\(NEEDED\).*?\[([^\]]*)\]',text);assert needed==[n['name']['text']for n in report['needed']]
 expected=[]
 for match in re.finditer(r'^\s*(\d+):\s+[0-9a-fA-F]+\s+\d+\s+\S+\s+\S+\s+\S+\s+UND\s+(\S+)\s*$',text,re.M):
  index=int(match[1]);name=match[2]
  if index==0:continue
  symbol,sep,version=name.partition('@');expected.append((index,symbol,version.lstrip('@')if sep else None))
 actual=[(v['symbol_index'],v['name']['text'],v['version']['name']if v['version']['status']=='resolved'else None)for v in report['imports']];assert expected==actual,(f['id'],len(expected),len(actual))
 records.append({'fixture':f['id'],'needed':len(needed),'whole_undefined_symbol_name_and_version_rows':len(actual),'llvm_exit_code':0,'source_sha256':f['sha256']})
r={'status':'passed','target_executed':False,'reader':'Installed LLVM 23.1.6 llvm-readelf, captured before product output','libraries':3,'imports':sum(x['whole_undefined_symbol_name_and_version_rows']for x in records),'records':records};(O/'vendor-llvm-verification.json').write_text(json.dumps(r,indent=2)+'\n');print(json.dumps(r))
