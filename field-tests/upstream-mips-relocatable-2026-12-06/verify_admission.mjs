// Production parsing/policy preflight only; not a native-provider qualification.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const out=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(out,'../..');
const runtime=process.argv[2]??root+'/rea-local';
const {parseBinaryTarget}=await import(pathToFileURL(runtime+'/dist/application/BinaryTargetResolver.js'));
const {ghidraMipsUnsupportedReason}=await import(pathToFileURL(runtime+'/dist/ghidra/GhidraMipsProfile.js'));
const receipt=await fs.readFile(out+'/fixture-oracles.json');
const oracle=JSON.parse(receipt),records=[];
for(const f of oracle.fixtures){
 const input=path.join(oracle.binary_directory,f.filename),bytes=await fs.readFile(input);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),f.sha256);assert.equal(bytes.length,f.bytes);
 const parsed=await parseBinaryTarget(input);
 const reason=parsed.ok?ghidraMipsUnsupportedReason(parsed.value):parsed.error.message;
 const accepts=parsed.ok&&reason===null;
 records.push({fixture:f.id,parser_ok:parsed.ok,expected_admission:f.expected_provider_admission,accepts,reason,match:accepts===f.expected_provider_admission,...(parsed.ok?{target:parsed.value}:{error:{tag:parsed.error._tag,message:parsed.error.message}})});
 console.log(JSON.stringify({fixture:f.id,expected:f.expected_provider_admission,accepts,reason}));
}
await fs.writeFile(out+'/admission-preflight.json',JSON.stringify({scope:'Production parser and policy only; no native-provider support claim',receipt_sha256:createHash('sha256').update(receipt).digest('hex'),records},null,2)+'\n');
assert.equal(records.filter(r=>!r.match).length,0,JSON.stringify(records.filter(r=>!r.match).map(({fixture,reason})=>({fixture,reason}))));
