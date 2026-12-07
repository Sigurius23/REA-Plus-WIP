import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const root='/Users/sigur/Desktop/projekte/reverse engineering/workspace-01a14115-4dfe-72d4-b07e-0d1507a1ebf3';
const out=root+'/field-tests/upstream-elf-notes-2026-12-07';
const {parseElfNotes}=await import(pathToFileURL(root+'/rea-local/dist/native/elf/ElfNoteParser.js'));
const {inspectElfNotesInputSchema}=await import(pathToFileURL(root+'/rea-local/dist/domain/native/elfNotes.js'));
const oracle=JSON.parse(await fs.readFile(out+'/fixture-oracles.json','utf8')),fixtures=new Map(oracle.fixtures.map(f=>[f.id,f]));
const rows=[];
for(const c of oracle.cases){
 const f=fixtures.get(c.fixture),bytes=await fs.readFile(f.path),input=inspectElfNotesInputSchema.safeParse(c.input);
 let row;
 if(!input.success)row={id:c.id,accepts:false,stage:'input',issues:input.error.issues};
 else { const result=parseElfNotes(bytes,{path:f.path,sha256:f.sha256,bytes:f.bytes},input.data);row={id:c.id,accepts:result.ok,...(result.ok?{tables:result.value.tables.length,entries:result.value.entries.length}:{stage:'parse',kind:result.error.kind,reason:result.error.message,limit:result.error.limit})}; }
 row.expected=c.expected_success;row.match=row.accepts===row.expected;rows.push(row);
}
const mismatches=rows.filter(r=>!r.match),report={scope:'Compiled production parser preflight only; not independent byte oracle or public adapter qualification',cases:rows.length,mismatches: mismatches.length,rows};
await fs.writeFile(out+'/parser-preflight-attempt01.json',JSON.stringify(report,null,2)+'\n');
process.stdout.write(JSON.stringify({cases:rows.length,mismatches})+'\n');
if(mismatches.length)process.exitCode=1;
