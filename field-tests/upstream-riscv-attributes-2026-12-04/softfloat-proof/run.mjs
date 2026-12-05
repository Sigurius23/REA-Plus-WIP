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
const record=path.join(out,process.argv[2]??'attempt02');await fs.mkdir(record);
const run=createVerifierRun(),runtime=await PrivateRuntimeRoot.create({prefix:'rea-softfloat-model-proof-'});
const install='/opt/homebrew/Cellar/ghidra/12.1.4/libexec',java='/opt/homebrew/Cellar/openjdk/27/libexec/openjdk.jdk/Contents/Home';
const hash=b=>createHash('sha256').update(b).digest('hex');
let report={status:'failed',run_id:run.run_id};
try {
 const sourceText=await fs.readFile(pkg+'/src/ghidra/GhidraRiscvSoftFloat.ts','utf8');
 const definition=/const DEFINITIONS = `([^`]*)`;/u.exec(sourceText)?.[1];assert.ok(definition&&!definition.includes('${'));
 const module=runtime.path+'/riscv32-ilp32-module',language=module+'/data/languages';await fs.mkdir(language,{recursive:true});
 const resources=[];
 for(const [src,dest] of [['riscv.ilp32d.sla','rea-rv32-ilp32.sla'],['RV32.pspec','rea-rv32-ilp32.pspec'],['riscv32.cspec','rea-rv32-ilp32.cspec']]) {
  const b=await fs.readFile(install+'/Ghidra/Processors/RISCV/data/languages/'+src);await fs.writeFile(language+'/'+dest,b,{flag:'wx',mode:dest.endsWith('.sla')?0o400:0o600});resources.push({source:src,copied_as:dest,bytes:b.length,sha256:hash(b)});
 }
 await fs.writeFile(module+'/Module.manifest','',{flag:'wx',mode:0o600});await fs.writeFile(language+'/rea-rv32-ilp32.ldefs',definition,{flag:'wx',mode:0o600});
 const oracle=JSON.parse(await fs.readFile(root+'/field-tests/upstream-riscv-2026-12-03/fixture-oracles.json','utf8'));
 const fixture=oracle.fixtures.find(x=>x.id==='rv32-soft-float'),target=oracle.binary_directory+'/'+fixture.filename;
 assert.equal(hash(await fs.readFile(target)),fixture.sha256);
 for(const name of ['home','tmp','config','cache','data','project'])await fs.mkdir(runtime.path+'/'+name,{mode:0o700});
 const environment={PATH:process.env.PATH??'/usr/bin:/bin',HOME:runtime.path+'/home',TMPDIR:runtime.path+'/tmp',JAVA_HOME:java,REA_PROCESS_RUN_ID:run.run_id,JAVA_TOOL_OPTIONS:'',_JAVA_OPTIONS:'',JDK_JAVA_OPTIONS:'',GHIDRA_JAVA_OPTIONS:'',GHIDRA_HEADLESS_JAVA_OPTIONS:'',XDG_CONFIG_HOME:runtime.path+'/config',XDG_CACHE_HOME:runtime.path+'/cache',XDG_DATA_HOME:runtime.path+'/data'};
 const observedPath=runtime.path+'/observed.json';
 const headlessArguments=[runtime.path+'/project','softfloat-proof','-import',target,'-processor','RISCV:LE:32:REA-ilp32','-cspec','rea-ilp32','-noanalysis','-readOnly','-deleteProject','-log',runtime.path+'/ghidra.log','-scriptlog',runtime.path+'/script.log','-scriptPath',out,'-postScript',out+'/ReaSoftFloatProof.java',observedPath];
 const launch=await ghidraJavaLaunch({platform:process.platform,analyzeHeadlessPath:install+'/support/analyzeHeadless',javaHome:java,homeRoot:runtime.path+'/home',tempRoot:runtime.path+'/tmp',arguments:headlessArguments,environment});
 const args=['-Dghidra.external.modules='+module,...launch.arguments];
 await fs.writeFile(record+'/invocation.json',JSON.stringify({command:launch.command,arguments:args,resources,generated_ldefs_sha256:hash(definition),target_sha256:fixture.sha256,scope:'Inert header-mutated carrier; compiler storage model only, not source ABI/function execution'},null,2)+'\n');
 const snapshot=await runOwnedCommand({command:launch.command,arguments:args,runId:run.run_id,expectedCommand:launch.command,env:launch.environment,hostEnvironment:{}},{timeoutMs:180000,diagnosticBytes:2*1024*1024,acceptNonZeroExit:true});
 await fs.writeFile(record+'/process.json',JSON.stringify(snapshot,null,2)+'\n');
 assert.equal(snapshot.exitCode,0,JSON.stringify(snapshot));
 const observed=JSON.parse(await fs.readFile(observedPath,'utf8'));await fs.writeFile(record+'/observed.json',JSON.stringify(observed,null,2)+'\n');
 assert.equal(observed.language_id,'RISCV:LE:32:REA-ilp32');assert.equal(observed.private_integer_model.compiler_spec_id,'rea-ilp32');
 const custom=observed.private_integer_model.locations,stock=observed.stock_double_float_model.locations;
 for(const label of ['float_return_and_two_args','double_return_and_two_args'])assert.ok(custom[label].every(row=>row.registers.every(r=>/^a[0-7]$/u.test(r))));
 assert.deepEqual(new Set(custom.double_return_and_two_args[0].registers),new Set(['a0','a1']));
 assert.deepEqual(new Set(custom.double_return_and_two_args[1].registers),new Set(['a0','a1']));
 assert.deepEqual(new Set(custom.double_return_and_two_args[2].registers),new Set(['a2','a3']));
 assert.deepEqual(stock.double_return_and_two_args[0].registers,['fa0']);assert.deepEqual(stock.double_return_and_two_args[1].registers,['fa0']);
 assert.equal(custom.double_after_eight_integer_args.at(-1).registers,null);assert.ok(custom.double_after_eight_integer_args.at(-1).storage.startsWith('Stack['));assert.equal(custom.double_after_eight_integer_args.at(-1).bytes,8);
 assert.equal(hash(await fs.readFile(target)),fixture.sha256);
 report={...report,status:'passed',target_executed:false,carrier_abi_qualification:false,private_module_discovered:true,compiler_register_layout_observed:true,installed_files_modified:false};
} catch(e) {if(e.snapshot)await fs.writeFile(record+'/failure-process.json',JSON.stringify(e.snapshot,null,2)+'\n');report.failure={name:e.name,message:e.message,stack:e.stack};}
finally {
 try{await runtime.close();report.private_runtime_cleanup='complete';}catch(e){report.private_runtime_cleanup={status:'incomplete',message:e.message};report.status='failed';}
 report.verifier_run=await completeVerifierRun(run);await fs.writeFile(record+'/report.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
}
if(report.status!=='passed')process.exitCode=1;
