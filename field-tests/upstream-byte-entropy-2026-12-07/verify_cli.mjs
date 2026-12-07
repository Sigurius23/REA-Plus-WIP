// Whole public CLI/MCP Evidence, summary portability and typed error parity.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const out=path.dirname(fileURLToPath(import.meta.url));
const json=async name=>JSON.parse(await fs.readFile(name,'utf8'));
const plan=await json(out+'/mcp-final.plan.json'),pkg=plan.runtime_root,oracle=await json(out+'/fixture-oracles.json');
const {parseEvidence}=await import(pathToFileURL(pkg+'/dist/domain/evidence.js'));
const {toolContract}=await import(pathToFileURL(pkg+'/dist/contracts/toolContracts.js'));
const {createVerifierRun,completeVerifierRun}=await import(pathToFileURL(pkg+'/scripts/lib/verifier-run.mjs'));
const destination=out+'/cli-final';await fs.mkdir(destination);const run=createVerifierRun(),records=[];
const save=(name,value)=>fs.writeFile(destination+'/'+name,JSON.stringify(value,null,2)+'\n');
const sha=b=>createHash('sha256').update(b).digest('hex');
async function call(label,input,extras=[]){
 const argv=['inspect-byte-entropy',input.path];
 for(const [key,value] of Object.entries(input))if(key!=='path')argv.push('--'+key.replaceAll('_','-'),String(value));
 argv.push(...extras,'--json');let result,code=0;
 try{result=await promisify(execFile)(process.execPath,[pkg+'/scripts/rea.mjs',...argv],{env:{PATH:process.env.PATH,REA_PROCESS_RUN_ID:run.run_id,REA_LOG_LEVEL:'silent'},timeout:60000,maxBuffer:40*1024*1024});}
 catch(error){assert.equal(typeof error.stdout,'string');result=error;code=error.code;}
 await fs.writeFile(destination+'/'+label+'.json',result.stdout);await fs.writeFile(destination+'/'+label+'.stderr',result.stderr);
 return {value:JSON.parse(result.stdout),code,argv};
}
let failure;
try{
 const bundle=await json(out+'/entropy-evidence.json');
 for(const fixture of oracle.fixtures){const bytes=await fs.readFile(fixture.path);assert.equal(sha(bytes),fixture.sha256);}
 for(const c of oracle.cases){
  const {value,code,argv}=await call(c.id,c.input);
  if(c.expected_success){
   let expected;
   if(c.id==='raised-block-cap'){
    const summary=await json(plan.output_dir+'/raised-block-cap-summary.evidence.json');expected=bundle.records.find(e=>e.evidence_id===summary.normalized_result.parent_evidence_id);
   }else expected=await json(plan.output_dir+'/'+c.id+'.evidence.json');
   const evidence=parseEvidence(value);assert.equal(code,0);toolContract('inspect_byte_entropy').outputSchema.parse(evidence);assert.deepEqual(evidence,expected,c.id);
   records.push({case:c.id,argv,whole_evidence_equal:true,evidence_id:evidence.evidence_id});
  }else{
   const reply=await json(plan.output_dir+'/'+c.id+'.reply.json'),expected=JSON.parse(reply.content[0].text).error,error=value.error??value;
   assert.notEqual(code,0);assert.deepEqual(Object.fromEntries(Object.keys(expected).map(k=>[k,error[k]])),expected,c.id);
   records.push({case:c.id,argv,whole_shared_error_equal:true,error_code:error.code});
  }
  await save('records.json',records);
 }
 const c=oracle.cases.find(c=>c.id==='threshold-classification-after-rounding');
 const {value,code,argv}=await call('summary',c.input,['--detail','summary','--evidence-output',destination+'/portable-parent.json']);
 assert.equal(code,0);parseEvidence(value);assert.deepEqual(value,await json(plan.output_dir+'/inline-summary.evidence.json'));
 const parent=await json(destination+'/portable-parent.json');assert.equal(parent.records.length,1);assert.deepEqual(parent.records[0],await json(plan.output_dir+'/'+c.id+'.evidence.json'));
 records.push({case:'summary',argv,whole_summary_equal:true,portable_parent_equal:true,evidence_id:value.evidence_id});
 for(const fixture of oracle.fixtures){const bytes=await fs.readFile(fixture.path);assert.equal(sha(bytes),fixture.sha256);}
}catch(error){failure={name:error.name,message:error.message,stack:error.stack};}
finally{
 const lineage=await completeVerifierRun(run);await save('verification.json',{status:failure?'failed':'passed',calls:records.length,whole_evidence_pairs:records.filter(r=>r.whole_evidence_equal).length,whole_error_pairs:records.filter(r=>r.whole_shared_error_equal).length,summary_pairs:records.filter(r=>r.whole_summary_equal).length,records,failure:failure??null,verifier_run:lineage});
 console.log(JSON.stringify({status:failure?'failed':'passed',calls:records.length,failure,lineage}));
}
if(failure)process.exitCode=1;
