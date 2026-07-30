#!/usr/bin/env python3
"""Build transparent fixed-canvas boss phases and update only boss manifest entries."""
import argparse
import json
from pathlib import Path

from PIL import Image, ImageDraw

from build_content_assets import connected_neutral_background, fit_sprite

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "art" / "source"
FRAME_SIZE = (714, 555)

BOSS_PHASE_SOURCES = {
    "forge-regent": [
        "forge-regent-phase-1-master.png",
        "forge-regent-phase-2-master.png",
        "forge-regent-phase-3-master.png",
    ],
    "relay-jaw": [
        "relay-jaw-phase-1-master.png",
        "relay-jaw-phase-2-master.png",
        "relay-jaw-phase-3-master.png",
    ],
    "volt-cantor": [
        "volt-cantor-phase-1-master.png",
        "volt-cantor-phase-2-master.png",
        "volt-cantor-phase-3-master.png",
    ],
    "kiln-matriarch": [
        "kiln-matriarch-phase-1-master.png",
        "kiln-matriarch-phase-2-master.png",
        "kiln-matriarch-phase-3-master.png",
    ],
    "briar-surgeon": [
        "briar-surgeon-phase-1-master.png",
        "briar-surgeon-phase-2-master.png",
        "briar-surgeon-phase-3-master.png",
    ],
}


def apply_authored_phase_damage(frame: Image.Image, boss_id: str, phase: int) -> Image.Image:
    """Make phase damage legible without moving the weapon emitter or furnace core."""
    if boss_id != "forge-regent" or phase != 2:
        return frame
    damaged = frame.copy()
    alpha = damaged.getchannel("A")
    draw = ImageDraw.Draw(alpha)
    # Collapse the rear exhaust gantry. The forward cannon and furnace remain,
    # preserving attack telegraph and weak-point alignment.
    draw.polygon(
        [(430, 26), (714, 26), (714, 238), (628, 211), (574, 151), (510, 190), (430, 119)],
        fill=0,
    )
    damaged.putalpha(alpha)
    return damaged


def build_boss(root: Path, boss_id: str, source_names: list[str]) -> list[dict]:
    if len(source_names) != 3:
        raise ValueError(f"{boss_id} must define exactly three phase masters")
    out_dir = root / "assets" / "waves" / "bosses" / boss_id
    out_dir.mkdir(parents=True, exist_ok=True)
    records = []
    for phase, source_name in enumerate(source_names, start=1):
        source = connected_neutral_background(Image.open(SOURCE / source_name))
        frame = fit_sprite(source, FRAME_SIZE, padding=14)
        frame = apply_authored_phase_damage(frame, boss_id, phase)
        if frame.mode != "RGBA" or frame.getchannel("A").getbbox() is None:
            raise RuntimeError(f"{boss_id} phase {phase} did not produce visible RGBA art")
        relative = Path("assets") / "waves" / "bosses" / boss_id / f"{boss_id}-{phase}.png"
        frame.save(root / relative, optimize=True)
        records.append({
            "src": relative.as_posix(),
            "width": FRAME_SIZE[0],
            "height": FRAME_SIZE[1],
            "id": f"{boss_id}-{phase}",
        })
    return records


def update_manifest(root: Path, records: dict[str, list[dict]]) -> None:
    manifest_path = root / "assets" / "waves" / "manifest.json"
    manifest = json.loads(manifest_path.read_text())
    locked = {key: json.dumps(manifest[key], sort_keys=True) for key in ("themes", "enemies", "pickups")}
    bosses = manifest.setdefault("bosses", {})
    for boss_id, frames in records.items():
        bosses[boss_id] = frames
    for key, serialized in locked.items():
        if json.dumps(manifest[key], sort_keys=True) != serialized:
            raise RuntimeError(f"boss build unexpectedly changed manifest {key}")
    temporary = manifest_path.with_suffix(".json.tmp")
    temporary.write_text(json.dumps(manifest, indent=2) + "\n")
    temporary.replace(manifest_path)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output-root", type=Path, default=ROOT)
    args = parser.parse_args()
    output_root = args.output_root.resolve()
    records = {
        boss_id: build_boss(output_root, boss_id, sources)
        for boss_id, sources in BOSS_PHASE_SOURCES.items()
    }
    update_manifest(output_root, records)


if __name__ == "__main__":
    main()
