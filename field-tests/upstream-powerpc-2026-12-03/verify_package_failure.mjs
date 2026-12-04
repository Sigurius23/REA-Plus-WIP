// Evaluate the actual package-verifier entrypoint with explicit recording ports.
// Requires Node --experimental-vm-modules. No package install/provider is run.
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createContext,SourceTextModule,SyntheticModule} from 'node:vm';
import assert from 'node:assert/strict';

const out=path.dirname(fileURLToPath(import.meta.url)),root=path.dirname(path.dirname(out));
const sourcePath=root+'/rea-local/scripts/verify-package.mjs',source=await readFile(sourcePath,'utf8');
const cases=[{name:'success'},{name:'primary',primary:new Error('primary-stage')},
 {name:'undefined-primary',primary:undefined},{name:'cleanup',cleanup:new Error('cleanup')},
 {name:'primary-and-cleanup',primary:new Error('primary-stage'),cleanup:new Error('cleanup')},
 {name:'primary-and-audit',primary:new Error('primary-stage'),audit:new Error('audit')}];
const records=[];
for(const scenario of cases){
 const events=[],output=[];
 const stage=name=>async()=>{events.push(name);return {};};
 const context=createContext({AggregateError,performance:{now:()=>0},
  process:{platform:'darwin',cwd:()=>'/source',env:{},stdout:{write:value=>output.push(value)},stderr:{write:()=>{}}}});
 const ports={
  'node:fs/promises':{
   mkdtemp:async()=>{events.push('allocate');return '/owned/workspace';},
   rm:async()=>{events.push('cleanup');if(Object.hasOwn(scenario,'cleanup'))throw scenario.cleanup;},
  },
  'node:os':{tmpdir:()=>'/owned'},'node:path':{join:path.join},
  '../dist/contracts/toolContracts.js':{TOOL_CONTRACTS:[{}]},
  '../dist/identity.js':{PRODUCT_IDENTITY:{packageName:'fixture',mcpCommand:'fixture mcp'}},
  '../dist/mcpStartupPolicy.js':{MCP_STARTUP_POLICY:{}},
  './verify-package-prompts.mjs':{names:[]},
  './verify-repository-skill.mjs':{verifyRepositorySkill:stage('skill')},
  './verify-package-pack.mjs':{verifyPackagePack:async()=>{
   events.push('archive');if(Object.hasOwn(scenario,'primary'))throw scenario.primary;return {tarball:'archive'};
  }},
  './verify-package-environment.mjs':{verifyPackageEnvironment:async()=>({prefix:'prefix',environment:{}})},
  './verify-package-install.mjs':{verifyPackageInstall:async()=>({cli:'cli',packageRunnerCli:'runner'})},
  './verify-package-update.mjs':{verifyPackageUpdate:stage('update')},
  './verify-package-discovery.mjs':{verifyPackageDiscovery:async()=>({supportedSetupHost:false,hopperSetupSupported:false})},
  './verify-package-artifact.mjs':{verifyPackageArtifactAndElectron:async()=>({artifactArchive:'artifact'})},
  './verify-package-managed.mjs':{verifyManaged:stage('managed')},
  './verify-package-unknown-provider.mjs':{verifyUnknownProvider:stage('unknown')},
  './verify-package-platform.mjs':{verifyPackagePlatform:stage('platform')},
  './verify-package-capabilities.mjs':{verifyPackageCapabilitiesAndSearch:stage('capabilities')},
  './verify-package-evidence.mjs':{verifyPackageEvidence:stage('evidence')},
  './verify-package-setup.mjs':{verifyPackageSetup:stage('setup')},
  './verify-package-mcp.mjs':{verifyPackageMcp:stage('mcp')},
  './lib/mcp-startup-probe.mjs':{measureMcpStartup:stage('startup'),profileMcpModuleLoading:stage('module-loading')},
  './lib/verifier-run.mjs':{
   createVerifierRun:()=>({run_id:'recording-port',verifier_pid:1,parent_pid:0}),
   completeVerifierRun:async run=>{
    events.push('audit');if(Object.hasOwn(scenario,'audit'))throw scenario.audit;
    return {...run,process_lineage:{status:'recording-port',descendants:[]}};
   },
  },
 };
 const module=new SourceTextModule(source,{context,identifier:sourcePath});
 await module.link(async identifier=>{
  const exports=ports[identifier];assert.ok(exports,`Unmodeled import ${identifier}`);
  return new SyntheticModule(Object.keys(exports),function(){
   for(const [name,value] of Object.entries(exports))this.setExport(name,value);
  },{context});
 });
 let result;
 try{await module.evaluate();result={ok:true};}catch(error){result={ok:false,error};}
 assert.deepEqual(events.slice(-2),['cleanup','audit'],scenario.name);
 assert.equal(output.length,1,scenario.name);
 const report=JSON.parse(output[0]);
 const expected=['primary','cleanup','audit'].filter(key=>Object.hasOwn(scenario,key)).map(key=>scenario[key]);
 if(expected.length===0){assert.equal(result.ok,true);assert.equal(report.cli,true);}
 else{
  assert.equal(result.ok,false);assert.equal(report.status,'failed');assert.ok(!Object.hasOwn(report,'cli'));
  if(expected.length===1)assert.equal(result.error,expected[0],scenario.name);
  else{
   assert.ok(result.error instanceof AggregateError);
   assert.equal(result.error.cause,expected[0]);assert.equal(result.error.errors.length,expected.length);
   expected.forEach((value,index)=>assert.equal(result.error.errors[index],value));
  }
 }
 assert.equal(report.retained_workspace,Object.hasOwn(scenario,'cleanup')?'/owned/workspace':undefined);
 records.push({scenario:scenario.name,cleanup_and_audit_attempted:true,primary_identity_preserved:true,
  success_not_claimed_on_failure:expected.length>0,retained_workspace:report.retained_workspace??null});
}
const receipt={status:'passed',source:sourcePath,source_sha256:createHash('sha256').update(source).digest('hex'),
 scope:'Fault-injected real driver control flow with recording ports; not real package/provider or native-lineage qualification',records};
await writeFile(out+'/package-failure-controls.json',JSON.stringify(receipt,null,2)+'\n');
console.log(JSON.stringify({status:'passed',cases:records.length}));
