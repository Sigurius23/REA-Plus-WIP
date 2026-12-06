// Run only after the coordinator's fixed-runtime build notice. Originals stay untouched.
// This verifies preconstruction refusals, never native sessions or returned Evidence.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
assert.ok(process.argv.includes('--after'),'Explicit --after selects the fixed-runtime check');
const out=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(out,'../../..'),pkg=root+'/rea-local';
const {parseConfig}=await import(pathToFileURL(pkg+'/dist/config/parseConfig.js'));
const {GhidraProvider}=await import(pathToFileURL(pkg+'/dist/ghidra/GhidraProvider.js'));
const {admitRawBinary}=await import(pathToFileURL(pkg+'/dist/domain/rawBinary.js'));
const {admitGamecubeDol}=await import(pathToFileURL(pkg+'/dist/domain/gamecubeDolAdmission.js'));
const {silentLogger}=await import(pathToFileURL(pkg+'/dist/logger.js'));
const config=parseConfig({GHIDRA_INSTALL_DIR:'/inert/mock-ghidra'});if(!config.ok)throw config.error;
let constructions=0,starts=0;
const provider=new GhidraProvider(config.value,silentLogger,{}, {
 platform:'linux',architecture:'x64',readText:()=> 'application.version=12.1.4\n',executable:()=>true,
 probeJava:()=>({version:'21.0.11',major:21,home:'/inert/mock-jdk',bits:64,runtime:'jdk'})
},()=>{constructions++;return{start:async()=>{starts++;throw new Error('Forbidden native start');},callTool:async()=>{throw new Error('Forbidden tool call');},close:async()=>({ok:true,value:null})};});
const raw=admitRawBinary({architecture:'x86_64',loadAddress:'0x1000',entryPoint:'0x1000',fileBytes:16});if(!raw.ok)throw raw.error;
const bytes=Buffer.alloc(0x104);bytes.writeUInt32BE(0x100,0);bytes.writeUInt32BE(0x80003100,0x48);bytes.writeUInt32BE(4,0x90);bytes.writeUInt32BE(0x80003100,0xe0);
const dol=admitGamecubeDol({bytes});if(!dol.ok)throw dol.error;
const sources=[
 {label:'raw',target:{path:'/inert/raw.bin',sha256:'a'.repeat(64),kind:'executable',format:'raw-binary',architecture:'x86_64',availableArchitectures:['x86_64'],rawBinary:raw.value}},
 {label:'dol',target:{path:'/inert/game.dol',sha256:'a'.repeat(64),kind:'executable',format:'gamecube-dol',architecture:'powerpc',availableArchitectures:['powerpc'],gamecubeDol:dol.value}}
];
const elfTarget={path:'/inert/x86.elf',sha256:'b'.repeat(64),kind:'executable',format:'elf',architecture:'x86_64',availableArchitectures:['x86_64']};
assert.equal(provider.inspectTargetSupport(elfTarget).status,'supported');
const cases=[];
for(const {label,target} of sources){
 const resolved=await provider.resolveAnalysisProfile(target);if(!resolved.ok)throw resolved.error;
 const before=constructions,client=provider.createClient(elfTarget,resolved.value.profile);
 assert.equal(constructions,before,label+' replay must refuse before constructing a client');
 const outcome=await client.execute('list_procedures',{});assert.equal(outcome.ok,false);await client.close();
 cases.push({label,source_target:target,replayed_target:elfTarget,profile:resolved.value.profile,constructed_clients:constructions-before,native_starts:starts,refusal:{name:outcome.error.name,message:outcome.error.message,diagnostics:outcome.error.diagnostics??null}});
}
assert.equal(constructions,0);assert.equal(starts,0);
const sha=b=>createHash('sha256').update(b).digest('hex');
const report={status:'passed',scope:'Compiled fixed-provider preconstruction refusal only; no native start or target read',cases,constructed_clients:constructions,native_starts:starts,source_guard_sha256:sha(await fs.readFile(pkg+'/src/ghidra/GhidraProviderClient.ts')),compiled_client_sha256:sha(await fs.readFile(pkg+'/dist/ghidra/GhidraProviderClient.js'))};
await fs.writeFile(out+'/replay-after.json',JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:'passed',cases:cases.length,constructed_clients:constructions,native_starts:starts}));
