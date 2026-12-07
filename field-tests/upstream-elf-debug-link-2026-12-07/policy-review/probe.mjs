// Narrow, source-extracted facet/decision probe; not a full upstream release test.
import fs from 'node:fs/promises';import path from 'node:path';import os from 'node:os';import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';import {createRequire} from 'node:module';import {pathToFileURL,fileURLToPath} from 'node:url';
const out=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(out,'../../..');
const pkg=root+'/rea-local',up=pkg+'/.cache/upstream-integration-2026-11-24';
const req=createRequire(pkg+'/package.json'),ts=req('typescript-termux');const scratch=await fs.mkdtemp('/private/tmp/rea-elf-debug-policy-');
await fs.writeFile(scratch+'/package.json',JSON.stringify({type:'module'}));await fs.symlink(pkg+'/node_modules',scratch+'/node_modules','dir');
const sha=b=>createHash('sha256').update(b).digest('hex'),pins=[],modules=new Set();
const options={module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2023,verbatimModuleSyntax:false};
async function compile(rel){
 if(modules.has(rel))return;modules.add(rel);const source=await fs.readFile(up+'/src/'+rel,'utf8');pins.push({path:'src/'+rel,sha256:sha(source),kind:'complete-dependency'});
 const js=ts.transpileModule(source,{compilerOptions:options,fileName:rel}).outputText,target=scratch+'/upstream/'+rel.replace(/\.ts$/u,'.js');await fs.mkdir(path.dirname(target),{recursive:true});await fs.writeFile(target,js);
 const sf=ts.createSourceFile(rel,js,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
 for(const st of sf.statements){const spec=(ts.isImportDeclaration(st)||ts.isExportDeclaration(st))&&st.moduleSpecifier;if(spec&&ts.isStringLiteral(spec)&&spec.text.startsWith('.'))await compile(path.posix.normalize(path.posix.join(path.posix.dirname(rel),spec.text)).replace(/\.js$/u,'.ts'));}
}
await compile('domain/binaryContainer.ts');
const extracted=[];
async function extract(rel,names){
 const source=await fs.readFile(up+'/src/'+rel,'utf8'),sf=ts.createSourceFile(rel,source,ts.ScriptTarget.Latest,true);const pieces=[];
 for(const name of names){const st=sf.statements.find(s=>ts.isVariableStatement(s)&&s.declarationList.declarations.some(d=>ts.isIdentifier(d.name)&&d.name.text===name));assert.ok(st,'Missing source declaration '+name);const exact=st.getText(sf);pieces.push(exact.replace(/^export\s+/u,''));extracted.push({path:'src/'+rel,declaration:name,source_sha256:sha(source),declaration_sha256:sha(exact)});}
 return pieces.join('\n\n');
}
const text=await extract('native/elf/ElfDebugLink.ts',['fits','locationOf','inFile','untrustedName','crc32Hex','locate','closedDebuglink','parseDebuglink','closedAlt','parseDebugaltlink','XZ_MAGIC','parseDebugdata','crcCheck','buildIdCheck','verificationOf']);
const constants=await extract('domain/native/elfDebugLink.ts',['MAX_ELF_DEBUG_LINK_NAME_BYTES','MAX_ELF_DEBUG_ALT_BUILD_ID_BYTES','GNU_DEBUG_DIRECTORY','debugFileNameIsSingleSegment','buildIdDirectoryPath','imageDirectory','deriveDebugFileLookupPaths']);
const selected='import {BinaryReader} from "./upstream/domain/binaryContainer.js";\n'+constants+'\n'+text+'\nexport {parseDebuglink,parseDebugaltlink,parseDebugdata,deriveDebugFileLookupPaths,crcCheck,buildIdCheck,verificationOf};';
const js=ts.transpileModule(selected,{compilerOptions:options,fileName:'extracted.ts'}).outputText;await fs.writeFile(scratch+'/extracted.mjs',js);const parser=await import(pathToFileURL(scratch+'/extracted.mjs'));
const section=b=>[{type:1,declared_range:{offset:0n,size:BigInt(b.length)},compressed:false}];
const dl=(name,crc,little,pad=0)=>{const n=Buffer.from(name+'\0','latin1'),offset=Math.ceil(n.length/4)*4,b=Buffer.alloc(offset+4,pad);n.copy(b);if(little)b.writeUInt32LE(crc,offset);else b.writeUInt32BE(crc,offset);return b;};
const records=[];
for(const little of [true,false]){
 const good=dl('ab',0x89abcdef,little),nonzero=dl('ab',0x89abcdef,little,0xa7),trailing=Buffer.concat([good,Buffer.from('cafebabe','hex')]);
 for(const [id,b] of [['ordinary',good],['nonzero-padding',nonzero],['trailing-bytes',trailing]]){const r=parser.parseDebuglink(b,section(b),true,little);assert.equal(r.status,'present');assert.equal(r.crc32_hex,'89abcdef');records.push({case:id+'-'+(little?'le':'be'),input_hex:b.toString('hex'),actual:r,qualified_local_expectation:id==='trailing-bytes'?'malformed-extra-trailing-bytes':'present'});}
}
const alt=Buffer.concat([Buffer.from('ab\0','latin1'),Buffer.from('0001020304050607080910111213141516171819','hex')]);const a=parser.parseDebugaltlink(alt,section(alt),true);assert.equal(a.build_id_hex,'0001020304050607080910111213141516171819');records.push({case:'alt-no-alignment',input_hex:alt.toString('hex'),actual:a});
const fakeXz=Buffer.from('fd377a585a00','hex');const x=parser.parseDebugdata(fakeXz,section(fakeXz),true);assert.equal(x.status,'present');assert.equal(x.xz_magic,true);records.push({case:'xz-magic-only-not-validated-stream',input_hex:fakeXz.toString('hex'),actual:x});
const paths=parser.deriveDebugFileLookupPaths({binaryPath:'/usr/bin/prog',debuglinkName:'prog.debug',buildIdHex:'abcdef1234',altBuildIdHex:null});assert.equal(paths.some(p=>p.path==='/usr/bin/prog.debug'),false);records.push({case:'lookup-paths-omits-same-directory-explicit-policy',actual:paths});
const checks=[
 {name:'both-match',crc:{status:'match'},build:{status:'match'},expected:'matches'},
 {name:'crc-match-id-unavailable',crc:{status:'match'},build:{status:'unavailable'},expected:'matches'},
 {name:'id-match-crc-unavailable',crc:{status:'unavailable'},build:{status:'match'},expected:'matches'},
 {name:'crc-match-id-mismatch',crc:{status:'match'},build:{status:'mismatch'},expected:'does_not_match'},
 {name:'neither-comparable',crc:{status:'unavailable'},build:{status:'unavailable'},expected:'cannot_verify'},
];
for(const c of checks){const r=parser.verificationOf(c.crc,c.build);assert.equal(r.status,c.expected);records.push({case:c.name,actual:r,qualification:'Upstream check-combination decision only; no candidate file opened.'});}
const result={scope:'Source-extracted upstream facet/decision probe, using unchanged selected declarations and actual compiled BinaryReader dependency closure. No full ELF/provider/CLI/MCP execution claim.',upstream_commit:'f7849cad3fe3bffb207b4dc30f34394978c20297',typescript_version:ts.version,node_version:process.version,scratch_root:scratch,compiled_dependency_count:modules.size,selected_javascript_sha256:sha(js),target_executed:false,candidate_files_opened:0,records};
await fs.writeFile(out+'/source-probe.json',JSON.stringify(result,null,2)+'\n');await fs.writeFile(out+'/source-pins.json',JSON.stringify({upstream_commit:result.upstream_commit,selected_declarations:extracted,dependencies:pins},null,2)+'\n');console.log(JSON.stringify({status:'passed',records:records.length,compiled_dependencies:modules.size,target_executed:false}));
