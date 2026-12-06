"""Record exact locally installed source identities and non-quoted references."""
from pathlib import Path
import hashlib,json,zipfile
OUT=Path(__file__).resolve().parent
ROOT=OUT.parents[2]
GHIDRA=Path('/opt/homebrew/Cellar/ghidra/12.1.4/libexec')
BASELINE=ROOT/'rea-local/.cache/upstream-riscv-attributes-runtime-2026-12-05-attempt02'
sha=lambda b:hashlib.sha256(b).hexdigest()
archives=[]
requests=[('Ghidra/Features/Base/lib/Base-src.zip',[('ghidra/app/util/opinion/ElfLoader.java',[101,132],'Header opinion lookup uses machine/e_flags then filters class/endian; GNU source compatibility is separate.'),('ghidra/app/util/bin/format/elf/ElfHeader.java',[1918,1927],'Machine and flags opinion keys retain raw numeric header declarations.')]),('Ghidra/Processors/MIPS/lib/MIPS-src.zip',[('ghidra/app/util/bin/format/elf/extend/MIPS_ElfExtension.java',[53,60],'MIPS-specific program-header ABI type.'),('ghidra/app/util/bin/format/elf/extend/MIPS_ElfExtension.java',[160,161],'MIPS-specific section-header ABI type.')]),('Ghidra/Framework/SoftwareModeling/lib/SoftwareModeling-src.zip',[])]
for relative,entries in requests:
 path=GHIDRA/relative;data=path.read_bytes();row={'path':str(path),'bytes':len(data),'sha256':sha(data),'references':[]}
 with zipfile.ZipFile(path) as archive:
  for name,lines,finding in entries:
   data=archive.read(name);assert len(data.decode().splitlines())>=lines[1]
   row['references'].append({'entry':name,'entry_bytes':len(data),'entry_sha256':sha(data),'lines':lines,'finding':finding,'verbatim_excerpt':None})
 archives.append(row)
files=[]
for relative,ranges,finding in [('Ghidra/Processors/MIPS/data/languages/MIPS.opinion',[[44,85],[97,103]],'Known raw flag declarations and explicit-o32 MIPS32r1/r2 stock32 default opinion.'),('Ghidra/Processors/MIPS/data/languages/mips.ldefs',[[3,15],[43,55]],'LE/BE generic32 default language and compiler bindings.'),('Ghidra/Processors/MIPS/data/languages/mips32le.cspec',[[26,113]],'Default model prototype, leading floating arguments and returns.'),('Ghidra/Processors/MIPS/data/languages/mips32be.cspec',[[25,126]],'Big-endian default compiler model; qualify layouts independently.')]:
 p=GHIDRA/relative;b=p.read_bytes();files.append({'path':str(p),'bytes':len(b),'sha256':sha(b),'lines':ranges,'finding':finding,'verbatim_excerpt':None})
baseline=[]
for name in ['dist/application/MipsElfAbiFlags.js','dist/application/RiscvElfAttributes.js','dist/ghidra/GhidraMipsProfile.js','dist/ghidra/GhidraRiscvProfile.js']:
 b=(BASELINE/name).read_bytes();baseline.append({'path':name,'bytes':len(b),'sha256':sha(b)})
manifest=ROOT/'field-tests/upstream-riscv-attributes-2026-12-04/runtime-manifest.json'
record={'version':1,'date':'2026-12-05','scope':'Read-only installed-source review; no native provider or target execution. No verbatim source excerpts reproduced.','ghidra_installation':str(GHIDRA),'ghidra_version':'12.1.4','source_archives':archives,'installed_language_files':files,'baseline_runtime':str(BASELINE),'baseline_source_checkpoint':'f89cfb6eb8f6c92bd3448b5a3efe07d07754b35a','baseline_field_runtime_manifest':str(manifest.relative_to(ROOT)),'baseline_field_runtime_manifest_sha256':sha(manifest.read_bytes()),'baseline_selected_modules':baseline,'primary_web_references':[{'url':'https://sourceware.org/binutils/docs/as/GNU-Object-Attributes.html','sections':['8.3','8.3.1','8.3.3'],'findings':['GNU odd/even value encodings have a compound tag32 exception.','GNU FP1 denotes the standard double FPU convention. GNU FP5 permits either FPR width with32-bit GPRs.','GNU MSA nonzero1 selects a128-bit vector ABI.','Compatibility flag0 is portable; nonzero requires an established arrangement.'],'verbatim_excerpt':None},{'url':'https://github.com/llvm/llvm-project/blob/main/llvm/include/llvm/BinaryFormat/ELF.h','section':'Mips Specific e_flags','findings':['ABI2 is the n32 declaration; do not identify obsolete ABI_ON32 as n32.'],'verbatim_excerpt':None}],'producer_sha256':sha((OUT/'build_fixtures.py').read_bytes()),'reproducer_sha256':sha((OUT/'reproduce.mjs').read_bytes()),'fixture_receipt_sha256':sha((OUT/'fixtures.json').read_bytes()),'before_sha256':sha((OUT/'before.json').read_bytes())}
p=OUT/'source-audit.json';assert not p.exists();p.write_text(json.dumps(record,indent=2)+'\n');print(json.dumps({'source_archives':len(archives),'installed_language_files':len(files),'source_audit_sha256':sha(p.read_bytes())}))
