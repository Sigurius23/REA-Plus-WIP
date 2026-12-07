"""Freeze the rebuilt runtime without altering earlier verification runtimes."""
from pathlib import Path
import hashlib,json,os,shutil,subprocess,sys
OUT=Path(__file__).resolve().parent;ROOT=OUT.parents[1];PKG=ROOT/'rea-local'
suffix=sys.argv[1] if len(sys.argv)>1 else 'attempt01'
assert suffix.isascii() and suffix.isalnum(), 'runtime suffix must be ASCII alphanumeric'
DEST=PKG/('.cache/project-scope-runtime-2026-12-07-'+suffix);assert not DEST.exists()
DEST.mkdir()
for name in ['bridge','dist','scripts']:
 shutil.copytree(PKG/name,DEST/name,ignore=shutil.ignore_patterns('__pycache__','*.pyc','*.class'))
for name in ['package.json','package-lock.json']:shutil.copy2(PKG/name,DEST/name)
os.symlink(PKG/'node_modules',DEST/'node_modules',target_is_directory=True)
files=[]
for name in ['bridge','dist','scripts','package.json','package-lock.json']:
 p=DEST/name
 for f in sorted(p.rglob('*') if p.is_dir() else [p]):
  if not f.is_file():continue
  b=f.read_bytes();files.append({'path':str(f.relative_to(DEST)),'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()})
sources=[]
source_paths=set(subprocess.check_output(['git','diff','--name-only','--','rea-local'],cwd=ROOT,text=True).splitlines())
source_paths.update(subprocess.check_output(['git','ls-files','--others','--exclude-standard','--','rea-local/src','rea-local/tests','rea-local/bridge','rea-local/scripts'],cwd=ROOT,text=True).splitlines())
for name in sorted(source_paths):
 f=ROOT/name
 if not f.exists():sources.append({'path':name,'deleted':True});continue
 b=f.read_bytes();sources.append({'path':name,'sha256':hashlib.sha256(b).hexdigest()})
r={'version':1,'runtime_root':str(DEST),'source_parent':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),'scope':'On-request project scope, separate labor/API costs, exact decimal scenarios and honest unknowns; no paid calls or target execution','source_files':sources,'files':files}
(OUT/'runtime-manifest.json').write_text(json.dumps(r,indent=2)+'\n');print(json.dumps({'runtime':str(DEST),'files':len(files)}))
