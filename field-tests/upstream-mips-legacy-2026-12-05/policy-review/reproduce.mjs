// Exercise owned declaration readers with inert in-memory FileHandle ports.
// This neither invokes a native provider nor executes any target bytes.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const out=path.dirname(fileURLToPath(import.meta.url));
const [runtime,phase,destination]=process.argv.slice(2);
assert.ok(runtime&&path.isAbsolute(runtime),'Supply an absolute frozen/current runtime root');
assert.ok(['before','after'].includes(phase),'Phase must be before or after');
const filename=path.resolve(destination??path.join(out,phase+'.json'));
const receiptBytes=await fs.readFile(path.join(out,'fixtures.json'));
const receipt=JSON.parse(receiptBytes);const sha=b=>createHash('sha256').update(b).digest('hex');
const importRuntime=name=>import(pathToFileURL(path.join(runtime,name)));
const {readMipsElfAbiFlags}=await importRuntime('dist/application/MipsElfAbiFlags.js');
const {ghidraMipsUnsupportedReason}=await importRuntime('dist/ghidra/GhidraMipsProfile.js');
const {readRiscvElfAttributes}=await importRuntime('dist/application/RiscvElfAttributes.js');
const {ghidraRiscvUnsupportedReason}=await importRuntime('dist/ghidra/GhidraRiscvProfile.js');
function memory(bytes){
 return {stat:async()=>({size:bytes.length}),read:async(target,offset,length,position)=>{
  assert.ok(Number.isSafeInteger(position)&&position>=0);
  const count=Math.min(length,Math.max(0,bytes.length-position));
  bytes.copy(target,offset,position,position+count);return {bytesRead:count,buffer:target};
 }};
}
const rows=[];
for(const f of receipt.fixtures){
 const bytes=Buffer.from(f.hex,'hex');assert.equal(bytes.length,f.bytes);assert.equal(sha(bytes),f.sha256);
 const source=bytes.subarray(f.declarations.source_offset,f.declarations.source_offset+f.declarations.source_bytes);
 assert.equal(source.toString('hex'),f.declarations.source_hex);assert.equal(sha(source),f.declarations.source_sha256);
 const target={path:'/inert/'+f.id+'.elf',sha256:f.sha256,kind:'executable',format:'elf',architecture:f.family,availableArchitectures:[f.family]};
 const parsed=f.family==='mips'
  ?await readMipsElfAbiFlags(memory(bytes),f.metadata,()=>{})
  :await readRiscvElfAttributes(memory(bytes),f.metadata,()=>{},{representationBudgetBytes:10485760});
 let refusal=null;
 if(parsed.ok){
  if(f.family==='mips'){target.mips={...f.metadata,...parsed.value};refusal=ghidraMipsUnsupportedReason(target);}
  else{target.riscv={...f.metadata,attributes:parsed.value};refusal=ghidraRiscvUnsupportedReason(target);}
 }
 const normalized=parsed.ok?parsed:{ok:false,error:typeof parsed.error==='string'?parsed.error:{name:parsed.error?.name??null,message:parsed.error?.message??String(parsed.error)}};
 const row={fixture:f.id,sha256:f.sha256,parser:normalized,provider_refusal:refusal,provider_admitted:parsed.ok&&refusal===null};
 if(phase==='before'){
  assert.equal(parsed.ok,true,f.id);assert.equal(row.provider_admitted,f.expected_before.provider_admitted,f.id);
  if(f.family==='riscv'){
   assert.equal(parsed.value.status,'complete',f.id);
   assert.ok(parsed.value.sources.every(s=>s.parseStatus==='complete'&&s.issues.length===0),f.id);
  }
 }else if(!f.sht_compressed){
  assert.equal(parsed.ok,true,f.id);
  if(f.family==='mips'){
   assert.deepEqual(parsed.value.abiFlags,{version:0,isaLevel:32,isaRevision:2,gprSize:1,cpr1Size:1,cpr2Size:0,fpAbi:1,isaExtension:0,ases:0,flags1:0,flags2:0},f.id);
  }else{
   assert.equal(parsed.value.status,'complete',f.id);
   assert.ok(parsed.value.sources.every(s=>s.parseStatus==='complete'&&s.issues.length===0),f.id);
  }
 }else{
  assert.equal(row.provider_admitted,false,f.id+' compressed SHT must not qualify');
  if(!parsed.ok){
   const reason=typeof parsed.error==='string'?parsed.error:parsed.error?.message??'';
   assert.match(reason,/compress|encod/i,f.id+' refusal must identify the encoded declaration');
  }else if(f.family==='mips'){
   // A valid PT record may remain a positive fact, but cannot make the
   // encoded SHT source absent or compatible. Do not require loss of PT facts.
   assert.match(refusal??'',/compress|encod/i,f.id+' refusal must identify the encoded declaration');
  }
  if(parsed.ok&&f.family==='riscv'){
   const sht=parsed.value.sources.filter(s=>s.origin.kind==='section');assert.equal(sht.length,1,f.id);
   assert.ok(sht[0].parseStatus!=='complete'||sht[0].issues.length>0,f.id+' encoded source must be explicitly unqualified');
   assert.deepEqual(sht[0].vendors,[],f.id+' encoded source cannot supply decoded vendors');
   assert.equal(sht[0].fileOffset,f.declarations.source_offset,f.id);
   assert.equal(sht[0].size,f.declarations.source_bytes,f.id);
   assert.equal(sht[0].sourceBytes,f.declarations.source_bytes,f.id);
   assert.equal(sht[0].sha256,f.declarations.source_sha256,f.id);
   if(sht[0].capture.kind==='complete')assert.equal(sht[0].capture.rawHex,f.declarations.source_hex,f.id);
   if(f.byte_order==='little')assert.match(refusal??'',/compress|encod/i,f.id);
  }
 }
 rows.push(row);
}
const report={status:'passed',phase,runtime_root:runtime,receipt_sha256:sha(receiptBytes),cases:rows.length,target_executed:false,native_provider_invoked:false,filesystem_fixture_created:false,port:'in-memory FileHandle read/stat; caller stability, real-descriptor cleanup and native provider behavior are outside this review proof',rows};
await fs.writeFile(filename,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:report.status,phase,cases:rows.length,output:filename,sha256:sha(Buffer.from(JSON.stringify(report,null,2)+'\n'))}));
