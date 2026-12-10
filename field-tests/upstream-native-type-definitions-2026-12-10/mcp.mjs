// Selectively adapted from the prior sealed devicetree field recorder.
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const plan=JSON.parse(await fs.readFile(process.argv[2],'utf8'));
const pkg=plan.runtime_root;assert.equal(typeof pkg,'string');
const req=createRequire(pkg+'/package.json');
const {Client}=await import(pathToFileURL(req.resolve('@modelcontextprotocol/client')));
const {StdioClientTransport}=await import(pathToFileURL(req.resolve('@modelcontextprotocol/client/stdio')));
const {Ajv2020}=await import(pathToFileURL(req.resolve('ajv/dist/2020.js')));
const {toolContract}=await import(pathToFileURL(pkg+'/dist/contracts/toolContracts.js'));
const {parseEvidence}=await import(pathToFileURL(pkg+'/dist/domain/evidence.js'));
const {createVerifierRun,completeVerifierRun}=await import(pathToFileURL(pkg+'/scripts/lib/verifier-run.mjs'));
const out=plan.output_dir;await fs.mkdir(out);
const save=(name,value)=>fs.writeFile(path.join(out,name),JSON.stringify(value,null,2)+'\n');
const run=createVerifierRun();
const transport=new StdioClientTransport({command:process.execPath,args:[pkg+'/scripts/rea.mjs','mcp'],env:{PATH:process.env.PATH??'/usr/bin:/bin',REA_LOG_LEVEL:'silent',REA_PROCESS_RUN_ID:run.run_id,...plan.environment},stderr:'pipe'});
let stderr='';transport.stderr?.on('data',b=>{stderr+=b.toString().slice(0,Math.max(0,2097152-stderr.length));});
const client=new Client({name:'rea-native-type-definitions-offline-field-test',version:'1'});const ajv=new Ajv2020({strict:false,validateFormats:false});let calls=[],catalog=[];const labels=new Set();
// Identical content-addressed output schemas are shared by multiple tools.
// Compile one validator per identity, while rejecting divergent definitions.
const identifiedSchemas=new Map();
function validator(schema){
 assert.ok(ajv.validateSchema(schema));
 const id=typeof schema.$id==='string'?schema.$id:null;
 if(id!==null&&identifiedSchemas.has(id)){
  const retained=identifiedSchemas.get(id);assert.deepEqual(schema,retained.schema);
  return retained.validate;
 }
 const validate=ajv.compile(schema);
 if(id!==null)identifiedSchemas.set(id,{schema,validate});
 return validate;
}

