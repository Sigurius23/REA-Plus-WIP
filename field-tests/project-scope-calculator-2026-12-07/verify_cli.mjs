// Real CLI/MCP whole Evidence parity and independent malformed-input refusals.
import fs from 'node:fs/promises';import path from 'node:path';import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFile} from 'node:child_process';import {promisify} from 'node:util';import assert from 'node:assert/strict';
const out=path.dirname(fileURLToPath(import.meta.url)),json=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const plan=await json(out+'/mcp-final.plan.json'),pkg=plan.runtime_root,oracle=await json(out+'/fixture-oracles.json');
const {parseEvidence}=await import(pathToFileURL(pkg+'/dist/domain/evidence.js'));
const {toolContract}=await import(pathToFileURL(pkg+'/dist/contracts/toolContracts.js'));
const {createVerifierRun,completeVerifierRun}=await import(pathToFileURL(pkg+'/scripts/lib/verifier-run.mjs'));
const dest=out+'/cli-final';await fs.mkdir(dest);const run=createVerifierRun(),records=[];let failure;
const save=(name,value)=>fs.writeFile(dest+'/'+name,JSON.stringify(value,null,2)+'\n');
async function call(c,label=c.id,extras=[]){
 const input=dest+'/'+label+'.input.json';await fs.writeFile(input,JSON.stringify(c.input,null,2)+'\n');
 const argv=['estimate-project-scope',input,...extras,'--json'];let r,code=0;
 try{r=await promisify(execFile)(process.execPath,[pkg+'/scripts/rea.mjs',...argv],{env:{PATH:process.env.PATH,REA_PROCESS_RUN_ID:run.run_id,REA_LOG_LEVEL:'silent'},timeout:60000,maxBuffer:40*1024*1024});}
 catch(e){assert.equal(typeof e.stdout,'string');r=e;code=e.code;}
 await fs.writeFile(dest+'/'+label+'.json',r.stdout);await fs.writeFile(dest+'/'+label+'.stderr',r.stderr);return {value:JSON.parse(r.stdout),code,argv};
}
try{
 for(const c of oracle.cases){
  const {value,code,argv}=await call(c);
  if(c.expected_success){const e=parseEvidence(value);assert.equal(code,0);toolContract('estimate_project_scope').outputSchema.parse(e);assert.deepEqual(e,await json(plan.output_dir+'/'+c.id+'.evidence.json'),c.id);records.push({case:c.id,argv,whole_evidence_equal:true,evidence_id:e.evidence_id});}
  else{assert.notEqual(code,0);assert.equal((value.error??value).code,'invalid_request',c.id);records.push({case:c.id,argv,typed_refusal_equal_category:true});}
  await save('records.json',records);
 }
 const {value,code,argv}=await call(oracle.cases[0],'portable',['--evidence-output',dest+'/portable-evidence.json']);assert.equal(code,0);assert.deepEqual(value,await json(plan.output_dir+'/both-estimates.evidence.json'));const bundle=await json(dest+'/portable-evidence.json');assert.equal(bundle.records.length,1);assert.deepEqual(bundle.records[0],value);records.push({case:'portable',argv,portable_parent_equal:true});
 const malformed=dest+'/malformed-json.input.json';await fs.writeFile(malformed,'{"project":');let rejected;
 try{await promisify(execFile)(process.execPath,[pkg+'/scripts/rea.mjs','estimate-project-scope',malformed,'--json'],{env:{PATH:process.env.PATH,REA_PROCESS_RUN_ID:run.run_id,REA_LOG_LEVEL:'silent'},timeout:60000});assert.fail('Malformed JSON accepted');}catch(e){assert.equal(typeof e.stdout,'string');rejected=JSON.parse(e.stdout);assert.equal(rejected.code,'invalid_request');await save('malformed-json.json',rejected);}
 records.push({case:'malformed-json',typed_refusal:true});
}catch(e){failure={name:e.name,message:e.message,stack:e.stack};}
finally{const lineage=await completeVerifierRun(run);await save('verification.json',{status:failure?'failed':'passed',calls:records.length,whole_evidence_pairs:records.filter(r=>r.whole_evidence_equal).length,typed_refusals:records.filter(r=>r.typed_refusal_equal_category||r.typed_refusal).length,records,failure:failure??null,verifier_run:lineage});console.log(JSON.stringify({status:failure?'failed':'passed',calls:records.length,failure,lineage}));}
if(failure)process.exitCode=1;
