import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const out=dirname(fileURLToPath(import.meta.url));
const manifest=JSON.parse(await readFile(join(out,'runtime-manifest.json'),'utf8'));
const runtime=manifest.runtime_root;
const producer=JSON.parse(await readFile(join(out,'qualification-final05/producer.json'),'utf8'));
const {parseEvidence}=await import(pathToFileURL(runtime+'/dist/domain/evidence.js'));
const {createVerifierRun,completeVerifierRun}=await import(pathToFileURL(runtime+'/scripts/lib/verifier-run.mjs'));
const run=createVerifierRun(), records=[];
const dest=join(out,'cli-budgets-final05b');await mkdir(dest);
let fatal;
try {
 for(const architecture of ['x86_64','arm64']) {
  const directory=join(producer.scratch,architecture),binary=join(directory,'fixture.dylib');
  const declarations='struct rea_bounded { int x; };';
  for(const [label,bound,success] of [['length-refused',declarations.length-1,false],['exact-length',declarations.length,true]]) {
   const args=[runtime+'/scripts/rea.mjs','define-native-data-types',binary,declarations,'--declarations-max-utf16',String(bound),'--provider','ghidra','--json'];
   const options={env:{PATH:process.env.PATH,JAVA_HOME:'/opt/homebrew/Cellar/openjdk/27/libexec/openjdk.jdk/Contents/Home',GHIDRA_INSTALL_DIR:'/opt/homebrew/Cellar/ghidra/12.1.4/libexec',REA_GHIDRA_STARTUP_TIMEOUT_MS:'330000',REA_GHIDRA_SEED_FILE:join(directory,'seeds.tsv'),REA_LOG_LEVEL:'silent',REA_PROCESS_RUN_ID:run.run_id},timeout:390000,maxBuffer:16*1024*1024};
   let result,code=0;try{result=await promisify(execFile)(process.execPath,args,options);}catch(error){result=error;code=error.code;}
   await writeFile(join(dest,architecture+'-'+label+'.json'),result.stdout);await writeFile(join(dest,architecture+'-'+label+'.stderr'),result.stderr);
   const value=JSON.parse(result.stdout),expected=JSON.parse(await readFile(join(out,'qualification-final05',architecture,'ephemeral',label+'.reply.json'),'utf8'));
   if(success){assert.equal(code,0);assert.deepEqual(parseEvidence(value),expected.structuredContent);}
   else{assert.notEqual(code,0);const e=JSON.parse(expected.content.find(b=>b.type==='text').text).error;const projection=value.error && typeof value.error==='object'?value.error:Object.fromEntries(Object.keys(e).map(k=>[k,value[k]]));assert.deepEqual(projection,e);assert.equal(projection.retryable,false);}
   records.push({architecture,label,success,whole_evidence_equal:success,whole_error_equal:!success});
  }
 }
}catch(error){fatal={name:error.name,message:error.message,stack:error.stack};}
const lineage=await completeVerifierRun(run);assert.equal(lineage.process_lineage.status,'verified');assert.deepEqual(lineage.process_lineage.descendants,[]);
await writeFile(join(dest,'verification.json'),JSON.stringify({status:fatal?'failed':'passed',records,fatal:fatal??null,verifier_run:lineage},null,2)+'\n');
console.log(JSON.stringify({status:fatal?'failed':'passed',calls:records.length,fatal}));if(fatal)process.exitCode=1;
