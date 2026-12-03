import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import assert from 'node:assert/strict';
const out=path.dirname(fileURLToPath(import.meta.url)),root=path.dirname(path.dirname(out)),prior=root+'/field-tests/upstream-hex-records-2026-11-25';
const json=async p=>JSON.parse(await fs.readFile(p,'utf8')),pkg=(await json(out+'/runtime-manifest.json')).runtime_root;
const {parseEvidence}=await import(pathToFileURL(pkg+'/dist/domain/evidence.js'));
const {createVerifierRun,completeVerifierRun}=await import(pathToFileURL(pkg+'/scripts/lib/verifier-run.mjs'));
const plan=await json(prior+'/mcp-records-qualified.plan.json');
const destination=path.resolve(process.argv[2]??out+'/compatibility');await fs.mkdir(destination);const run=createVerifierRun(),records=[];let failure;
try{
 const cases=[];
 for(const label of ['intel-inspect','motorola-inspect','intel-budget']){
  const step=plan.steps.find(s=>s.label===label),file=label.startsWith('intel')?'intel.data':'motorola.data';
  cases.push({label,source_path:prior+'/fixtures/'+file,args:step.arguments,expected:prior+'/mcp-records-qualified/'+label+'.evidence.json'});
 }
 const firmware=root+'/field-tests/upstream-uf2-dfuse-2026-11-25',firmwarePlan=await json(firmware+'/mcp-carriers-qualified.plan.json');
 let source;for(const step of firmwarePlan.steps){if(step.name==='open_binary')source=step.arguments.path;if(['uf2-inspect','partial-inspect','dfu-inspect','legacy-inspect','crc-inspect'].includes(step.label))cases.push({label:step.label,source_path:source,args:step.arguments,expected:firmware+'/mcp-carriers-qualified/'+step.label+'.evidence.json'});}
 const previous=root+'/field-tests/upstream-uimage-fit-esp-2026-11-25',previousPlan=await json(previous+'/mcp-carriers.plan.json');
 for(const step of previousPlan.steps){if(step.name==='open_binary')source=step.arguments.path;if(['uimage-inspect','fit-inspect','external-inspect','late-inspect','esp-inspect','signature-inspect'].includes(step.label))cases.push({label:step.label,source_path:source,args:step.arguments,expected:previous+'/mcp-carriers/'+step.label+'.evidence.json'});}
 const flash=root+'/field-tests/upstream-esp-flash-2026-11-26',flashPlan=await json(flash+'/mcp-carriers.plan.json');
 let selection={};for(const step of flashPlan.steps){if(step.name==='open_binary'){source=step.arguments.path;selection=step.arguments;}if(step.name==='inspect_artifact'&&step.expect_success)cases.push({label:'flash-'+step.label,source_path:source,args:step.arguments,selection,expected:flash+'/mcp-carriers/'+step.label+'.evidence.json'});}
 const android=root+'/field-tests/upstream-android-firmware-2026-11-26',androidPlan=await json(android+'/mcp-carriers.plan.json');
 for(const step of androidPlan.steps){if(step.name==='open_binary')source=step.arguments.path;if(step.name==='inspect_artifact'&&step.expect_success)cases.push({label:'android-'+step.label,source_path:source,args:step.arguments,expected:android+'/mcp-carriers/'+step.label+'.evidence.json'});}
 const ota=root+'/field-tests/upstream-ota-reconstruction-2026-11-26',otaPlan=await json(ota+'/mcp-carriers.plan.json');
 for(const step of otaPlan.steps){if(step.name==='open_binary')source=step.arguments.path;if(step.name==='inspect_artifact'&&step.expect_success)cases.push({label:'ota-'+step.label,source_path:source,args:step.arguments,expected:ota+'/mcp-carriers/'+step.label+'.evidence.json'});}
 for(const item of cases){
  const args=['inspect-artifact',item.source_path];if(item.selection){args.push('--target-format',item.selection.format);for(const key of ['flash_offset','partition_table_offset'])if(item.selection[key]!==undefined)args.push('--'+key.replaceAll('_','-'),item.selection[key]);}for(const [key,value] of Object.entries(item.args))args.push('--'+key.replaceAll('_','-'),String(value));
  const result=await promisify(execFile)(process.execPath,[pkg+'/scripts/rea.mjs',...args,'--json'],{env:{PATH:process.env.PATH,REA_PROCESS_RUN_ID:run.run_id,REA_LOG_LEVEL:'silent'},timeout:60000,maxBuffer:32*1024*1024});
  await fs.writeFile(destination+'/'+item.label+'.json',result.stdout);await fs.writeFile(destination+'/'+item.label+'.stderr',result.stderr);
  const evidence=parseEvidence(JSON.parse(result.stdout));assert.deepEqual(evidence,await json(item.expected));records.push({label:item.label,expected:item.expected,evidence_id:evidence.evidence_id,complete_historical_evidence_equal:true});
 }
}catch(e){failure={name:e.name,message:e.message,stack:e.stack};}
finally{const lineage=await completeVerifierRun(run);await fs.writeFile(destination+'/verification.json',JSON.stringify({status:failure?'failed':'passed',records,failure:failure??null,verifier_run:lineage},null,2)+'\n');console.log(JSON.stringify({status:failure?'failed':'passed',calls:records.length,failure,lineage}));}
if(failure)process.exitCode=1;
