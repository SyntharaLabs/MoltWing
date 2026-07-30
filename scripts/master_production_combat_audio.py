#!/usr/bin/env python3
"""Deterministically master MoltWing production combat/boost WAVs from staged CC0 layers."""
from pathlib import Path
import subprocess

ROOT=Path(__file__).resolve().parents[1]
FFMPEG='ffmpeg'
BODY='assets/audio/sources/rubberduck-60-scifi/sfx_15b.ogg'
PUNCH0='assets/audio/sources/kenney-impact/impactPunch_heavy_000.ogg'
PUNCH4='assets/audio/sources/kenney-impact/impactPunch_heavy_004.ogg'
METAL='assets/audio/sources/kenney-impact/impactMetal_heavy_000.ogg'
PLATE='assets/audio/sources/kenney-impact/impactPlate_heavy_004.ogg'

MASTERS={
 'assets/audio/pulse-shot.wav':([PUNCH4,BODY,'assets/audio/candidates/kenney/gun-heavy-a.ogg'],.200,
  '[0:a]atrim=end=0.065,highpass=f=180,volume=1.2[a];[1:a]atrim=end=0.20,lowpass=f=520,volume=1.15[b];[2:a]atrim=end=0.20,highpass=f=650,volume=.45[c];[a][b][c]amix=inputs=3:normalize=0,afade=t=out:st=0.155:d=0.045'),
 'assets/audio/combat/impact-light.wav':([PUNCH4,BODY],.115,
  '[0:a]atrim=end=0.115,highpass=f=120,volume=1.05[a];[1:a]atrim=end=0.115,lowpass=f=650,volume=.7[b];[a][b]amix=inputs=2:normalize=0,afade=t=out:st=0.085:d=0.03'),
 'assets/audio/combat/impact-armor.wav':([METAL,BODY,PUNCH0],.170,
  '[0:a]atrim=end=0.09,highpass=f=500,volume=.7[a];[1:a]atrim=end=0.17,lowpass=f=520,volume=1.05[b];[2:a]atrim=end=0.17,highpass=f=110,lowpass=f=1800,volume=.75[c];[a][b][c]amix=inputs=3:normalize=0,afade=t=out:st=0.125:d=0.045'),
 'assets/audio/combat/impact-electric.wav':([BODY,'assets/audio/candidates/kenney/enemy-electric-hit.ogg'],.200,
  '[0:a]atrim=end=0.20,lowpass=f=650,volume=.65[a];[1:a]atrim=end=0.20,highpass=f=700,volume=.9[b];[a][b]amix=inputs=2:normalize=0,afade=t=out:st=0.155:d=0.045'),
 'assets/audio/combat/dash-impact.wav':([PLATE,METAL,PUNCH0,BODY,'assets/audio/candidates/kenney/enemy-electric-hit.ogg'],.320,
  '[0:a]atrim=end=0.09,highpass=f=350,volume=1.28[a];[1:a]atrim=end=0.14,highpass=f=600,volume=1.10[b];[2:a]atrim=end=0.32,highpass=f=90,lowpass=f=1800,volume=1.18[c];[3:a]atrim=end=0.32,lowpass=f=460,volume=1.22[d];[4:a]atrim=end=0.22,highpass=f=900,volume=.48[e];[a][b][c][d][e]amix=inputs=5:normalize=0,afade=t=out:st=0.25:d=0.07'),
 'assets/audio/player-damage.wav':([PUNCH0,BODY,'assets/audio/candidates/kenney/player-hit.ogg'],.420,
  '[0:a]atrim=end=0.42,lowpass=f=2200,volume=1.0[a];[1:a]atrim=end=0.42,lowpass=f=600,volume=1.1[b];[2:a]atrim=end=0.42,highpass=f=350,volume=.55[c];[a][b][c]amix=inputs=3:normalize=0,afade=t=out:st=0.34:d=0.08'),
 'assets/audio/combat/explosion-small.wav':([BODY,PUNCH0,'assets/audio/candidates/kenney/enemy-kill.ogg'],.400,
  '[0:a]atrim=end=0.40,lowpass=f=600,volume=1.0[a];[1:a]atrim=end=0.40,lowpass=f=2400,volume=.8[b];[2:a]atrim=end=0.40,highpass=f=450,volume=.55[c];[a][b][c]amix=inputs=3:normalize=0,afade=t=out:st=0.31:d=0.09'),
 'assets/audio/combat/boost-ignition.wav':([BODY,'assets/audio/candidates/kenney/boost-ignition.ogg'],.340,
  '[0:a]atrim=end=0.34,lowpass=f=650,volume=1.0[a];[1:a]atrim=end=0.34,highpass=f=120,volume=.8[b];[a][b]amix=inputs=2:normalize=0,afade=t=out:st=0.28:d=0.06'),
 'assets/audio/combat/boost-sustain.wav':(['assets/audio/candidates/kenney/boost-sustain.ogg'],2.400,
  '[0:a]atrim=start=0.8:end=3.2,asetpts=PTS-STARTPTS,highpass=f=70,lowpass=f=1800,volume=.42,afade=t=in:st=0:d=0.025,afade=t=out:st=2.375:d=0.025'),
}

def run(output,inputs,duration,filtergraph):
    target=ROOT/output; target.parent.mkdir(parents=True,exist_ok=True)
    command=[FFMPEG,'-hide_banner','-loglevel','error','-y']
    for source in inputs: command += ['-i',str(ROOT/source)]
    command += ['-filter_complex',filtergraph+',apad,atrim=0:'+str(duration)+',alimiter=limit=0.88:attack=1:release=20:level=false[out]',
                '-map','[out]','-ac','1','-ar','44100','-c:a','pcm_s16le',str(target)]
    subprocess.run(command,check=True)

for output,(inputs,duration,filters) in MASTERS.items(): run(output,inputs,duration,filters)
