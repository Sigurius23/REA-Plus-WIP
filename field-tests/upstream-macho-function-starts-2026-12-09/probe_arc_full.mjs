// Real production provider, complete observed address vector; this is not an MCP transcript.
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const out=path.dirname(fileURLToPath(import.meta.url));
const manifestBytes=await fs.readFile(out+'/runtime-manifest.json'),manifest=JSON.parse(manifestBytes),pkg=manifest.runtime_root,suffix=process.argv[2]??'';assert.match(suffix,/^[a-z0-9.-]*$/u);
const {MachoFunctionStartsProvider}=await import(pathToFileURL(pkg+'/dist/native/apple/MachoFunctionStartsProvider.js'));
const {inspectMachoFunctionStartsInputSchema,machoFunctionStartsSchema,machoFunctionStartsMatchesSelection}=await import(pathToFileURL(pkg+'/dist/domain/native/machoFunctionStarts.js'));
const target=path.resolve(out,'../../rea-local/.cache/arc-fixed-inputs-2026-11-13/Arc-arm64');
const input=inspectMachoFunctionStartsInputSchema.parse({path:target,max_file_bytes:134217728,max_output_bytes:134217728,limit:4294967295});
const provider=new MachoFunctionStartsProvider();
const start=Date.now();
try {
 const result=await provider.inspect(input);if(!result.ok)throw result.error;
 const report=machoFunctionStartsSchema.parse(result.value.result);assert.equal(report.coverage.status,'complete');assert.ok(machoFunctionStartsMatchesSelection(report,input));
 const vector=report.starts.map(row=>row.vmaddr+'\n').join('');await fs.writeFile(out+'/arc-observed-starts'+suffix+'.txt',vector,{flag:'wx'});
 const receipt={status:'passed',boundary:'production-file-provider; no MCP transport',runtime_root:pkg,runtime_manifest_sha256:createHash('sha256').update(manifestBytes).digest('hex'),elapsed_ms:Date.now()-start,input,artifact:report.artifact,coverage:report.coverage,page:report.page,vector_sha256:createHash('sha256').update(vector).digest('hex'),target_executed:false};
 await fs.writeFile(out+'/arc-full-provider'+suffix+'.json',JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:'passed',starts:report.starts.length,ms:receipt.elapsed_ms,vector_sha256:receipt.vector_sha256}));
} finally {await provider.close();}
