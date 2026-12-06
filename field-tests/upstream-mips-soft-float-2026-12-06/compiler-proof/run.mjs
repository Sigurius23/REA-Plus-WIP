import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const out=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(out,'../../..'),pkg=root+'/rea-local';
const {createVerifierRun,completeVerifierRun}=await import(pathToFileURL(pkg+'/scripts/lib/verifier-run.mjs'));
const {PrivateRuntimeRoot}=await import(pathToFileURL(pkg+'/dist/process/PrivateRuntimeRoot.js'));
const {runOwnedCommand}=await import(pathToFileURL(pkg+'/dist/process/OwnedCommand.js'));
const {ghidraJavaLaunch}=await import(pathToFileURL(pkg+'/dist/ghidra/GhidraJavaLaunch.js'));
const {resolveGhidraMipsSoftFloatModule,snapshotGhidraMipsSoftFloatModule}=await import(pathToFileURL(pkg+'/dist/ghidra/GhidraMipsSoftFloat.js'));
const record=path.join(out,process.argv[2]??'attempt01');await fs.mkdir(record);
const run=createVerifierRun(),runtime=await PrivateRuntimeRoot.create({prefix:'rea-mips-compiler-model-proof-'});
const install='/opt/homebrew/Cellar/ghidra/12.1.4/libexec',java='/opt/homebrew/Cellar/openjdk/27/libexec/openjdk.jdk/Contents/Home';
const hash=b=>createHash('sha256').update(b).digest('hex');
let report={status:'failed',run_id:run.run_id};
function regs(row,expected){assert.deepEqual(new Set(row.registers),new Set(expected));assert.equal(row.bytes,expected.length*4);assert.equal(row.unassigned_storage,false);assert.equal(row.bad_storage,false);}
function stack(row,offset,bytes){assert.equal(row.registers,null);assert.equal(row.varnodes_in_api_order.length,1);const vn=row.varnodes_in_api_order[0];assert.equal(vn.space,'stack');assert.equal(vn.offset,offset);assert.equal(row.bytes,bytes);assert.equal(row.unassigned_storage,false);assert.equal(row.bad_storage,false);}
try {
 const modules=[],qualified=[];
 for(const byteOrder of ['little','big']){
  const resolved=await resolveGhidraMipsSoftFloatModule({status:'available',platform:process.platform,providerVersion:'12.1.4',installDir:install},byteOrder);
  if(!resolved.ok)throw resolved.error;
  qualified.push(resolved.value);modules.push(await snapshotGhidraMipsSoftFloatModule(resolved.value,runtime.path));
 }
 for(const name of ['home','tmp','config','cache','data','project'])await fs.mkdir(runtime.path+'/'+name,{mode:0o700});
 const carrier=runtime.path+'/inert.bin';await fs.writeFile(carrier,Buffer.alloc(16),{flag:'wx',mode:0o600});
 const environment={PATH:process.env.PATH??'/usr/bin:/bin',HOME:runtime.path+'/home',TMPDIR:runtime.path+'/tmp',JAVA_HOME:java,REA_PROCESS_RUN_ID:run.run_id,JAVA_TOOL_OPTIONS:'',_JAVA_OPTIONS:'',JDK_JAVA_OPTIONS:'',GHIDRA_JAVA_OPTIONS:'',GHIDRA_HEADLESS_JAVA_OPTIONS:'',GHIDRA_HEADLESS_MAXMEM:'768M',XDG_CONFIG_HOME:runtime.path+'/config',XDG_CACHE_HOME:runtime.path+'/cache',XDG_DATA_HOME:runtime.path+'/data'};
 const observedPath=runtime.path+'/observed.json';
 const headlessArguments=[runtime.path+'/project','model-proof','-import',carrier,'-loader','BinaryLoader','-processor','MIPS:LE:32:default','-cspec','default','-noanalysis','-readOnly','-deleteProject','-log',runtime.path+'/ghidra.log','-scriptlog',runtime.path+'/script.log','-scriptPath',out,'-postScript',out+'/ReaMipsSoftFloatProof.java',observedPath];
 const launch=await ghidraJavaLaunch({platform:process.platform,analyzeHeadlessPath:install+'/support/analyzeHeadless',javaHome:java,homeRoot:runtime.path+'/home',tempRoot:runtime.path+'/tmp',arguments:headlessArguments,environment});
 const args=['-Dghidra.external.modules='+modules.join(path.delimiter),...launch.arguments];
 await fs.writeFile(record+'/invocation.json',JSON.stringify({command:launch.command,arguments:args,qualified_modules:qualified,script_sha256:hash(await fs.readFile(out+'/ReaMipsSoftFloatProof.java')),carrier_sha256:hash(await fs.readFile(carrier)),scope:'Independent owned ProgramDB compiler model only; inert carrier; explicit supplied formal types; no prototype recovery or target execution'},null,2)+'\n');
 const snapshot=await runOwnedCommand({command:launch.command,arguments:args,runId:run.run_id,expectedCommand:launch.command,env:launch.environment,hostEnvironment:{}},{timeoutMs:180000,diagnosticBytes:2*1024*1024,acceptNonZeroExit:true});
 await fs.writeFile(record+'/process.json',JSON.stringify(snapshot,null,2)+'\n');
 for(const name of ['ghidra.log','script.log'])try{await fs.copyFile(runtime.path+'/'+name,record+'/'+name);}catch{}
 assert.equal(snapshot.exitCode,0,JSON.stringify(snapshot));
 const observed=JSON.parse(await fs.readFile(observedPath,'utf8'));await fs.writeFile(record+'/observed.json',JSON.stringify(observed,null,2)+'\n');
 for(const endian of ['LE','BE']){
  const priv=observed.contexts[endian+'_private'],stock=observed.contexts[endian+'_stock'];
  assert.equal(priv.language_id,'MIPS:'+endian+':32:REA-o32-soft');assert.equal(priv.compiler_spec_id,'rea-o32-soft');
  assert.equal(stock.language_id,'MIPS:'+endian+':32:default');assert.equal(stock.compiler_spec_id,'default');
  const c=priv.locations,s=stock.locations;
  regs(c.float_return_and_two_args[0],['v0']);regs(c.float_return_and_two_args[1],['a0']);regs(c.float_return_and_two_args[2],['a1']);
  for(const name of ['double_return_and_two_args','int64_return_and_two_args']){
   regs(c[name][0],['v0','v1']);regs(c[name][1],['a0','a1']);regs(c[name][2],['a2','a3']);
   for(const [row,first] of [[c[name][0],'v0'],[c[name][1],'a0'],[c[name][2],'a2']]){
    const offset=row.varnodes_in_api_order.find(x=>x.register===first)?.storage_memory_byte_offset;assert.equal(offset,0);
   }
  }
  for(const name of ['double_after_one_int','int64_after_one_int'])regs(c[name][2],['a2','a3']);
  for(const name of ['double_after_three_ints','int64_after_three_ints'])stack(c[name].at(-1),'10',8);
  stack(c.fifth_integer.at(-1),'10',4);stack(c.double_after_five_ints.at(-1),'18',8);
  regs(c.float_then_double[1],['a0']);regs(c.float_then_double[2],['a2','a3']);
  for(const name of ['int64_return_and_two_args','int64_after_one_int','int64_after_three_ints','fifth_integer','three_byte_aggregate'])assert.deepEqual(c[name],s[name]);
  for(const name of ['float_return_and_two_args','double_return_and_two_args']){
   assert.ok(s[name][0].registers.some(x=>/^f/u.test(x)));assert.ok(s[name][1].registers.some(x=>/^f/u.test(x)));
  }
  const v=priv.variadic_locations;regs(v.double_after_one_fixed_int[2],['a2','a3']);stack(v.double_after_three_fixed_ints.at(-1),'10',8);regs(v.fixed_float_then_optional_double[1],['a0']);regs(v.fixed_float_then_optional_double[2],['a2','a3']);
 }
 report={...report,status:'passed',target_executed:false,prototype_recovery:false,supplied_formal_types:true,separate_owned_programdb_contexts:4,private_module_discovered:true,compiler_register_layout_observed:true,installed_files_modified:false};
} catch(e) {if(e.snapshot)await fs.writeFile(record+'/failure-process.json',JSON.stringify(e.snapshot,null,2)+'\n');report.failure={name:e.name,message:e.message,stack:e.stack};}
finally {
 try{await runtime.close();report.private_runtime_cleanup='complete';}catch(e){report.private_runtime_cleanup={status:'incomplete',message:e.message};report.status='failed';}
 report.verifier_run=await completeVerifierRun(run);await fs.writeFile(record+'/report.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
}
if(report.status!=='passed')process.exitCode=1;
