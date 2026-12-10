import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import assert from 'node:assert/strict';
const out=path.dirname(fileURLToPath(import.meta.url)),plan=JSON.parse(await fs.readFile(out+'/mcp-final04.plan.json','utf8')),pkg=JSON.parse(await fs.readFile(out+'/runtime-manifest.json','utf8')).runtime_root;
const destination=out+'/cli-final01';await fs.mkdir(destination);
const {parseEvidence}=await import(pathToFileURL(pkg+'/dist/domain/evidence.js'));
const {createVerifierRun,completeVerifierRun}=await import(pathToFileURL(pkg+'/scripts/lib/verifier-run.mjs'));
const run=createVerifierRun(),records=[],save=(name,data)=>fs.writeFile(destination+'/'+name,JSON.stringify(data,null,2)+'\n');
let fatal;
try {
 const realPlan=JSON.parse(await fs.readFile(out+'/real-full01.plan.json','utf8'));
 const graphPlan=JSON.parse(await fs.readFile(out+'/graph-full01.plan.json','utf8'));
 const candidates=[...plan.steps.map(s=>({...s,reply_dir:plan.output_dir})),...graphPlan.steps.filter(s=>s.name==='inspect_pe_unwind_ranges').map(s=>({...s,label:'full-'+s.label,reply_label:s.label,reply_dir:graphPlan.output_dir})),...realPlan.steps.filter(s=>s.name==='inspect_pe_unwind_ranges').map(s=>({...s,label:'full-'+s.label,reply_label:s.label,reply_dir:realPlan.output_dir}))];
 for(const step of candidates.filter(s=>['inspect_pe_overlay','inspect_pe_unwind_ranges'].includes(s.name)&&!['negative-limit','unknown-field','relative'].includes(s.label))){
  const args=[pkg+'/scripts/rea.mjs',step.name.replaceAll('_','-'),step.arguments.path];
  for(const [key,value] of Object.entries(step.arguments))if(key!=='path')args.push('--'+key.replaceAll('_','-'),String(value));
  args.push('--json');let result,code=0;
  try {result=await promisify(execFile)(process.execPath,args,{env:{PATH:process.env.PATH,REA_LOG_LEVEL:'silent',REA_PROCESS_RUN_ID:run.run_id},timeout:180000,maxBuffer:40*1024*1024});}
  catch(error){result=error;code=error.code;assert.equal(typeof error.stdout,'string');}
  await fs.writeFile(destination+'/'+step.label+'.json',result.stdout);await fs.writeFile(destination+'/'+step.label+'.stderr',result.stderr);
  const value=JSON.parse(result.stdout),reply=JSON.parse(await fs.readFile(step.reply_dir+'/'+(step.reply_label??step.label)+'.reply.json','utf8'));
  if(step.expect_success){assert.equal(code,0);const actual=parseEvidence(value);assert.deepEqual(actual,reply.structuredContent,step.label);records.push({case:step.label,whole_evidence_equal:true,evidence_id:actual.evidence_id});}
  else {assert.notEqual(code,0);const expected=JSON.parse(reply.content.find(c=>c.type==='text').text).error,error=typeof value.error==='object'?value.error:value;assert.deepEqual(Object.fromEntries(Object.keys(expected).map(k=>[k,error[k]])),expected,step.label);records.push({case:step.label,whole_shared_error_equal:true,error_code:error.code});}
  await save('records.json',records);
 }
 const c=plan.steps.find(s=>s.label==='primary'),bundle=destination+'/portable.bundle.json';
 const result=await promisify(execFile)(process.execPath,[pkg+'/scripts/rea.mjs','inspect-pe-unwind-ranges',c.arguments.path,'--evidence-output',bundle,'--json'],{env:{PATH:process.env.PATH,REA_LOG_LEVEL:'silent',REA_PROCESS_RUN_ID:run.run_id},timeout:60000,maxBuffer:16*1024*1024});
 const value=JSON.parse(result.stdout),portable=JSON.parse(await fs.readFile(bundle,'utf8'));assert.deepEqual(portable.records,[value]);assert.deepEqual(value,JSON.parse(await fs.readFile(plan.output_dir+'/primary.evidence.json','utf8')));records.push({case:'portable',whole_evidence_equal:true,evidence_id:value.evidence_id});
}catch(error){fatal={name:error.name,message:error.message,stack:error.stack};}
finally{const lineage=await completeVerifierRun(run);await save('verification.json',{status:fatal?'failed':'passed',calls:records.length,whole_evidence_pairs:records.filter(r=>r.whole_evidence_equal).length,whole_error_pairs:records.filter(r=>r.whole_shared_error_equal).length,records,fatal:fatal??null,verifier_run:lineage});console.log(JSON.stringify({status:fatal?'failed':'passed',calls:records.length,fatal,lineage}));}
if(fatal)process.exitCode=1;
