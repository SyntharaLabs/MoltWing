#!/usr/bin/env python3
"""Build local male-computer boss announcements as mono 44.1 kHz PCM WAV."""
import json
import subprocess
import tempfile
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets" / "audio" / "announcer"
MANIFEST = ROOT / "assets" / "audio" / "manifest.json"
VOICE = "Eddy (English (US))"
LINES = {
    "relay-jaw": "Boss battle. Relay Jaw incoming.",
    "volt-cantor": "Boss battle. Volt Cantor incoming.",
    "kiln-matriarch": "Boss battle. Kiln Matriarch incoming.",
    "briar-surgeon": "Boss battle. Briar Surgeon incoming.",
}


def build(boss_id: str, text: str) -> dict:
    OUT.mkdir(parents=True, exist_ok=True)
    target = OUT / f"boss-{boss_id}.wav"
    with tempfile.TemporaryDirectory(prefix="moltwing-announcer-") as temporary:
        aiff = Path(temporary) / f"{boss_id}.aiff"
        subprocess.run(["say", "-v", VOICE, "-r", "150", "-o", str(aiff), text], check=True)
        subprocess.run([
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(aiff),
            "-af", "highpass=f=105,lowpass=f=4300,acompressor=threshold=-19dB:ratio=2.2:attack=8:release=80,alimiter=limit=0.88:level=false",
            "-ac", "1", "-ar", "44100", "-c:a", "pcm_s16le", str(target),
        ], check=True)
    with wave.open(str(target), "rb") as audio:
        if (audio.getnchannels(), audio.getframerate(), audio.getsampwidth()) != (1, 44100, 2):
            raise RuntimeError(f"invalid PCM format for {boss_id}")
        duration = audio.getnframes() / audio.getframerate()
    return {
        "id": f"boss-announcer-{boss_id}",
        "src": f"assets/audio/announcer/boss-{boss_id}.wav",
        "sampleRate": 44100,
        "channels": 1,
        "duration": round(duration, 6),
    }


def main() -> None:
    records = {record["id"]: record for record in (build(key, text) for key, text in LINES.items())}
    manifest = json.loads(MANIFEST.read_text())
    effects = manifest["effects"]
    original_ids = [effect["id"] for effect in effects]
    effects[:] = [effect for effect in effects if effect["id"] not in records]
    effects.extend(records.values())
    if any(effect_id not in [effect["id"] for effect in effects] for effect_id in original_ids):
        raise RuntimeError("announcer build removed an existing effect")
    temporary = MANIFEST.with_suffix(".json.tmp")
    temporary.write_text(json.dumps(manifest, indent=2) + "\n")
    temporary.replace(MANIFEST)
    for record in records.values():
        print(record)


if __name__ == "__main__":
    main()
