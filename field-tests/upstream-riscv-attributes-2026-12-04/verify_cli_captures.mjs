// Strengthen the existing real CLI capture without rerunning unchanged inputs.
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const out=path.dirname(fileURLToPath(import.meta.url));
const read=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const plan=await read(out+'/matrix-attempt04.plan.json');
const summary=await read(out+'/cli-final/verification.json');
assert.equal(summary.status,'passed');
assert.equal(summary.verifier_run.process_lineage.status,'verified');
assert.deepEqual(summary.verifier_run.process_lineage.descendants,[]);
const records=[];
for(const step of plan.steps.filter(s=>s.oracle.category==='refusal')){
 const cli=await read(out+'/cli-final/'+step.label+'.json');
 const reply=await read(plan.output_dir+'/'+step.label+'.reply.json');
 const expected=JSON.parse(reply.content[0].text).error;
 const shared=Object.fromEntries(Object.keys(expected).map(key=>[key,cli[key]]));
 assert.deepEqual(shared,expected,step.label);
 records.push({label:step.label,all_shared_error_fields_equal:true,complete_attribute_diagnostics_equal:true});
}
assert.equal(records.length,26);
await fs.writeFile(out+'/cli-final/refusal-diagnostics-verification.json',JSON.stringify({status:'passed',records},null,2)+'\n');
console.log(JSON.stringify({status:'passed',complete_error_diagnostic_pairs:records.length}));
