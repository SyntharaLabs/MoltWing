#!/usr/bin/env python3
"""Deterministically derive Endless Wave art from approved local source-faithful PNGs."""
from pathlib import Path
from PIL import Image, ImageEnhance
import json
import subprocess
import sys

ROOT=Path(__file__).resolve().parents[1]

THEMES={
    'data-forge':('assets/background/foundry.png',(1.18,.72,.38),(28,8,0)),
    'frozen-relay':('assets/background/containment.png',(.56,.92,1.22),(0,12,25)),
    'void-archive':('assets/background/breach.png',(.82,.54,1.18),(14,0,24)),
}
ENEMIES={
    'interceptor':('dart',(1.12,.58,.82)),
    'splitter':('orb',(.72,1.08,.72)),
    'bulwark':('elite',(.62,.82,1.18)),
    'weaver':('skimmer',(1.08,.62,1.12)),
}
PICKUPS={
    'shield-cell':('signal',(.54,.95,1.22)),
    'overdrive':('cache',(1.22,.72,.42)),
    'chain-lock':('core',(1.05,.58,1.18)),
}
BOSSES={
    'forge-regent':(1.2,.68,.38),
}

def grade(src,dst,mul,add=(0,0,0),contrast=1.04):
    image=Image.open(ROOT/src).convert('RGBA')
    r,g,b,a=image.split()
    channels=[]
    for ch,m,offset in zip((r,g,b),mul,add):
        channels.append(ch.point(lambda v,m=m,o=offset:max(0,min(255,round(v*m+o)))))
    rgb=Image.merge('RGB',channels)
    rgb=ImageEnhance.Contrast(rgb).enhance(contrast)
    out=Image.merge('RGBA',(*rgb.split(),a))
    target=ROOT/dst;target.parent.mkdir(parents=True,exist_ok=True)
    out.save(target,optimize=True)
    return {'src':str(dst),'width':out.width,'height':out.height}

def frames(group,base,mul):
    result=[]
    for index in range(2):
        src=f'assets/{group}/{base}/{base}-{index}.png'
        ident=group.split('/')[-1]
        dst=f'assets/waves/{ident}/{name}/{name}-{index}.png'
        record=grade(src,dst,mul,contrast=1.06);record['id']=f'{name}-{index}';result.append(record)
    return result

manifest_path=ROOT/'assets/waves/manifest.json'
manifest=json.loads(manifest_path.read_text()) if manifest_path.exists() else {}
for key,default in [('themes',[]),('enemies',{}),('pickups',{}),('bosses',{})]:
    manifest.setdefault(key,default)
theme_records={record['id']:record for record in manifest['themes']}
for name,(src,mul,add) in THEMES.items():
    rec=grade(src,f'assets/waves/themes/{name}.png',mul,add,1.08);rec['id']=name;theme_records[name]=rec
manifest['themes']=list(theme_records.values())
for name,(base,mul) in ENEMIES.items():manifest['enemies'][name]=frames('enemies',base,mul)
for name,(base,mul) in PICKUPS.items():manifest['pickups'][name]=frames('pickups',base,mul)
for name,mul in BOSSES.items():
    manifest['bosses'][name]=[]
    for index in range(3):
        rec=grade(f'assets/boss/boss-phase-{index+1}.png',f'assets/waves/bosses/{name}/{name}-{index+1}.png',mul,contrast=1.07)
        rec['id']=f'{name}-{index+1}';manifest['bosses'][name].append(rec)
(ROOT/'assets/waves').mkdir(parents=True,exist_ok=True)
manifest_path.write_text(json.dumps(manifest,indent=2)+'\n')
subprocess.run([sys.executable,str(ROOT/'scripts/build_fold_harvester_boss.py')],check=True)
print('generated',sum(1 for _ in (ROOT/'assets/waves').rglob('*.png')),'RGBA PNG variants')
