#!/usr/bin/env python3
"""Build the arcade announcer lines as mono 44.1 kHz PCM WAV.

Regenerate with:  python3 scripts/build_announcer_lines.py
Swap the announcer by changing VOICE below and re-running; the manifest is
rewritten automatically.

Audition other voices without touching the game:
    python3 scripts/build_announcer_lines.py --audition
"""
import argparse
import json
import subprocess
import tempfile
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "assets" / "audio" / "announcer"
WAVE_OUT = ROOT / "assets" / "audio" / "waves"
MANIFEST = ROOT / "assets" / "audio" / "manifest.json"

VOICE = "Daniel"
RATE = 158
WAVE_LINES = 20

# Wider band than the old 4.3 kHz boss chain (that low ceiling is what made the
# announcer sound thin and robotic), a gentle pitch drop for authority, hard
# compression for punch, and a short slap so it reads as an arena PA.
FILTER = (
    # `say` emits 22.05 kHz - normalise BEFORE the pitch shift or asetrate
    # reinterprets the rate and chipmunks the line.
    "aresample=44100,asetrate=44100*0.95,aresample=44100,atempo=1.053,"
    "highpass=f=85,lowpass=f=7600,"
    "acompressor=threshold=-21dB:ratio=4.5:attack=4:release=70:makeup=4,"
    "aecho=0.86:0.9:26:0.18,"
    "alimiter=limit=0.94:level=false"
)
AUDITION_VOICES = ["Daniel", "Reed (English (US))", "Rocko (English (US))",
                   "Eddy (English (US))", "Ralph", "Samantha"]


def render(text: str, target: Path, voice: str = VOICE, rate: int = RATE) -> float:
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="moltwing-vo-") as tmp:
        aiff = Path(tmp) / "line.aiff"
        subprocess.run(["say", "-v", voice, "-r", str(rate), "-o", str(aiff), text], check=True)
        subprocess.run([
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(aiff),
            "-af", FILTER, "-ac", "1", "-ar", "44100", "-c:a", "pcm_s16le", str(target),
        ], check=True)
    with wave.open(str(target), "rb") as audio:
        if (audio.getnchannels(), audio.getframerate(), audio.getsampwidth()) != (1, 44100, 2):
            raise RuntimeError(f"invalid PCM format for {target.name}")
        return round(audio.getnframes() / audio.getframerate(), 3)


def record(record_id: str, src: Path, duration: float) -> dict:
    return {
        "id": record_id,
        "src": str(src.relative_to(ROOT)),
        "sampleRate": 44100,
        "channels": 1,
        "duration": duration,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--audition", action="store_true",
                        help="render one line in every candidate voice into scratch/ and exit")
    args = parser.parse_args()

    if args.audition:
        scratch = ROOT / "scratch-voice-audition"
        scratch.mkdir(exist_ok=True)
        for voice in AUDITION_VOICES:
            slug = voice.split(" ")[0].lower()
            render("Wave 3. Ready?", scratch / f"{slug}.wav", voice=voice)
            print(f"  {slug}.wav  ({voice})")
        print(f"\nAudition files in {scratch}")
        return

    built = []
    built.append(record("announcer-ready", OUT / "ready.wav",
                        render("Ready?", OUT / "ready.wav")))
    built.append(record("announcer-all-cores", OUT / "all-cores.wav",
                        render("All X 1 X cores collected!", OUT / "all-cores.wav")))
    for wave_number in range(1, WAVE_LINES + 1):
        target = WAVE_OUT / f"wave-ready-{wave_number}.wav"
        built.append(record(f"wave-ready-{wave_number}", target,
                            render(f"Wave {wave_number}. Ready?", target)))

    manifest = json.loads(MANIFEST.read_text())
    by_id = {entry["id"]: entry for entry in manifest["effects"]}
    for entry in built:
        by_id[entry["id"]] = entry
    manifest["effects"] = list(by_id.values())
    MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"built {len(built)} announcer lines with voice {VOICE!r}")


if __name__ == "__main__":
    main()
