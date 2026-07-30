#!/usr/bin/env python3
"""Generate deterministic original MoltWing combat-feedback WAVs."""
from pathlib import Path
import math, random, wave, struct

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'assets' / 'audio' / 'combat'
RATE = 44100


def env_exp(t, rate):
    return math.exp(-rate * t)


def write_mono(path, duration, synth, peak_target=0.76):
    count = round(duration * RATE)
    values = [synth(i / RATE, i) for i in range(count)]
    peak = max(max(abs(v) for v in values), 1e-9)
    gain = peak_target / peak
    values = [max(-0.98, min(0.98, v * gain)) for v in values]
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), 'wb') as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(RATE)
        out.writeframes(b''.join(struct.pack('<h', round(v * 32767)) for v in values))
    return len(values) / RATE


def pulse_shot():
    rng = random.Random(1107)
    noise = [rng.uniform(-1, 1) for _ in range(round(.12 * RATE))]
    def synth(t, i):
        attack = min(1, t / .0015)
        body = (math.sin(2*math.pi*108*t) + .46*math.sin(2*math.pi*216*t) + .17*math.sin(2*math.pi*648*t))
        mechanical = (noise[i] - (noise[i-1] if i else 0)) * env_exp(t, 72)
        plasma = math.sin(2*math.pi*(690 + 55*math.sin(2*math.pi*23*t))*t) * env_exp(t, 34)
        return attack * (body*.55*env_exp(t, 25) + mechanical*.72 + plasma*.20)
    return write_mono(ROOT/'assets/audio/pulse-shot.wav', .12, synth, .72)


def impact_light():
    rng = random.Random(221)
    noise = [rng.uniform(-1,1) for _ in range(round(.105*RATE))]
    def synth(t,i):
        crack=(noise[i]-(noise[i-1] if i else 0))*env_exp(t,65)
        body=math.sin(2*math.pi*310*t)*env_exp(t,38)
        return .72*crack+.32*body
    return write_mono(OUT/'impact-light.wav',.105,synth,.68)


def impact_armor():
    rng=random.Random(337)
    noise=[rng.uniform(-1,1) for _ in range(round(.145*RATE))]
    def synth(t,i):
        transient=(noise[i]-(noise[i-1] if i else 0))*env_exp(t,82)
        low=math.sin(2*math.pi*155*t)*env_exp(t,24)
        metal=(math.sin(2*math.pi*730*t)+.55*math.sin(2*math.pi*1010*t))*env_exp(t,31)
        return .55*transient+.58*low+.22*metal
    return write_mono(OUT/'impact-armor.wav',.145,synth,.76)


def impact_electric():
    rng=random.Random(449)
    noise=[rng.uniform(-1,1) for _ in range(round(.17*RATE))]
    def synth(t,i):
        gate=1 if (i//91)%3 else .2
        crack=noise[i]*gate*env_exp(t,25)
        tone=(math.sin(2*math.pi*520*t)+.42*math.sin(2*math.pi*1040*t))*env_exp(t,29)
        return .48*crack+.38*tone
    return write_mono(OUT/'impact-electric.wav',.17,synth,.72)


def explosion_small():
    rng=random.Random(551)
    state=0.0
    noise=[]
    for _ in range(round(.30*RATE)):
        state=state*.84+rng.uniform(-1,1)*.16
        noise.append(state)
    def synth(t,i):
        bass=math.sin(2*math.pi*(105-28*t)*t)*env_exp(t,12)
        snap=(rng.random()*2-1)*env_exp(t,58) if i<900 else 0
        return noise[i]*1.15*env_exp(t,10)+.58*bass+.25*snap
    return write_mono(OUT/'explosion-small.wav',.30,synth,.78)


def explosion_electric():
    rng=random.Random(661)
    noise=[rng.uniform(-1,1) for _ in range(round(.38*RATE))]
    def synth(t,i):
        bursts=(1 if (i//260)%4 in (0,1) else .18)*env_exp(t,9)
        crack=noise[i]*bursts
        low=math.sin(2*math.pi*92*t)*env_exp(t,10)
        electric=math.sin(2*math.pi*(420+170*math.sin(2*math.pi*17*t))*t)*env_exp(t,14)
        return .62*crack+.58*low+.26*electric
    return write_mono(OUT/'explosion-electric.wav',.38,synth,.80)


def pixel_death():
    rng=random.Random(773)
    notes=[784,659,523,440,349,294,220,165,123]
    duration=1.24
    noise=[rng.uniform(-1,1) for _ in range(round(duration*RATE))]
    def synth(t,i):
        step=min(len(notes)-1,int(t/.085))
        local=t-step*.085
        freq=notes[step]
        square=1 if math.sin(2*math.pi*freq*t)>=0 else -1
        pulse=square*env_exp(local,13) if local>=0 else 0
        burst=noise[i]*(1 if local<.018 else .12)*env_exp(t,1.4)
        final=math.sin(2*math.pi*78*t)*max(0,(t-.72)/(duration-.72))*env_exp(max(0,t-.72),3.2)
        return .42*pulse+.28*burst+.55*final
    return write_mono(OUT/'pixel-death.wav',duration,synth,.82)


def main():
    records={
        'pulse-shot':pulse_shot(),
        'impact-light':impact_light(),
        'impact-armor':impact_armor(),
        'impact-electric':impact_electric(),
        'explosion-small':explosion_small(),
        'explosion-electric':explosion_electric(),
        'pixel-death':pixel_death(),
    }
    for key,value in records.items():
        print(key, f'{value:.6f}s')

if __name__=='__main__':
    main()
