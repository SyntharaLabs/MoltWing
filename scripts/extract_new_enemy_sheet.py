#!/usr/bin/env python3
"""Extract Rift Manta and Arc Lancer frames from the approved generated 2x2 sheet."""
import argparse
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'assets' / 'waves' / 'enemies'
CELLS = [
    ('rift-manta', 0, (0, 0, 627, 627)),
    ('rift-manta', 1, (627, 0, 1254, 627)),
    ('arc-lancer', 0, (0, 627, 627, 1254)),
    ('arc-lancer', 1, (627, 627, 1254, 1254)),
]

def transparent_cell(image, box):
    cell = image.crop(box).convert('RGBA')
    pixels = cell.load()
    for y in range(cell.height):
        for x in range(cell.width):
            r, g, b, _ = pixels[x, y]
            # The generated sheet baked a light neutral checkerboard. Enemy pixels
            # are dark or chromatic; remove only bright near-neutral matte pixels.
            alpha = 0 if min(r, g, b) >= 205 and max(r, g, b) - min(r, g, b) <= 12 else 255
            pixels[x, y] = (r, g, b, alpha)
    bbox = cell.getchannel('A').getbbox()
    if not bbox:
        raise RuntimeError('empty extracted cell')
    left, top, right, bottom = bbox
    pad = 8
    left, top = max(0, left-pad), max(0, top-pad)
    right, bottom = min(cell.width, right+pad), min(cell.height, bottom+pad)
    cell = cell.crop((left, top, right, bottom))
    scale = min(1.0, 180 / max(cell.size))
    target = (max(1, round(cell.width*scale)), max(1, round(cell.height*scale)))
    return cell.resize(target, Image.Resampling.NEAREST)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='approved 1254x1254 source sheet')
    args = parser.parse_args()
    image = Image.open(args.source)
    for name, frame, box in CELLS:
        sprite = transparent_cell(image, box)
        directory = OUT / name
        directory.mkdir(parents=True, exist_ok=True)
        target = directory / f'{name}-{frame}.png'
        sprite.save(target, optimize=True)
        print(target.relative_to(ROOT), sprite.size, sprite.getchannel('A').getextrema())

if __name__ == '__main__':
    main()
