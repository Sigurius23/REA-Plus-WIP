import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const out=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(out,'../..');
const pkg=root+'/rea-local';
const old=await import(pathToFileURL(pkg+'/.cache/upstream-riscv-attributes-runtime-2026-12-05-attempt02/dist/application/RiscvElfAttributes.js'));
const current=await import(pathToFileURL(pkg+'/dist/application/RiscvElfAttributes.js'));
const source=root+'/field-tests/upstream-riscv-attributes-2026-12-04/fixture-oracles.json';
const receipt=await fs.readFile(source);assert.equal(createHash('sha256').update(receipt).digest('hex'),'974b5131e4ce00490a4a451c201c4c55c8bd9ad5d94f2b682ee9ab0159caed37');
const oracle=JSON.parse(receipt),temporary=await fs.mkdtemp(path.join(os.tmpdir(),'rea-attribute-reader-golden-')),records=[];
try{
 for(const row of oracle.fixtures){
  const bytes=Buffer.from(row.hex,'hex');assert.equal(bytes.length,row.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),row.sha256);
  const file=path.join(temporary,row.filename);await fs.writeFile(file,bytes);const handle=await fs.open(file,'r');
  const bits=bytes[4]===1?32:64,little=bytes[5]===1;
  const metadata={elfClass:bits,byteOrder:little?'little':'big',type:little?bytes.readUInt16LE(16):bytes.readUInt16BE(16),flags:little?bytes.readUInt32LE(bits===32?36:48):bytes.readUInt32BE(bits===32?36:48)};
  try{
   for(const capacity of [0,10485760]){
    const left=await old.readRiscvElfAttributes(handle,metadata,()=>{},{representationBudgetBytes:capacity});
    const right=await current.readRiscvElfAttributes(handle,metadata,()=>{},{representationBudgetBytes:capacity});
    const a=JSON.stringify(left),b=JSON.stringify(right);assert.equal(b,a,row.id+' capacity='+capacity);
    records.push({fixture:row.id,capacity,source_sha256:row.sha256,whole_result_json_equal:true,result_json_sha256:createHash('sha256').update(b).digest('hex')});
   }
  }finally{await handle.close();}
 }
}finally{await fs.rm(temporary,{recursive:true,force:true});}
const report={scope:'Read-only file boundary comparison against the sealed prior runtime. Owned inputs are rematerialized from immutable receipt hex and verified before inspection; no original temporary path identity or public Evidence ID preservation is claimed.',input_materialization:'immutable-receipt-hex',target_executed:false,provider_invoked:false,status:'passed',fixture_files:oracle.fixtures.length,complete_result_comparisons:records.length,ordinary_riscv_reader_json_and_representation_charge_unchanged:true,temporary_cleanup:'complete',records};
await fs.writeFile(out+'/riscv-parser-parity.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({status:report.status,fixture_files:report.fixture_files,complete_result_comparisons:report.complete_result_comparisons,ordinary_riscv_reader_json_and_representation_charge_unchanged:true}));
