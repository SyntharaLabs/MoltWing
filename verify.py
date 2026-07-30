from pathlib import Path
r=Path("public");files=sorted(p for p in r.rglob("*") if p.is_file());assert len(files)==223,len(files);assert all(not p.is_symlink() for p in files);print({"files":len(files),"bytes":sum(p.stat().st_size for p in files)})
