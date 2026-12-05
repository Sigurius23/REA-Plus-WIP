import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const out=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(out,'../..');
const {parseBinaryTarget}=await import(pathToFileURL(root+'/rea-local/dist/application/BinaryTargetResolver.js'));
const {ghidraRiscvUnsupportedReason}=await import(pathToFileURL(root+'/rea-local/dist/ghidra/GhidraRiscvProfile.js'));
const oracle=JSON.parse(await fs.readFile(out+'/fixture-oracles.json','utf8')),records=[];
const overrides=new Map(JSON.parse(await fs.readFile(out+'/provider-policy-expectations.json','utf8')).overrides.map(r=>[r.fixture,r.expected_provider_admission]));
const hash=b=>createHash('sha256').update(b).digest('hex');
for(const f of oracle.fixtures){
 const file=path.join(oracle.binary_directory,f.filename),bytes=await fs.readFile(file);
 assert.equal(hash(bytes),f.sha256);assert.equal(bytes.length,f.bytes);
 const parsed=await parseBinaryTarget(file);const reason=parsed.ok?ghidraRiscvUnsupportedReason(parsed.value):parsed.error.message;
 const accepts=parsed.ok&&reason===null;
 records.push({fixture:f.id,parser_ok:parsed.ok,original_expected_admission:f.expected_baseline_admission,expected_admission:overrides.get(f.id)??f.expected_baseline_admission,accepts,reason,match:accepts===(overrides.get(f.id)??f.expected_baseline_admission),
  ...(parsed.ok?{target:parsed.value}:{error:{tag:parsed.error._tag,message:parsed.error.message}})});
 console.log(JSON.stringify({fixture:f.id,expected:f.expected_baseline_admission,accepts,reason}));
}
await fs.writeFile(out+'/admission-preflight.json',JSON.stringify({scope:'Production parser and policy only; no provider/native support claim',records},null,2)+'\n');
assert.equal(records.filter(x=>!x.match).length,0,JSON.stringify(records.filter(x=>!x.match).map(({fixture,reason})=>({fixture,reason}))));
