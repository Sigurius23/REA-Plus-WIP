// Constructor-only provider-boundary counterexample: no execute, JVM, target read or launch.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const out=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(out,'../../..'),pkg=root+'/rea-local';
const {parseConfig}=await import(pathToFileURL(pkg+'/dist/config/parseConfig.js'));
const {GhidraProvider}=await import(pathToFileURL(pkg+'/dist/ghidra/GhidraProvider.js'));
const {admitRawBinary}=await import(pathToFileURL(pkg+'/dist/domain/rawBinary.js'));
const {silentLogger}=await import(pathToFileURL(pkg+'/dist/logger.js'));
const config=parseConfig({GHIDRA_INSTALL_DIR:'/inert/mock-ghidra'});if(!config.ok)throw config.error;
let constructions=0,starts=0;
const provider=new GhidraProvider(config.value,silentLogger,{}, {
 platform:'linux',architecture:'x64',readText:()=> 'application.version=12.1.4\n',executable:()=>true,
 probeJava:()=>({version:'21.0.11',major:21,home:'/inert/mock-jdk',bits:64,runtime:'jdk'})
},()=>{constructions++;return{start:async()=>{starts++;throw new Error('Forbidden native start');},callTool:async()=>{throw new Error('Forbidden tool call');},close:async()=>({ok:true,value:null})};});
const raw=admitRawBinary({architecture:'x86_64',loadAddress:'0x1000',entryPoint:'0x1000',fileBytes:16});if(!raw.ok)throw raw.error;
const rawTarget={path:'/inert/raw.bin',sha256:'a'.repeat(64),kind:'executable',format:'raw-binary',architecture:'x86_64',availableArchitectures:['x86_64'],rawBinary:raw.value};
const elfTarget={path:'/inert/x86.elf',sha256:'b'.repeat(64),kind:'executable',format:'elf',architecture:'x86_64',availableArchitectures:['x86_64']};
assert.equal(provider.inspectTargetSupport(elfTarget).status,'supported');
const resolved=await provider.resolveAnalysisProfile(rawTarget);if(!resolved.ok)throw resolved.error;
assert.equal(resolved.value.profile.parameters.loader,'BinaryLoader');
const client=provider.createClient(elfTarget,resolved.value.profile);
assert.equal(constructions,1);assert.equal(starts,0);await client.close();
const sha=b=>createHash('sha256').update(b).digest('hex');
const current=await fs.readFile(pkg+'/src/ghidra/GhidraProviderClient.ts','utf8');
// Current source has the same one-direction raw guard. The new ELF-selection
// symmetry does not apply because raw profiles have no language_selection.
assert.ok(current.includes('if (target.format === "raw-binary") {'));
assert.equal(resolved.value.profile.parameters.language_selection,undefined);
const report={counterexample_confirmed:true,scope:'Compiled provider constructor boundary; current raw guard source inspected unchanged; no native start or target read',raw_target:rawTarget,replayed_target:elfTarget,committed_parameters:resolved.value.profile.parameters,constructed_clients:constructions,native_starts:starts,source_guard_sha256:sha(current),compiled_client_sha256:sha(await fs.readFile(pkg+'/dist/ghidra/GhidraProviderClient.js'))};
await fs.writeFile(out+'/raw-replay-probe.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({counterexample_confirmed:true,constructed_clients:constructions,native_starts:starts}));
