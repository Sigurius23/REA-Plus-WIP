// Run the saved upstream parser on independently frozen inert byte carriers.
// This neither fetches upstream nor executes code from an analyzed artifact.
import fs from 'node:fs/promises';import path from 'node:path';import {pathToFileURL,fileURLToPath} from 'node:url';import {createRequire} from 'node:module';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';
const out=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(out,'../..'),pkg=path.join(root,'rea-local');
const source=path.join(pkg,'.cache/upstream-review-2026-12-09');const req=createRequire(pkg+'/package.json'),ts=req('typescript-termux');
const {execFileSync}=await import('node:child_process');const revision='9d27f774837753b84c83e0dbbdf9e5bd595552b7';
const scratch=await fs.mkdtemp('/private/tmp/rea-upstream-elf-dependencies-');await fs.writeFile(scratch+'/package.json','{"type":"module"}\n');await fs.symlink(pkg+'/node_modules',scratch+'/node_modules','dir');const files=[];const seen=new Set();
const sha=b=>createHash('sha256').update(b).digest('hex');
async function compile(relative){if(seen.has(relative))return;seen.add(relative);const raw=execFileSync('git',['-C',source,'show',revision+':'+relative],{maxBuffer:16777216}),text=raw.toString('utf8');const js=ts.transpileModule(text,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2023,verbatimModuleSyntax:true}}).outputText;const dest=path.join(scratch,relative.replace(/\.ts$/,'.js'));await fs.mkdir(path.dirname(dest),{recursive:true});await fs.writeFile(dest,js);files.push({path:relative,sha256:sha(raw),bytes:raw.length});for(const {fileName} of ts.preProcessFile(js).importedFiles)if(fileName.startsWith('.')){assert.ok(fileName.endsWith('.js'));await compile(path.normalize(path.join(path.dirname(relative),fileName.replace(/\.js$/,'.ts'))));}}
await compile('src/native/elf/KernelBuildConfig.ts');await compile('src/domain/native/kernelBuildConfig.ts');
const {parseKernelBuildConfigFromHandle}=await import(pathToFileURL(scratch+'/src/native/elf/KernelBuildConfig.js'));
const {inspectKernelBuildConfigInputSchema}=await import(pathToFileURL(scratch+'/src/domain/native/kernelBuildConfig.js'));
const receipt=JSON.parse(await fs.readFile(out+'/oracles.json','utf8')),results=[];
for(const id of ['raw','long-banner','oversize-then-valid','candidate-cap','bz-padded-large']){
 const f=receipt.fixtures.find(x=>x.id===id),c=receipt.cases.find(x=>x.id===id);let bytes;
 if(f.hex)bytes=Buffer.from(f.hex,'hex');else bytes=await fs.readFile(f.path);assert.equal(sha(bytes),f.sha256);
 const reads=[];let error=null,result=null;
 const sourceBytes={size:bytes.length,readRange:async(offset,length)=>{reads.push({offset,length});if(length>16777216)throw Object.assign(new Error('Probe blocked stored allocation before reading'),{code:'PROBE_STORED_READ_LIMIT'});return bytes.subarray(offset,offset+length);}};
 const input=inspectKernelBuildConfigInputSchema.parse({path:f.path,...(id==='oversize-then-valid'?{max_config_bytes:64}:{})});
 try{result=await parseKernelBuildConfigFromHandle(sourceBytes,{path:f.path,sha256:f.sha256,bytes:f.bytes},input);}catch(cause){error={name:cause.name,message:cause.message,code:cause.code??null};}
 results.push({id,input,result,error,reads,max_requested_read:Math.max(...reads.map(r=>r.length))});
}
const result={source_root:source,upstream_head:revision,source_files:files.sort((a,b)=>a.path.localeCompare(b.path)),scratch,target_executed:false,fixture_receipt_sha256:sha(await fs.readFile(out+'/oracles.json')),results};await fs.writeFile(out+'/upstream-probe.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({modules:files.length,cases:results.map(r=>({id:r.id,config:r.result?.config?.status,coverage:r.result?.coverage?.status,banner:r.result?.banner?.status,error:r.error,max_requested_read:r.max_requested_read}))}));
