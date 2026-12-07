// Probe a selected built runtime; no file artifacts are analyzed or executed.
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const runtime=path.resolve(process.argv[2]),output=path.resolve(process.argv[3]);
const mapper=runtime+'/dist/application/ArtifactInspection.js';
const {artifactInspectorFailure}=await import(pathToFileURL(mapper));
const {ArtifactReaderFailure}=await import(pathToFileURL(runtime+'/dist/artifacts/ArtifactReader.js'));
const {projectAnalysisError}=await import(pathToFileURL(runtime+'/dist/domain/analysisErrorProjection.js'));
const failure=artifactInspectorFailure({operation:'inspect_probe',formatErrors:[ArtifactReaderFailure],notReadable:'Not a supported fixture'});
const cleanup={reason:'owned close unconfirmed',resources:['fixture descriptor']};
const records=[];
for(const [id,cause] of [
 ['native-eio',Object.assign(new Error('native descriptor read failed'),{code:'EIO'})],
 ['wrapped-native-eio',ArtifactReaderFailure.withCleanup(Object.assign(new Error('native descriptor read failed'),{code:'EIO'}),cleanup)],
 ['native-path-miss',Object.assign(new Error('selected path missing'),{code:'ENOENT'})],
 ['wrapped-permission',ArtifactReaderFailure.withCleanup(Object.assign(new Error('native access denied'),{code:'EACCES'}),cleanup)],
 ['format',new ArtifactReaderFailure('format','bad bytes')],
 ['ordinary-error',new Error('legacy generic failure')],
]){
 const mapped=failure('/owned/fixture')(cause);
 records.push({id,tag:mapped._tag,cause_identity_preserved:mapped.cause===cause,cleanup:mapped.cleanup??null,projection:projectAnalysisError(mapped)});
}
const bytes=await fs.readFile(mapper);
await fs.writeFile(output,JSON.stringify({runtime,mapper_sha256:createHash('sha256').update(bytes).digest('hex'),scope:'Injected error-algebra probe only; not a native I/O/provider execution claim',records},null,2)+'\n');
process.stdout.write(JSON.stringify(records.map(({id,tag})=>({id,tag})))+'\n');
