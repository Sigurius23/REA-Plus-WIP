// Compare complete public CLI Evidence with the independent real-Ghidra MCP run.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import assert from 'node:assert/strict';

const out=path.dirname(fileURLToPath(import.meta.url));
const json=async name=>JSON.parse(await fs.readFile(name,'utf8'));
const plan=await json(out+'/matrix-attempt01.plan.json'),pkg=plan.runtime_root;
const {parseEvidence}=await import(pathToFileURL(pkg+'/dist/domain/evidence.js'));
const {toolContract}=await import(pathToFileURL(pkg+'/dist/contracts/toolContracts.js'));
const {createVerifierRun,completeVerifierRun}=await import(pathToFileURL(pkg+'/scripts/lib/verifier-run.mjs'));
const oracle=await json(plan.oracle_receipt),fixtures=new Map(oracle.fixtures.map(row=>[row.id,row]));
const mode=process.argv[2]??'all';assert.ok(['all','refusals'].includes(mode));
const destination=out+(mode==='all'?'/cli-final':'/cli-final-refusals');await fs.mkdir(destination);
const run=createVerifierRun(),records=[],readbacks=[];
const save=(name,value)=>fs.writeFile(destination+'/'+name,JSON.stringify(value,null,2)+'\n');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const source=row=>path.join(oracle.binary_directory,row.filename);

function argvFor(step){
 const row=fixtures.get(step.oracle.fixture);assert.ok(row);
 const flags=['--provider',step.arguments.provider_id??'ghidra'];
 switch(step.name){
  case 'open_binary':return ['inspect-native-load-image',source(row),...flags];
  case 'inspect_native_load_image':return ['inspect-native-load-image',source(row),...flags];
  case 'read_function_instructions':return ['instructions',source(row),step.arguments.procedure,...flags];
  case 'inspect_native_instruction':return ['inspect-native-instruction',source(row),step.arguments.address,'--decode-unlisted',...flags];
  case 'procedure_pseudo_code':return ['decompile',source(row),step.arguments.procedure,...flags];
  case 'read_bytes':return ['read-bytes',source(row),step.arguments.address,'--length',String(step.arguments.length),...flags];
  case 'address_to_file_offset':return ['address-to-file-offset',source(row),step.arguments.address,...flags];
  default:throw Error(`Missing CLI mapping: ${step.name}`);
 }
}
async function call(step){
 const argv=argvFor(step);let value,code=0;
 try{
  value=await promisify(execFile)(process.execPath,[pkg+'/scripts/rea.mjs',...argv,'--json'],{
   env:{PATH:process.env.PATH,...plan.environment,REA_PROCESS_RUN_ID:run.run_id,REA_LOG_LEVEL:'silent'},
   timeout:390000,maxBuffer:40*1024*1024});
 }catch(error){
  if(typeof error.stdout!=='string'||error.stdout.length===0)throw error;
  value=error;code=error.code;
 }
 await fs.writeFile(destination+'/'+step.label+'.json',value.stdout);
 await fs.writeFile(destination+'/'+step.label+'.stderr',value.stderr);
 return {value:JSON.parse(value.stdout),code,argv};
}
const wanted=new Set(["mips32r2-little-modern-soft-identity_double-pseudo", "mips32r2-little-modern-soft-typed-identity_double-pseudo", "mips32r2-little-modern-hard-identity_double-pseudo", "mips32r2-little-modern-hard-typed-identity_double-pseudo", "mips32r2-big-modern-soft-identity_double-pseudo", "mips32r2-big-modern-soft-typed-identity_double-pseudo", "mips32r2-big-modern-hard-identity_double-pseudo", "mips32r2-big-modern-hard-typed-identity_double-pseudo", "mips32r2-little-modern-soft-typed-double_after_three_ints-pseudo", "mips32r2-little-modern-soft-typed-call_add3-instructions", "mips32r2-big-modern-soft-typed-double_after_three_ints-pseudo", "mips32r2-big-modern-soft-typed-call_add3-instructions"]);
let failure;
try{
 for(const row of oracle.fixtures){
  const bytes=await fs.readFile(source(row));assert.equal(sha(bytes),row.sha256);assert.equal(bytes.length,row.bytes);
  readbacks.push({fixture:row.id,before_sha256:row.sha256});
 }
 for(const step of plan.steps.filter(step=>(mode==='all'&&wanted.has(step.label))||['refusal','function-unavailable'].includes(step.oracle.category))){
  const {value,code,argv}=await call(step);
  if(step.expect_success){
   const evidence=parseEvidence(value),expected=await json(plan.output_dir+'/'+step.label+'.evidence.json');
   toolContract(step.name).outputSchema.parse(evidence);assert.equal(code,0,step.label);
   assert.deepEqual(evidence,expected,step.label);
   records.push({label:step.label,argv,exit_code:code,evidence_id:evidence.evidence_id,whole_evidence_equal:true});
  }else{
   const reply=await json(plan.output_dir+'/'+step.label+'.reply.json');assert.equal(reply.isError,true);
   const expected=JSON.parse(reply.content.find(row=>row.type==='text').text).error;
   const error=typeof value.code==='string'?value:value.error;
   assert.equal(error.code,expected.code,step.label);assert.notEqual(code,0,step.label);
   // CLI adds a display-only error label; all shared error fields and the
   // complete retained attribute diagnostics must match the MCP projection.
   const shared=Object.fromEntries(Object.keys(expected).map(key=>[key,error[key]]));
   assert.deepEqual(shared,expected,step.label);
   records.push({label:step.label,argv,exit_code:code,error_code:error.code,mcp_error_code:expected.code,typed_refusal_equal:true});
  }
  await save('records.json',records);console.log(JSON.stringify(records.at(-1)));
 }
 assert.equal(records.filter(row=>row.whole_evidence_equal).length,mode==='all'?wanted.size:0);
 assert.equal(records.filter(row=>row.typed_refusal_equal).length,26);
 for(const row of readbacks){
  const bytes=await fs.readFile(source(fixtures.get(row.fixture)));row.after_sha256=sha(bytes);assert.equal(row.after_sha256,row.before_sha256);
 }
}catch(error){failure={name:error.name,message:error.message,stack:error.stack};}
finally{
 const lineage=await completeVerifierRun(run);
 await save('verification.json',{status:failure?'failed':'passed',calls:records.length,records,readbacks,failure:failure??null,verifier_run:lineage});
 console.log(JSON.stringify({status:failure?'failed':'passed',calls:records.length,failure,lineage}));
}
if(failure)process.exitCode=1;
