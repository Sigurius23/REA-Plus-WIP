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
const plan=await json(process.argv[2]??out+'/mcp-final.plan.json'),pkg=plan.runtime_root,oracle={fixtures:[],cases:[]};
for(const name of ['fixture-oracles.json','supplement-oracles.json','string-size-oracles.json','version-budget-oracles.json','version-threshold-oracles.json']){const o=await json(out+'/'+name);oracle.fixtures.push(...o.fixtures);oracle.cases.push(...o.cases);}
const vendor=await json(out+'/vendor-oracles.json');oracle.fixtures.push(...vendor.fixtures);for(const f of vendor.fixtures)oracle.cases.push({id:f.id.replaceAll('+','p'),input:{path:f.path},expected_success:true});
for(const step of plan.steps)if(step.name==='inspect_elf_dependencies'&&!oracle.cases.some(c=>c.id===step.label))oracle.cases.push({id:step.label,input:step.arguments,expected_success:step.expect_success});
const {parseEvidence}=await import(pathToFileURL(pkg+'/dist/domain/evidence.js'));
const {toolContract}=await import(pathToFileURL(pkg+'/dist/contracts/toolContracts.js'));
const {createVerifierRun,completeVerifierRun}=await import(pathToFileURL(pkg+'/scripts/lib/verifier-run.mjs'));
const destination=process.argv[3]??out+'/cli-final';await fs.mkdir(destination);const run=createVerifierRun(),records=[];
const save=(name,value)=>fs.writeFile(destination+'/'+name,JSON.stringify(value,null,2)+'\n');
const sha=b=>createHash('sha256').update(b).digest('hex');
async function call(label,input,extras=[]){
 const argv=['inspect-elf-dependencies',input.path];
 for(const [key,value] of Object.entries(input))if(key!=='path')argv.push('--'+key.replaceAll('_','-'),String(value));
 argv.push(...extras,'--json');let result,code=0;
 try{result=await promisify(execFile)(process.execPath,[pkg+'/scripts/rea.mjs',...argv],{env:{PATH:process.env.PATH,REA_PROCESS_RUN_ID:run.run_id,REA_LOG_LEVEL:'silent'},timeout:60000,maxBuffer:40*1024*1024});}
 catch(error){assert.equal(typeof error.stdout,'string');result=error;code=error.code;}
 await fs.writeFile(destination+'/'+label+'.json',result.stdout);await fs.writeFile(destination+'/'+label+'.stderr',result.stderr);
 return {value:JSON.parse(result.stdout),code,argv};
}
let failure;
try{
 const bundle=await json(out+'/dependencies-evidence.json');assert.ok(bundle.records.length);
 for(const fixture of oracle.fixtures){const bytes=await fs.readFile(fixture.path);assert.equal(sha(bytes),fixture.sha256);}
 for(const c of oracle.cases.filter(c=>!['negative-budget','fraction-budget','unknown-field','zero-source','relative-path'].includes(c.id))){
  const {value,code,argv}=await call(c.id,c.input);
  if(c.expected_success){
   const expected=await json(plan.output_dir+'/'+c.id+'.evidence.json');
   const evidence=parseEvidence(value);assert.equal(code,0);toolContract('inspect_elf_dependencies').outputSchema.parse(evidence);assert.deepEqual(evidence,expected,c.id);
   records.push({case:c.id,argv,whole_evidence_equal:true,evidence_id:evidence.evidence_id});
  }else{
   const reply=await json(plan.output_dir+'/'+c.id+'.reply.json'),expected=JSON.parse(reply.content[0].text).error,error=value.error??value;
   assert.notEqual(code,0);assert.deepEqual(Object.fromEntries(Object.keys(expected).map(k=>[k,error[k]])),expected,c.id);
   records.push({case:c.id,argv,whole_shared_error_equal:true,error_code:error.code});
  }
  await save('records.json',records);
 }
 const c=oracle.cases.find(c=>c.id==='32-le');
 const {value,code,argv}=await call('portable',c.input,['--evidence-output',destination+'/portable-parent.json']);
 assert.equal(code,0);assert.deepEqual(value,await json(plan.output_dir+'/'+c.id+'.evidence.json'));
 const parent=await json(destination+'/portable-parent.json');assert.equal(parent.records.length,1);assert.deepEqual(parent.records[0],value);
 records.push({case:'portable',argv,portable_parent_equal:true,evidence_id:value.evidence_id});
 for(const step of plan.steps.filter(s=>s.reference_evidence)){
  const operation=step.name.replaceAll('_','-');const argv=[operation,step.arguments.path];
  for(const [key,value] of Object.entries(step.arguments))if(key!=='path')argv.push('--'+key.replaceAll('_','-'),String(value));
  if(step.arguments.detail==='summary')argv.push('--evidence-output',destination+'/'+step.label+'-portable.json');
  argv.push('--json');const r=await promisify(execFile)(process.execPath,[pkg+'/scripts/rea.mjs',...argv],{env:{PATH:process.env.PATH,REA_PROCESS_RUN_ID:run.run_id,REA_LOG_LEVEL:'silent'},timeout:60000,maxBuffer:40*1024*1024});await fs.writeFile(destination+'/'+step.label+'.json',r.stdout);await fs.writeFile(destination+'/'+step.label+'.stderr',r.stderr);assert.deepEqual(parseEvidence(JSON.parse(r.stdout)),await json(step.reference_evidence));records.push({case:step.label,argv,whole_reader_regression_equal:true});
 }
 for(const fixture of oracle.fixtures){const bytes=await fs.readFile(fixture.path);assert.equal(sha(bytes),fixture.sha256);}
}catch(error){failure={name:error.name,message:error.message,stack:error.stack};}
finally{
 const lineage=await completeVerifierRun(run);await save('verification.json',{status:failure?'failed':'passed',calls:records.length,whole_evidence_pairs:records.filter(r=>r.whole_evidence_equal).length,whole_error_pairs:records.filter(r=>r.whole_shared_error_equal).length,summary_pairs:records.filter(r=>r.whole_summary_equal).length,records,failure:failure??null,verifier_run:lineage});
 console.log(JSON.stringify({status:failure?'failed':'passed',calls:records.length,failure,lineage}));
}
if(failure)process.exitCode=1;
