#!/usr/bin/env python3
"""Build three transparent, fixed-size Fold Harvester boss phases from its retained source master."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageEnhance
import json

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "art/source/fold-harvester-phase-1-master.png"
OUT = ROOT / "assets/waves/bosses/fold-harvester"
MANIFEST = ROOT / "assets/waves/manifest.json"
SIZE = (714, 555)
PHASES = (
    {"angle": 0, "scale": 0.92, "color": 1.02, "contrast": 1.04},
    {"angle": 7, "scale": 0.90, "color": 1.12, "contrast": 1.08},
    {"angle": -7, "scale": 0.94, "color": 1.20, "contrast": 1.12},
)


def extract_foreground(source: Image.Image) -> Image.Image:
    rgb = source.convert("RGB")
    pixels = rgb.load()
    alpha = Image.new("L", rgb.size, 255)
    matte = alpha.load()
    for y in range(rgb.height):
        for x in range(rgb.width):
            r, g, b = pixels[x, y]
            spread = max(r, g, b) - min(r, g, b)
            # The source has a baked white/light-gray checkerboard. The machinery
            # is dark purple, so a tight high-luma neutral key preserves its edges.
            if min(r, g, b) >= 226 and spread <= 10:
                matte[x, y] = 0
            elif min(r, g, b) >= 208 and spread <= 16:
                matte[x, y] = max(0, min(255, (226 - min(r, g, b)) * 14 + spread * 5))
    rgba = rgb.convert("RGBA")
    rgba.putalpha(alpha)
    box = alpha.getbbox()
    if not box:
        raise RuntimeError("Fold Harvester extraction produced an empty sprite")
    return rgba.crop(box)


def apply_phase_damage(foreground: Image.Image, phase: int) -> Image.Image:
    """Remove damaged blade sections so phases alter topology, not only pose."""
    if phase == 1:
        return foreground.copy()
    damaged = foreground.copy()
    alpha = damaged.getchannel("A")
    draw = ImageDraw.Draw(alpha)
    width, height = damaged.size
    # Phase 2 loses the upper harvesting blade while retaining the central hub.
    draw.polygon(
        [
            (round(width * .62), 0),
            (width, 0),
            (width, round(height * .32)),
            (round(width * .82), round(height * .25)),
            (round(width * .72), round(height * .13)),
        ],
        fill=0,
    )
    if phase >= 3:
        # Phase 3 also sheds the lower blade tip and takes a jagged bite from
        # the forward spar. The central weak-point hub remains intact.
        draw.polygon(
            [
                (round(width * .61), round(height * .72)),
                (width, round(height * .61)),
                (width, height),
                (round(width * .54), height),
                (round(width * .69), round(height * .82)),
            ],
            fill=0,
        )
        draw.polygon(
            [
                (0, round(height * .39)),
                (round(width * .22), round(height * .43)),
                (round(width * .29), round(height * .51)),
                (round(width * .18), round(height * .58)),
                (0, round(height * .61)),
            ],
            fill=0,
        )
    damaged.putalpha(alpha)
    return damaged


def build_phase(foreground: Image.Image, settings: dict, phase: int) -> Image.Image:
    sprite = apply_phase_damage(foreground, phase)
    sprite = ImageEnhance.Color(sprite).enhance(settings["color"])
    sprite = ImageEnhance.Contrast(sprite).enhance(settings["contrast"])
    sprite = sprite.rotate(settings["angle"], resample=Image.Resampling.BICUBIC, expand=True)
    limit_w = int(SIZE[0] * settings["scale"])
    limit_h = int(SIZE[1] * settings["scale"])
    ratio = min(limit_w / sprite.width, limit_h / sprite.height)
    sprite = sprite.resize(
        (max(1, round(sprite.width * ratio)), max(1, round(sprite.height * ratio))),
        Image.Resampling.LANCZOS,
    )
    canvas = Image.new("RGBA", SIZE, (0, 0, 0, 0))
    canvas.alpha_composite(sprite, ((SIZE[0] - sprite.width) // 2, (SIZE[1] - sprite.height) // 2))
    return canvas


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    foreground = extract_foreground(Image.open(SOURCE))
    records = []
    for phase, settings in enumerate(PHASES, 1):
        target = OUT / f"fold-harvester-{phase}.png"
        built = build_phase(foreground, settings, phase)
        built.save(target, format="PNG", optimize=True)
        records.append(
            {
                "src": target.relative_to(ROOT).as_posix(),
                "width": SIZE[0],
                "height": SIZE[1],
                "id": f"fold-harvester-{phase}",
            }
        )
    manifest = json.loads(MANIFEST.read_text())
    manifest["bosses"]["fold-harvester"] = records
    MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n")
    print("built", ", ".join(record["src"] for record in records))


if __name__ == "__main__":
    main()
