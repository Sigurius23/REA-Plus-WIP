"""A nonexistent target must not mask malformed instruction-search inputs."""
from pathlib import Path
import json,os,subprocess
O=Path(__file__).resolve().parent;runtime=Path(json.loads((O/'runtime-manifest.json').read_text())['runtime_root']);out=O/'cli-inputs';out.mkdir()
cli=str(runtime/'scripts/rea.mjs');node='/Users/sigur/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node';rows=[]
for label,flags in [('missing-query',[]),('invalid-scalar',['--scalar','18446744073709551616']),('orphan-mask',['--scalar-mask','0xff']),('scope-conflict',['--mnemonic','ret','--procedure','main','--start','0x10'])]:
 argv=[node,cli,'search-instructions',str(out/'target-does-not-exist'),'--provider','ghidra',*flags,'--json'];r=subprocess.run(argv,env={'PATH':os.environ['PATH'],'REA_LOG_LEVEL':'silent'},capture_output=True,text=True,timeout=60)
 (out/(label+'.stdout.json')).write_text(r.stdout);(out/(label+'.stderr')).write_text(r.stderr);value=json.loads(r.stdout);error=value.get('error',value);error=error if isinstance(error,dict) else value;assert error['code']=='invalid_request',(label,value);assert error.get('operation',error.get('details',{}).get('operation'))=='search_instructions',(label,error)
 rows.append({'label':label,'argv':argv,'exit_code':r.returncode,'error_code':error['code'],'target_exists':False})
(out/'verification.json').write_text(json.dumps({'status':'passed','calls':rows,'target_executed':False},indent=2)+'\n');print(json.dumps({'status':'passed','calls':len(rows)}))
