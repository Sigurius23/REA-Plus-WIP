import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath,pathToFileURL} from 'node:url';
const out=path.dirname(fileURLToPath(import.meta.url));
const runtime=JSON.parse(await fs.readFile(out+'/runtime-manifest.json','utf8')).runtime_root;
const {createVerifierRun,completeVerifierRun}=await import(pathToFileURL(runtime+'/scripts/lib/verifier-run.mjs'));
const {parseEvidence}=await import(pathToFileURL(runtime+'/dist/domain/evidence.js'));
const run=createVerifierRun(),directory=out+'/cli-final03',records=[];
await fs.mkdir(directory);
const save=(name,value)=>fs.writeFile(directory+'/'+name,JSON.stringify(value,null,2)+'\n');
let fatal;
try {
 for(const architecture of ['x86_64','arm64'])for(const kind of ['simple','combined','length-refused','depth-refused','length-exact']){
  const name=architecture+'-parity-'+kind+'03',plan=JSON.parse(await fs.readFile(out+'/'+name+'.plan.json','utf8'));
  const step=plan.steps.find(s=>s.name==='annotate_native_function');
  const args=[runtime+'/scripts/rea.mjs','annotate-native-function',plan.steps[0].arguments.path,step.arguments.procedure];
  for(const [key,value]of Object.entries(step.arguments))if(key!=='procedure')args.push('--'+key.replaceAll('_','-'),String(value));
  args.push('--provider','ghidra','--json');
  const portable=architecture==='x86_64'&&kind==='combined';
  if(portable)args.push('--evidence-output',directory+'/portable.bundle.json');
  let result,code=0;
  try{result=await promisify(execFile)(process.execPath,args,{env:{PATH:process.env.PATH,REA_LOG_LEVEL:'silent',REA_PROCESS_RUN_ID:run.run_id,...plan.environment},timeout:390000,maxBuffer:24*1034*1034});}
  catch(error){result=error;code=error.code;assert.equal(typeof error.stdout,'string');}
  await fs.writeFile(directory+'/'+name+'.json',result.stdout);await fs.writeFile(directory+'/'+name+'.stderr',result.stderr);
  const actual=JSON.parse(result.stdout),expected=JSON.parse(await fs.readFile(plan.output_dir+'/'+step.label+'.reply.json','utf8'));
  if(step.expect_success){assert.equal(code,0);assert.deepEqual(parseEvidence(actual),expected.structuredContent,name);if(portable)assert.deepEqual(JSON.parse(await fs.readFile(directory+'/portable.bundle.json','utf8')).records,[actual]);}
  else{assert.notEqual(code,0);const projection=JSON.parse(expected.content.find(b=>b.type==='text').text).error,value=typeof actual.error==='object'?actual.error:actual;assert.deepEqual(Object.fromEntries(Object.keys(projection).map(k=>[k,value[k]])),projection,name);}
  if(portable){
   const before=await fs.readFile(directory+'/portable.bundle.json');
   let refused;
   try{await promisify(execFile)(process.execPath,args,{env:{PATH:process.env.PATH,REA_LOG_LEVEL:'silent',REA_PROCESS_RUN_ID:run.run_id,GHIDRA_INSTALL_DIR:'/unavailable-preflight-control'},timeout:30000,maxBuffer:1048576});assert.fail('Expected existing-output refusal');}
   catch(error){assert.equal(typeof error.stdout,'string');refused=JSON.parse(error.stdout);await fs.writeFile(directory+'/output-exists.json',error.stdout);}
   assert.equal(refused.code,'invalid_request');assert.match(JSON.stringify(refused),/exists/);assert.deepEqual(await fs.readFile(directory+'/portable.bundle.json'),before);
   records.push({case:'output-exists',existing_output_unchanged:true});
  }
  records.push({case:name,whole_evidence_equal:step.expect_success,whole_error_equal:!step.expect_success,portable_bundle:portable});
  await save('records.json',records);console.log(name+' passed');
 }
}catch(error){fatal={name:error.name,message:error.message,stack:error.stack};}
finally{const lineage=await completeVerifierRun(run);await save('verification.json',{status:fatal?'failed':'passed',calls:records.length,whole_evidence_pairs:records.filter(r=>r.whole_evidence_equal).length,whole_error_pairs:records.filter(r=>r.whole_error_equal).length,records,fatal:fatal??null,verifier_run:lineage});console.log(JSON.stringify({status:fatal?'failed':'passed',calls:records.length,fatal}));}
if(fatal)process.exitCode=1;
