#!/usr/bin/env python3
"""Generate original deterministic tracker-style music and arcade SFX WAVs."""
from pathlib import Path
import json, math, random, struct, wave

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets" / "audio"
RATE = 44100

def osc(phase, kind="square"):
    phase %= 1.0
    if kind == "triangle": return 1 - 4 * abs(phase - .5)
    if kind == "saw": return 2 * phase - 1
    return 1 if phase < .5 else -1

def write_wav(name, samples, channels=1):
    peak = max(1e-9, max(abs(v) for v in samples)); scale = min(.90 / peak, 1.0)
    path = OUT / f"{name}.wav"
    with wave.open(str(path), "wb") as out:
        out.setnchannels(channels); out.setsampwidth(2); out.setframerate(RATE)
        out.writeframes(b"".join(struct.pack("<h", round(max(-1, min(1, v * scale)) * 32767)) for v in samples))
    return {"id": name, "src": f"assets/audio/{name}.wav", "sampleRate": RATE,
            "channels": channels, "duration": len(samples) / RATE / channels}

def music(name, root, melody, bass, bpm=140, character="containment"):
    """A loop-safe 64-beat arrangement sharing the six-note MoltWing escape motif."""
    duration = 64 * 60 / bpm; frames = round(duration * RATE); step = 60 / bpm / 2
    rng = random.Random(name); data = []
    for i in range(frames):
        t = i / RATE; n = int(t / step); beat_len=60/bpm; beat = (t % beat_len) / beat_len
        section=min(3,int(t/(duration/4))); phrase=(n//8)%4
        mf = root * 2 ** (melody[n % len(melody)] / 12)
        bf = root / 2 * 2 ** (bass[(n // 2) % len(bass)] / 12)
        gate = max(0, 1 - (t % step) / step) ** .75
        kick = math.sin(2*math.pi*(82-42*beat)*t)*math.exp(-beat*12)
        snare_phase=((t+beat_len*2)% (beat_len*2))/beat_len
        snare=(rng.random()*2-1)*math.exp(-((snare_phase%1))*15) if int(snare_phase)%2 else 0
        hat_phase=(t%(step/2))/(step/2); hat=(rng.random()*2-1)*math.exp(-hat_phase*24)
        low=.72*osc(t*bf,"triangle")+.18*math.sin(2*math.pi*bf*t)
        lead=.62*osc(t*mf,"triangle")+.22*math.sin(2*math.pi*mf*t)+.08*math.sin(2*math.pi*mf*2*t)
        chord_intervals=([0,3,7] if character in ("containment","boss") else [0,4,7])
        chord=sum(math.sin(2*math.pi*root*2**((bass[(n//8)%len(bass)]+iv)/12)*t+iv*.13) for iv in chord_intervals)/3
        counter_f=mf*2**((7 if phrase%2==0 else 5)/12); counter=math.sin(2*math.pi*counter_f*t)*(.5+.5*math.sin(2*math.pi*t/beat_len/4))
        weight={"containment":(.18,.16,.08),"foundry":(.22,.21,.06),"breach":(.17,.14,.14),"boss":(.24,.24,.09)}[character]
        lead_w,bass_w,chord_w=weight; development=(.72,.88,1,.92)[section]
        common=lead_w*lead*gate*development+bass_w*low+chord_w*chord+.11*kick+(.05 if character in ("foundry","boss") else .035)*snare+.018*hat
        extra=(.05+.025*section)*counter*gate if section>=1 else 0
        # Slight stereo voice/delay offsets, with all envelopes periodic at the loop boundary.
        data.extend((common+extra,common-extra*.72+.018*math.sin(2*math.pi*mf*t+.4)*gate))
    return write_wav(name, data, 2)

def effect(name, duration, freqs, kind="square", noise=0, rise=False):
    rng = random.Random(name); frames = round(duration * RATE); data = []
    for i in range(frames):
        t=i/RATE; u=i/max(1,frames-1); env=min(1,u*30)*(1-u)**(1.3 if not rise else .35); value=0
        for j,f in enumerate(freqs): value += osc(t*f*(1+(.5*u if rise else -.28*u))+j*.17,kind)/len(freqs)
        data.append(value*.56*env+(rng.random()*2-1)*noise*env)
    return write_wav(name,data)

def build():
    OUT.mkdir(parents=True,exist_ok=True)
    tracks=[
      music("containment-music",55,[0,7,10,12,7,3,5,10,12,15,10,7,3,5,7,0],[0,0,3,5,0,-2,3,5],140,"containment"),
      music("foundry-music",49,[0,7,10,12,7,3,5,10,12,10,7,3,-2,3,7,5],[0,5,3,-2,0,5,7,3],144,"foundry"),
      music("fold-breach-music",55,[0,7,10,12,7,3,5,10,12,15,19,15,12,10,7,5],[0,3,-2,5,0,7,3,5],136,"breach"),
      music("boss-music",46.25,[0,7,10,12,7,3,5,10,0,10,7,6,0,12,10,7],[0,-2,0,1,0,3,-2,1],152,"boss")]
    specs=[("launch",.65,[330,495,660],"triangle",.01,True),("pulse-shot",.10,[920],"square",.01,False),
      ("missile",.30,[120,185],"saw",.08,True),("impact",.14,[190,95],"square",.16,False),
      ("pickup",.32,[660,990],"triangle",.01,True),("repair",.55,[440,660,880],"triangle",.01,True),
      ("upgrade",.72,[392,523.25,783.99],"square",.01,True),("explosion",.38,[78,49],"saw",.28,False),
      ("big-explosion",.82,[64,42,31],"saw",.36,False),("player-damage",.38,[105,71],"square",.16,False),
      ("warning",.72,[220,110],"saw",.03,False),("phase-change",.55,[180,270,360],"square",.04,True),
      ("victory",1.25,[440,554.37,659.25,880],"triangle",.01,True),("incineration",1.15,[120,82,55,36],"saw",.25,False)]
    effects=[effect(*s) for s in specs]
    (OUT/"manifest.json").write_text(json.dumps({"music":tracks,"effects":effects},indent=2)+"\n")
    print(f"generated {len(tracks)} music loops and {len(effects)} effects")

if __name__=="__main__": build()
