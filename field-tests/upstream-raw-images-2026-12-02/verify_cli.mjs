// Public CLI parity against the separately recorded real Ghidra MCP plan.
// Optional positional arguments: plan.json, new-output-directory, runtime-manifest.json.
// Fixture programs are never executed as host programs; all calls are static REA+ analysis.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import assert from 'node:assert/strict';

const out=path.dirname(fileURLToPath(import.meta.url));
const json=async selected=>JSON.parse(await fs.readFile(selected,'utf8'));
const plan=await json(process.argv[2]??out+'/mcp-raw.plan.json');
const manifest=await json(process.argv[4]??out+'/runtime-manifest.json');
const pkg=manifest.runtime_root;
assert.equal(pkg,plan.runtime_root,'CLI and MCP must use the same frozen runtime');
const {parseEvidence}=await import(pathToFileURL(pkg+'/dist/domain/evidence.js'));
const {toolContract}=await import(pathToFileURL(pkg+'/dist/contracts/toolContracts.js'));
const {createVerifierRun,completeVerifierRun}=await import(pathToFileURL(pkg+'/scripts/lib/verifier-run.mjs'));
const receipt=await json(plan.oracle_receipt);
const fixtures=new Map(receipt.files.map(row=>[row.name,row]));
const destination=path.resolve(process.argv[3]??out+'/cli');
await fs.mkdir(destination);
const run=createVerifierRun(),records=[],readbacks=[],invocations=[];
const save=(name,value)=>fs.writeFile(path.join(destination,name),JSON.stringify(value,null,2)+'\n');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const actualInvocations=await json(plan.output_dir+'/invocations.json');
let failure;

function step(label){
 const selected=plan.steps.find(row=>row.label===label);
 assert.ok(selected,`No planned MCP label ${label}`);
 return selected;
}
function rawFlags(fixture,selection){
 return ['--target-format','raw-binary','--architecture',fixture.architecture,
  '--load-address',selection.load_address,'--entry-point',selection.entry_point,
  '--provider','ghidra'];
}
function argvFor(selected){
 const fixture=fixtures.get(selected.oracle.fixture);assert.ok(fixture);
 const flags=rawFlags(fixture,selected.oracle.selection);
 switch(selected.name){
  case 'inspect_native_load_image':return ['inspect-native-load-image',fixture.path,...flags];
  case 'read_function_instructions':return ['instructions',fixture.path,selected.arguments.procedure,...flags];
  case 'read_bytes':return ['read-bytes',fixture.path,selected.arguments.address,'--length',String(selected.arguments.length),...flags];
  case 'address_to_file_offset':return ['address-to-file-offset',fixture.path,selected.arguments.address,...flags];
  default:throw Error(`No CLI counterpart for ${selected.name}`);
 }
}
async function call(label,argv){
 let result,code=0;
 try{
  result=await promisify(execFile)(process.execPath,[pkg+'/scripts/rea.mjs',...argv,'--json'],{
   env:{PATH:process.env.PATH??'/usr/bin:/bin',...plan.environment,
    REA_PROCESS_RUN_ID:run.run_id,REA_LOG_LEVEL:'silent'},
   timeout:390000,maxBuffer:40*1024*1024});
 }catch(cause){
  if(typeof cause.stdout!=='string'||cause.stdout.length===0)throw cause;
  result=cause;code=cause.code;
 }
 await fs.writeFile(path.join(destination,label+'.json'),result.stdout);
 await fs.writeFile(path.join(destination,label+'.stderr'),result.stderr);
 invocations.push({label,argv,exit_code:code,stdout_file:label+'.json',stderr_file:label+'.stderr'});
 await save('invocations.json',invocations);
 return {value:JSON.parse(result.stdout),code};
}
function cliError(value){
 if(typeof value.code==='string')return {layer:'rea-analysis',error:value};
 if(value.error!==null&&typeof value.error==='object'&&typeof value.error.code==='string')
  return {layer:'incur-validation',error:value.error};
 throw Error('CLI did not return a declared error projection');
}
async function mcpRefusal(label){
 const index=plan.steps.findIndex(row=>row.label===label);assert.ok(index>=0);
 const invocation=actualInvocations[index];assert.equal(invocation.name,plan.steps[index].name);
 if(invocation.thrown!==null){
  assert.equal(invocation.thrown.code,-32602);
  return {layer:'mcp-protocol',code:invocation.thrown.code};
 }
 const reply=await json(plan.output_dir+'/'+invocation.reply);assert.equal(reply.isError,true);
 const text=reply.content.find(block=>block.type==='text');assert.ok(text);
 const prefix=`Input validation error: Invalid arguments for tool ${invocation.name}: `;
 if(invocation.input_schema_valid===false&&reply.content.length===1&&
  !Object.hasOwn(reply,'structuredContent')&&text.text.startsWith(prefix)&&text.text.length>prefix.length)
  return {layer:'sdk-input-validation',code:null,message:text.text};
 const error=JSON.parse(text.text).error;
 return {layer:'rea-analysis',code:error.code};
}
async function refusal(label,argv,expected,{mcpLabel,mentions}={}){
 const {value,code}=await call(label,argv),projected=cliError(value);
 assert.equal(projected.error.code,expected,label);
 if(expected==='VALIDATION_ERROR')assert.notEqual(code,0);
 if(mentions!==undefined)assert.ok(JSON.stringify(value).includes(mentions),label);
 const comparison=mcpLabel===undefined?null:await mcpRefusal(mcpLabel);
 records.push({label,argv,exit_code:code,expected_error:expected,
  cli_error_layer:projected.layer,mcp_refusal:comparison,
  error_code_equal:comparison===null?null:comparison.code===expected,
  comparison:comparison===null?'CLI-only refusal':
   comparison.code===expected?'Expected error code agrees; full error parity is not asserted':
    'Expected adapter-specific classification; full error parity is not asserted'});
}

