// Public CLI parity against separately recorded stdio MCP outcomes.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import assert from 'node:assert/strict';
const out=path.dirname(fileURLToPath(import.meta.url));
const json=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const pkg=(await json(out+'/runtime-manifest.json')).runtime_root;
const {parseEvidence}=await import(pathToFileURL(pkg+'/dist/domain/evidence.js'));
const {parseEvidenceBundle}=await import(pathToFileURL(pkg+'/dist/domain/evidenceBundle.js'));
const {toolContract}=await import(pathToFileURL(pkg+'/dist/contracts/toolContracts.js'));
const {createVerifierRun,completeVerifierRun}=await import(pathToFileURL(pkg+'/scripts/lib/verifier-run.mjs'));
const plan=await json(out+'/mcp-semantics.plan.json');
const destination=out+'/cli';await fs.mkdir(destination);
const scratch=await fs.mkdtemp(path.join(os.tmpdir(),'rea-devicetree-cli-'));
const run=createVerifierRun(),records=[],parents=new Map();let failure;
const save=(name,v)=>fs.writeFile(destination+'/'+name,JSON.stringify(v,null,2)+'\n');
for(const step of plan.steps)if(step.name==='inspect_devicetree'&&step.expect_success&&step.arguments.detail!=='summary'){
 const e=parseEvidence(await json(plan.output_dir+'/'+step.label+'.evidence.json'));parents.set(e.evidence_id,e);
}
const errorOf=reply=>JSON.parse(reply.content.find(c=>c.type==='text').text).error;
async function call(label,argv){
 let result,code=0;
 try{result=await promisify(execFile)(process.execPath,[pkg+'/scripts/rea.mjs',...argv,'--json'],{env:{PATH:process.env.PATH,REA_PROCESS_RUN_ID:run.run_id,REA_LOG_LEVEL:'silent'},timeout:60000,maxBuffer:40*1024*1024});}
 catch(e){if(!e.stdout)throw e;result=e;code=e.code;}
 await fs.writeFile(destination+'/'+label+'.json',result.stdout);await fs.writeFile(destination+'/'+label+'.stderr',result.stderr);
 const value=JSON.parse(result.stdout);return {value,code};
}
try{
 for(const step of plan.steps){
  const expected=await json(plan.output_dir+'/'+step.label+'.reply.json');let argv,bundle;
  if(step.name==='inspect_devicetree'){
   argv=['inspect-devicetree',step.arguments.path];
   for(const [key,value]of Object.entries(step.arguments))if(key!=='path')argv.push('--'+key.replaceAll('_','-'),String(value));
   if(step.arguments.detail==='summary'){bundle=path.join(scratch,step.label+'.bundle.json');argv.push('--evidence-output',bundle);}
  }else{
   const selected=step.arguments.source.evidence_id;
   let id=await json(selected.$json_file);for(const key of selected.select)id=id[key];
   const parent=parents.get(id);assert.ok(parent,id);
   const input=path.join(scratch,step.label+'.request.json');
   await fs.writeFile(input,JSON.stringify({source:{kind:'inline',evidence:parent},view:step.arguments.view}));
   argv=['inspect-analysis-view',input];
  }
  const {value,code}=await call(step.label,argv);
  const record={label:step.label,operation:step.name,exit_code:code};
  if(step.expect_success){
   assert.equal(code,0);const e=parseEvidence(value);toolContract(step.name).outputSchema.parse(e);
   assert.deepEqual(e,expected.structuredContent,step.label);record.complete_mcp_evidence_equal=true;record.evidence_id=e.evidence_id;
   if(bundle){
    const saved=parseEvidenceBundle(await json(bundle));assert.equal(saved.records.length,1);
    const parent=parents.get(e.normalized_result.parent_evidence_id);assert.ok(parent);assert.deepEqual(saved.records[0],parent);
    await save('summary-parent.bundle.json',saved);record.complete_parent_saved=true;
   }
  }else{
   const wanted=errorOf(expected);assert.equal(value.code,wanted.code,step.label);
   if(wanted.code==='resource_constraint'){assert.deepEqual(value.details.reported_limits,wanted.details.reported_limits);assert.equal(value.retryable,false);assert.equal(value.remediation.action,wanted.remediation.action);}
   record.expected_error=value.code;
  }
  records.push(record);
 }
 const {value}=await call('summary-without-bundle',['inspect-devicetree',path.join(scratch,'missing.dtb'),'--detail','summary']);
 assert.equal(value.code,'invalid_request');assert.match(JSON.stringify(value),/evidence-output/);
 records.push({label:'summary-without-bundle',expected_error:value.code,refused_before_file_read:true});
}catch(e){failure={name:e.name,message:e.message,stack:e.stack};}
finally{
 const lineage=await completeVerifierRun(run);
 await save('verification.json',{status:failure?'failed':'passed',records,failure:failure??null,verifier_run:lineage,scratch_root:scratch,target_executed:false});
 console.log(JSON.stringify({status:failure?'failed':'passed',calls:records.length,failure,lineage}));
}
if(failure)process.exitCode=1;