async function expand(v){
 if(Array.isArray(v))return Promise.all(v.map(expand));
 if(v&&typeof v==='object'){
  if('$json_file' in v){let j=JSON.parse(await fs.readFile(v.$json_file,'utf8'));for(const k of v.select??[])j=j[k];return j;}
  return Object.fromEntries(await Promise.all(Object.entries(v).map(async([k,x])=>[k,await expand(x)])));
 }return v;
}
let fatal;
try{
 await client.connect(transport);catalog=(await client.listTools()).tools;await save('catalog.json',catalog);
 console.log(JSON.stringify({event:'connected',tools:catalog.length}));
 const phases=[plan.steps??[]];let finalPhase=Infinity;
 for(let phase=0;phase<phases.length;phase++){
 for(const step of phases[phase]){
  const label=step.label??`${calls.length}-${step.name}`;assert.ok(/^[a-zA-Z0-9._-]+$/.test(label),'Unsafe call label');assert.ok(!labels.has(label),`Duplicate call label: ${label}`);labels.add(label);
  const name=step.name,args=await expand(step.arguments??{}),advertised=catalog.find(x=>x.name===name);assert.ok(advertised,name);
  const validateInput=validator(advertised.inputSchema),inputValid=validateInput(args);
  if(step.expect_input_valid!==undefined||step.expect_success===true)assert.equal(inputValid,step.expect_input_valid!==false,JSON.stringify(validateInput.errors));
  const inputErrors=inputValid?null:structuredClone(validateInput.errors);
  const started=Date.now();let reply,thrown;
  try{reply=await client.callTool({name,arguments:args},{timeout:step.timeout_ms??plan.timeout_ms??60000});}catch(e){thrown={name:e.name,message:e.message,code:e.code??null};}
  if(reply)await save(label+'.reply.json',reply);else await save(label+'.thrown.json',thrown);
  const row={name,arguments:args,reply:reply?label+'.reply.json':null,thrown_file:thrown?label+'.thrown.json':null,input_schema_valid:inputValid,input_schema_errors:inputErrors,elapsed_ms:Date.now()-started,is_error:reply?.isError===true,thrown:thrown??null};
  if(reply&&!reply.isError){
   const value=reply.structuredContent;assert.ok(value,'Missing structuredContent');assert.ok(validator(advertised.outputSchema)(value),JSON.stringify(ajv.errors));toolContract(name).outputSchema.parse(value);
   const block=reply.content.find(x=>x.type==='text');assert.deepEqual(JSON.parse(block.text),value);
   if(value.evidence_id){parseEvidence(value);row.evidence_id=value.evidence_id;await save(label+'.evidence.json',value);}
  }
  calls.push(row);await save('invocations.json',calls);console.log(JSON.stringify({event:'call',name,label,ms:row.elapsed_ms,error:row.is_error,thrown,evidence_id:row.evidence_id}));
  if(step.expect_success&&(reply?.isError||thrown))throw Error(`Required step failed ${name}`);
  if(step.expect_success===false){
   if(!inputValid){
    const prefix=`Input validation error: Invalid arguments for tool ${name}: `;
    const block=reply?.content?.length===1?reply.content[0]:undefined;
    const sdkRejection=reply?.isError===true&&!Object.hasOwn(reply,'structuredContent')&&
     block?.type==='text'&&block.text.startsWith(prefix)&&block.text.length>prefix.length&&!thrown;
    let projected;try{projected=reply?.isError?JSON.parse(reply.content.find(c=>c.type==='text').text).error:null;}catch{}
    assert.ok(sdkRejection||(projected?.code==='invalid_request'&&!thrown)||(thrown?.code===-32602&&!reply),`Expected advertised-schema rejection ${label}`);
   }else if(!reply?.isError||thrown)throw Error(`Expected typed refusal ${label}`);
  }
 }
 if(phase===finalPhase)break;
 const nextFile=(plan.continuations??[])[phase];
 if(nextFile){console.log(JSON.stringify({event:'awaiting-continuation',path:nextFile}));let next;const end=Date.now()+(plan.idle_timeout_ms??180000);while(Date.now()<end){try{next=JSON.parse(await fs.readFile(nextFile,'utf8'));break;}catch(e){if(e.code!=='ENOENT')throw e;}await new Promise(r=>setTimeout(r,500));}if(next){phases.push(next.steps??[]);if(next.final===true)finalPhase=phase+1;}else { console.log(JSON.stringify({event:'continuation-expired',path:nextFile})); throw Error('Field recorder continuation expired; captured calls are partial, not completed investigation'); }}
 }
}catch(e){fatal={name:e.name,message:e.message,stack:e.stack};await save('fatal.json',fatal);console.log(JSON.stringify({event:'fatal',...fatal}));}
finally{
 await client.close();await transport.close();await fs.writeFile(path.join(out,'stderr.log'),stderr);
 const lineage=await completeVerifierRun(run);await save('summary.json',{status:fatal?'failed':'completed',tools:catalog.length,calls:calls.length,successful:calls.filter(x=>!x.is_error&&!x.thrown).length,errors:calls.filter(x=>x.is_error||x.thrown).length,verifier_run:lineage});console.log(JSON.stringify({event:'closed',lineage}));
}
if(fatal)process.exitCode=1;
