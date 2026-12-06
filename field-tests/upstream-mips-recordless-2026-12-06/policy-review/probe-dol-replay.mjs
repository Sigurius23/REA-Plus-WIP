// Constructor-only provider-boundary counterexample: no execute, JVM, target read or launch.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const out=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(out,'../../..'),pkg=root+'/rea-local';
const {parseConfig}=await import(pathToFileURL(pkg+'/dist/config/parseConfig.js'));
const {GhidraProvider}=await import(pathToFileURL(pkg+'/dist/ghidra/GhidraProvider.js'));
const {admitGamecubeDol}=await import(pathToFileURL(pkg+'/dist/domain/gamecubeDolAdmission.js'));
const {silentLogger}=await import(pathToFileURL(pkg+'/dist/logger.js'));
const config=parseConfig({GHIDRA_INSTALL_DIR:'/inert/mock-ghidra'});if(!config.ok)throw config.error;
let constructions=0,starts=0;
const provider=new GhidraProvider(config.value,silentLogger,{}, {
 platform:'linux',architecture:'x64',readText:()=> 'application.version=12.1.4\n',executable:()=>true,
 probeJava:()=>({version:'21.0.11',major:21,home:'/inert/mock-jdk',bits:64,runtime:'jdk'})
},()=>{constructions++;return{start:async()=>{starts++;throw new Error('Forbidden native start');},callTool:async()=>{throw new Error('Forbidden tool call');},close:async()=>({ok:true,value:null})};});
const bytes=Buffer.alloc(0x104);bytes.writeUInt32BE(0x100,0);bytes.writeUInt32BE(0x80003100,0x48);bytes.writeUInt32BE(4,0x90);bytes.writeUInt32BE(0x80003100,0xe0);
const dol=admitGamecubeDol({bytes});if(!dol.ok)throw dol.error;
const dolTarget={path:'/inert/game.dol',sha256:'a'.repeat(64),kind:'executable',format:'gamecube-dol',architecture:'powerpc',availableArchitectures:['powerpc'],gamecubeDol:dol.value};
const elfTarget={path:'/inert/x86.elf',sha256:'b'.repeat(64),kind:'executable',format:'elf',architecture:'x86_64',availableArchitectures:['x86_64']};
assert.equal(provider.inspectTargetSupport(elfTarget).status,'supported');
const resolved=await provider.resolveAnalysisProfile(dolTarget);if(!resolved.ok)throw resolved.error;
assert.equal(resolved.value.profile.parameters.loader,'BinaryLoader');
const client=provider.createClient(elfTarget,resolved.value.profile);
assert.equal(constructions,1);assert.equal(starts,0);await client.close();
const sha=b=>createHash('sha256').update(b).digest('hex');
const current=await fs.readFile(pkg+'/src/ghidra/GhidraProviderClient.ts','utf8');
// Current source has the same one-direction DOL guard. The new ELF-selection
// symmetry does not apply because DOL has a separate dol-header-map-v1 selection.
assert.ok(current.includes('if (target.format === "gamecube-dol") {'));
assert.equal(resolved.value.profile.parameters.language_selection,'dol-header-map-v1');
const report={counterexample_confirmed:true,scope:'Compiled provider constructor boundary; current DOL guard source inspected unchanged; no native start or target read',dol_target:dolTarget,replayed_target:elfTarget,committed_parameters:resolved.value.profile.parameters,constructed_clients:constructions,native_starts:starts,source_guard_sha256:sha(current),compiled_client_sha256:sha(await fs.readFile(pkg+'/dist/ghidra/GhidraProviderClient.js'))};
await fs.writeFile(out+'/dol-replay-probe.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({counterexample_confirmed:true,constructed_clients:constructions,native_starts:starts}));
