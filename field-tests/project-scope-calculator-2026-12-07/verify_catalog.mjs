// Inspect producer catalogs before/after; do not invoke target analysis providers.
import fs from 'node:fs/promises';import path from 'node:path';import {pathToFileURL,fileURLToPath} from 'node:url';import assert from 'node:assert/strict';
const out=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(out,'../..'),json=async p=>JSON.parse(await fs.readFile(p,'utf8'));
const previous=(await json(root+'/field-tests/upstream-elf-notes-2026-12-07/runtime-manifest.json')).runtime_root;
const current=(await json(out+'/runtime-manifest.json')).runtime_root;
async function catalog(runtime){const {loadSources}=await import(pathToFileURL(runtime+'/scripts/lib/catalog-core.mjs'));const {providerCatalog}=await import(pathToFileURL(runtime+'/scripts/lib/catalog-builders.mjs'));return providerCatalog(await loadSources(runtime));}
const before=await catalog(previous),after=await catalog(current);const expected={inspect_elf_notes:'elf-note-reader',inspect_byte_entropy:'byte-entropy-reader',inspect_devicetree:'devicetree-reader',inspect_chromium_resources:'chromium-datapack-reader',search_chromium_resources:'chromium-datapack-reader',estimate_project_scope:'project-scope-calculator'},records=[];
for(const [tool,provider] of Object.entries(expected)){
 const old=before.filter(p=>p.capabilities.includes(tool)).map(p=>p.id),now=after.filter(p=>p.capabilities.includes(tool)).map(p=>p.id);assert.deepEqual(now,[provider]);if(tool==='estimate_project_scope')assert.deepEqual(old,[]);else assert.deepEqual(old,['pwntools-elf']);records.push({tool,before:old,after:now});
}
for(const tool of ['inspect_native_table_dispatch','emulate_function','inspect_binary_layout','inspect_recorded_crash'])assert.deepEqual(after.filter(p=>p.capabilities.includes(tool)).map(p=>p.id),['pwntools-elf']);
const plan=await json(out+'/mcp-final.plan.json');for(const step of plan.steps.filter(s=>s.reference_evidence)){const e=await json(plan.output_dir+'/'+step.label+'.evidence.json'),name=e.operation==='inspect_analysis_view'?'inspect_byte_entropy':e.operation;assert.equal(expected[name],e.operation==='inspect_analysis_view'?'byte-entropy-reader':e.provider.id);}
assert.deepEqual((await json(root+'/rea-local/docs/public/product-catalog.json')).providers,after);
const effects=(await json(plan.output_dir+'/catalog.json')).find(t=>t.name==='estimate_project_scope').annotations;assert.equal(effects.destructiveHint,false);assert.equal(effects.openWorldHint,false);
await fs.writeFile(out+'/catalog-verification.json',JSON.stringify({status:'passed',records,pwntools_actual_tools_retained:true,metadata_only:true,target_executed:false},null,2)+'\n');console.log(JSON.stringify({status:'passed',mapped_tools:records.length}));
