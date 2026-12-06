// Real public MCP qualification. Dynamic addresses derive from observed mappings.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const out=path.dirname(fileURLToPath(import.meta.url)),attempt=process.argv[2]??'attempt01';assert.match(attempt,/^[a-z0-9]+$/i);
const manifest=JSON.parse(await fs.readFile(out+'/runtime-manifest.json')),pkg=manifest.runtime_root,req=createRequire(pkg+'/package.json');
const receiptBytes=await fs.readFile(out+'/fixture-oracles.json');assert.equal(createHash('sha256').update(receiptBytes).digest('hex'),'5493efcf654915ea9565067d0e01088f70d74c5a56e3d178babccfa19f583b3c');
const source=JSON.parse(receiptBytes),variants=new Map(source.producer_variants.map(v=>[v.id,v]));
const {Client}=await import(pathToFileURL(req.resolve('@modelcontextprotocol/client')));
const {StdioClientTransport}=await import(pathToFileURL(req.resolve('@modelcontextprotocol/client/stdio')));
const {Ajv2020}=await import(pathToFileURL(req.resolve('ajv/dist/2020.js')));
const {toolContract}=await import(pathToFileURL(pkg+'/dist/contracts/toolContracts.js'));
const {parseEvidence}=await import(pathToFileURL(pkg+'/dist/domain/evidence.js'));
const {createVerifierRun,completeVerifierRun}=await import(pathToFileURL(pkg+'/scripts/lib/verifier-run.mjs'));
const destination=out+'/mcp-matrix-'+attempt;await fs.mkdir(destination);
const save=(name,value)=>fs.writeFile(destination+'/'+name,JSON.stringify(value,null,2)+'\n');
const environment={GHIDRA_INSTALL_DIR:'/opt/homebrew/Cellar/ghidra/12.1.4/libexec',JAVA_HOME:'/opt/homebrew/Cellar/openjdk/27/libexec/openjdk.jdk/Contents/Home',REA_GHIDRA_STARTUP_TIMEOUT_MS:'330000',REA_MCP_MAX_RESPONSE_BYTES:'10485760'};
const run=createVerifierRun(),transport=new StdioClientTransport({command:process.execPath,args:[pkg+'/scripts/rea.mjs','mcp'],env:{PATH:process.env.PATH??'/usr/bin:/bin',REA_LOG_LEVEL:'silent',REA_PROCESS_RUN_ID:run.run_id,...environment},stderr:'pipe'});
let stderr='';transport.stderr?.on('data',b=>{stderr+=b.toString().slice(0,Math.max(0,2097152-stderr.length));});
const client=new Client({name:'rea-mips-relocatable-source-proof',version:'1'}),ajv=new Ajv2020({strict:false,validateFormats:false}),validators=new Map();let catalog=[],calls=[],steps=[],fatal;const labels=new Set();
function validator(schema){assert.ok(ajv.validateSchema(schema));const id=schema.$id;if(id&&validators.has(id)){const old=validators.get(id);assert.deepEqual(old.schema,schema);return old.validate;}const validate=ajv.compile(schema);if(id)validators.set(id,{schema,validate});return validate;}
async function call(fixture,category,label,name,args={},expect=true,facts={}){
 assert.ok(!labels.has(label));labels.add(label);const advertised=catalog.find(t=>t.name===name);assert.ok(advertised);const valid=validator(advertised.inputSchema);assert.ok(valid(args),JSON.stringify(valid.errors));
 const step={label,name,arguments:args,expect_success:expect,oracle:{fixture:fixture.id,category,...facts}};steps.push(step);const started=Date.now();const reply=await client.callTool({name,arguments:args},{timeout:390000});await save(label+'.reply.json',reply);
 const row={label,name,arguments:args,reply:label+'.reply.json',is_error:reply.isError===true,elapsed_ms:Date.now()-started,thrown:null};let value;
 if(!reply.isError){value=reply.structuredContent;assert.ok(value);const validate=validator(advertised.outputSchema);assert.ok(validate(value),JSON.stringify(validate.errors));toolContract(name).outputSchema.parse(value);assert.deepEqual(JSON.parse(reply.content.find(c=>c.type==='text').text),value);if(value.evidence_id){parseEvidence(value);row.evidence_id=value.evidence_id;await save(label+'.evidence.json',value);}}
 calls.push(row);await save('invocations.json',calls);await fs.writeFile(out+'/matrix-'+attempt+'.plan.json',JSON.stringify({runtime_root:pkg,output_dir:destination,environment,timeout_ms:390000,oracle_receipt:out+'/fixture-oracles.json',oracle_receipt_sha256:createHash('sha256').update(receiptBytes).digest('hex'),snapshot:out+'/rel-soft-'+attempt+'.snapshot.json',steps,target_executed:false},null,2)+'\n');
 console.log(JSON.stringify({event:'call',label,name,error:row.is_error,ms:row.elapsed_ms,evidence_id:row.evidence_id}));assert.equal(row.is_error,!expect,label);return value;
}
function address(image,section,offset){const rows=image.observations.mappings.filter(m=>m.block===section&&m.initialized&&m.source_file_index===0);assert.equal(rows.length,1,section);return '0x'+(BigInt(rows[0].start)+BigInt(offset)).toString(16);}
const cache='mips32r2-little-soft-rel';let cachedDocument;
try{
 await client.connect(transport);catalog=(await client.listTools()).tools;await save('catalog.json',catalog);
 for(const f of source.fixtures){
  const file=path.join(source.binary_directory,f.filename),bytes=await fs.readFile(file);assert.equal(bytes.length,f.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),f.sha256);
  await call(f,f.expected_provider_admission?'open':'refusal',f.id+'-open','open_binary',{path:file,provider_id:'ghidra'},f.expected_provider_admission);
  if(!f.expected_provider_admission)continue;
  const variant=variants.get(f.source_variant),baseline=f.baseline_is_direct_compiler_object;
  const image=await call(f,'image',f.id+'-image','inspect_native_load_image');
  if(!f.expected_incomplete_relocations){
   await call(f,'segments',f.id+'-segments','list_segments');
   await call(f,'names',f.id+'-names','list_names');
   for(const fn of baseline?f.functions:[f.functions.find(fn=>fn.name==='rel_pow_bits')]){
    const proc=address(image.normalized_result,fn.section_name,fn.section_offset);
    await call(f,'instructions',f.id+'-'+fn.name+'-instructions','read_function_instructions',{procedure:proc},true,{function:fn.name});
    await call(f,'pseudo',f.id+'-'+fn.name+'-pseudo','procedure_pseudo_code',{procedure:proc},true,{function:fn.name});
    if(baseline)await call(f,'function-bytes',f.id+'-'+fn.name+'-bytes','read_bytes',{address:proc,length:fn.size},true,{function:fn.name});
   }
  }
  const rels=variant.relocations.filter(r=>r.target_allocated);
  const selected=baseline?rels:f.expected_incomplete_relocations?rels.filter(r=>f.expected_kind==='deferred'?r.type===5&&r.symbol_index===f.relocation_mutation.symbol_index:r.entry_file_offset===f.relocation_mutation.entry_file_offset):[];
  for(const r of selected){await call(f,'relocation-word',f.id+'-relocation-'+r.id,'read_bytes',{address:address(image.normalized_result,r.target_section,r.offset),length:4},true,{relocation_id:r.id});}
  if(baseline){
   const entry=f.functions.find(fn=>fn.name==='rel_entry');await call(f,'callees',f.id+'-entry-callees','procedure_callees',{procedure:address(image.normalized_result,entry.section_name,entry.section_offset)});
   const first=rels[0];await call(f,'offset',f.id+'-first-relocation-offset','address_to_file_offset',{address:address(image.normalized_result,first.target_section,first.offset)},true,{expected_offset:first.site_file_offset});
  }
  if(f.id===cache){
   const docs=await call(f,'documents',f.id+'-documents','list_documents');assert.equal(docs.normalized_result.length,1);cachedDocument=docs.normalized_result[0];
   await call(f,'cache-instructions',f.id+'-cache-instructions','read_function_instructions',{procedure:'rel_entry',document:cachedDocument});
  }
  await call(f,'close',f.id+'-close','close_binary',f.id===cache?{snapshot_path:out+'/rel-soft-'+attempt+'.snapshot.json'}:{});
 }
 const f=source.fixtures.find(f=>f.id===cache);await call(f,'replay-open','replay-open','open_binary',{path:path.join(source.binary_directory,f.filename),provider_id:'ghidra',snapshot_path:out+'/rel-soft-'+attempt+'.snapshot.json'});
 await call(f,'replay-instructions','replay-instructions','read_function_instructions',{procedure:'rel_entry',document:cachedDocument});await call(f,'close','replay-close','close_binary');
}catch(error){fatal={name:error.name,message:error.message,stack:error.stack};await save('fatal.json',fatal);console.log(JSON.stringify({event:'fatal',...fatal}));}
finally{await client.close();await transport.close();await fs.writeFile(destination+'/stderr.log',stderr);const lineage=await completeVerifierRun(run);await save('summary.json',{status:fatal?'failed':'completed',tools:catalog.length,calls:calls.length,successful:calls.filter(c=>!c.is_error).length,errors:calls.filter(c=>c.is_error).length,verifier_run:lineage});console.log(JSON.stringify({event:'closed',lineage}));}
if(fatal)process.exitCode=1;
