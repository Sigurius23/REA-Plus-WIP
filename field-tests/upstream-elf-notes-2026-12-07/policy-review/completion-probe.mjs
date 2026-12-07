// Constructor-free workflow boundary probe; no source files or engines opened.
import fs from 'node:fs/promises';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const runtime=process.argv[2],output=process.argv[3],req=createRequire(runtime+'/package.json');
const {z}=await import(pathToFileURL(req.resolve('zod')));
const {inspectInlineReport,parsePathInput}=await import(pathToFileURL(runtime+'/dist/application/InlineReportService.js'));
const {createAnalysisExecution}=await import(pathToFileURL(runtime+'/dist/application/AnalysisProvider.js'));
const {ok}=await import(pathToFileURL(runtime+'/dist/domain/result.js'));
const {projectAnalysisError}=await import(pathToFileURL(runtime+'/dist/domain/analysisErrorProjection.js'));
const schema=z.strictObject({path:z.string(),sha256:z.string(),value:z.number()}),inputSchema=z.strictObject({path:z.string()});
const report={path:'/probe.bin',sha256:'a'.repeat(64),value:7};
const contract={operation:'inspect_probe',parseInput:r=>parsePathInput('inspect_probe',inputSchema,r),reportSchema:schema,matchesSelection:()=>true,inputPath:i=>i.path,reportPath:r=>r.path,reportSha256:r=>r.sha256,malformedMessage:'foreign source',confidence:'observed'};
const records=[];
for(const [id,value] of [['valid-completed',report],['foreign-path',{...report,path:'/foreign.bin'}],['foreign-hash',{...report,sha256:'b'.repeat(64)}],['malformed-completed',{...report,value:'not numeric'}]]){
 const abort=new AbortController(),reason={probe:id};
 const result=await inspectInlineReport(contract,async()=>{abort.abort(reason);return ok(createAnalysisExecution(value,{id:'probe',name:'Probe',version:'1'},{subject:{path:report.path,format:'file',sha256:report.sha256}}));},{path:report.path},{signal:abort.signal});
 if(result.ok)throw Error('Expected cancellation');
 records.push({id,tag:result.error._tag,exact_reason_retained:result.error.cause===reason,partial_evidence_retained:result.error.partialObservation!==undefined,projected:projectAnalysisError(result.error)});
}
const bytes=await fs.readFile(runtime+'/dist/application/InlineReportService.js');
await fs.writeFile(output,JSON.stringify({scope:'Injected provider completion boundary, zero filesystem/provider starts',runtime,owner_sha256:createHash('sha256').update(bytes).digest('hex'),records},null,2)+'\n');
console.log(JSON.stringify(records.map(({id,exact_reason_retained,partial_evidence_retained})=>({id,exact_reason_retained,partial_evidence_retained}))));