const positive=[];
for(const architecture of ['x86','x86_64','arm','arm64','6502','m68k'])
 positive.push(`canonical-${architecture}-image`,`canonical-${architecture}-instructions`);
positive.push('canonical-arm-bytes','canonical-arm-entry-offset',
 'arm-relocated-image','arm-relocated-instructions',
 'arm-return-entry-image','arm-return-entry-instructions',
 'arm-alias-instructions','arm-unaligned-load-image',
 'header-looking-x86-image','6502-top-byte-image');

try{
 for(const fixture of fixtures.values()){
  const bytes=await fs.readFile(fixture.path);
  assert.equal(bytes.length,fixture.bytes);assert.equal(hash(bytes),fixture.sha256);
  readbacks.push({fixture:fixture.name,path:fixture.path,before_sha256:hash(bytes)});
 }
 for(const label of positive){
  const selected=step(label);assert.equal(selected.expect_success,true);
  const wanted=parseEvidence(await json(plan.output_dir+'/'+label+'.evidence.json'));
  const argv=argvFor(selected),{value,code}=await call(label,argv);
  assert.equal(code,0,label);
  const evidence=parseEvidence(value);toolContract(selected.name).outputSchema.parse(evidence);
  assert.deepEqual(evidence,wanted,label);
  records.push({label,operation:selected.name,argv,exit_code:code,
   evidence_id:evidence.evidence_id,complete_mcp_evidence_equal:true});
 }
 // Valid public raw requests that the resolver refuses have the same analysis
 // classification. Missing declarations differ: MCP rejects its structural
 // input schema, whereas these optional CLI flags reach the shared resolver.
 for(const negative of ['x86-map-overflow','x86_64-map-overflow','6502-map-overflow',
  'arm-misaligned-entry','entry-before-map','entry-at-exclusive-end','empty-file',
  'missing-load','missing-entry']){
  const selected=step('refusal-'+negative),input=selected.arguments;
  const argv=['inspect-native-load-image',input.path,'--target-format','raw-binary',
   '--provider','ghidra'];
  for(const key of ['architecture','load_address','entry_point'])
   if(input[key]!==undefined)argv.push('--'+key.replaceAll('_','-'),input[key]);
  await refusal('refusal-'+negative,argv,'target_unavailable',{mcpLabel:selected.label});
 }
 const x86=fixtures.get('x86.bin'),initial=x86.expected.selections[0];
 await refusal('missing-architecture',['inspect-native-load-image',x86.path,
  '--target-format','raw-binary','--load-address',initial.load_address,
  '--entry-point',initial.entry_point,'--provider','ghidra'],'target_unavailable');
 await refusal('missing-all-raw-declarations',['inspect-native-load-image',x86.path,
  '--target-format','raw-binary','--provider','ghidra'],'target_unavailable');
 const declared=['--architecture','x86','--load-address',initial.load_address,
  '--entry-point',initial.entry_point,'--provider','ghidra'];
 await refusal('raw-declarations-without-format',['inspect-native-load-image',x86.path,
  ...declared],'target_unavailable',{mentions:'format=raw-binary'});
 await refusal('raw-declarations-with-dos-format',['inspect-native-load-image',x86.path,
  '--target-format','dos-com',...declared],'target_unavailable',{mentions:'format=raw-binary'});
 await refusal('unsupported-raw-riscv',['inspect-native-load-image',x86.path,
  '--target-format','raw-binary','--architecture','riscv','--load-address',initial.load_address,
  '--entry-point',initial.entry_point,'--provider','ghidra'],'VALIDATION_ERROR',
  {mcpLabel:'refusal-unsupported-raw-riscv',mentions:'architecture'});
}catch(cause){
 failure={name:cause.name,message:cause.message,stack:cause.stack};
}finally{
 try{
  for(const item of readbacks){
   const fixture=fixtures.get(item.fixture),bytes=await fs.readFile(fixture.path);
   item.after_sha256=hash(bytes);item.unchanged=item.after_sha256===item.before_sha256;
   assert.equal(item.unchanged,true,fixture.name);assert.equal(bytes.length,fixture.bytes);
  }
 }catch(cause){failure??={name:cause.name,message:cause.message,stack:cause.stack};}
 const lineage=await completeVerifierRun(run);
 try{
  assert.equal(lineage.process_lineage.status,'verified');
  assert.deepEqual(lineage.process_lineage.descendants,[]);
 }catch(cause){failure??={name:cause.name,message:cause.message,stack:cause.stack};}
 const report={status:failure?'failed':'passed',calls:invocations.length,verified_cases:records.length,records,invocations,
  complete_mcp_evidence_pairs:records.filter(row=>row.complete_mcp_evidence_equal).length,
  expected_refusals:records.filter(row=>row.expected_error!==undefined).length,
  fixture_readbacks:readbacks,failure:failure??null,verifier_run:lineage,
  target_executed:false,
  limitation:'Static Ghidra analysis only; CLI and MCP input-refusal layers are recorded separately.'};
 await save('verification.json',report);
 console.log(JSON.stringify({status:report.status,calls:report.calls,
  complete_mcp_evidence_pairs:report.complete_mcp_evidence_pairs,
  expected_refusals:report.expected_refusals,failure:report.failure,verifier_run:lineage}));
}
if(failure)process.exitCode=1;
