#!/usr/bin/env python3
"""Extract the approved 3x2 MoltWing pickup sheet with connected-background alpha."""
import argparse
from collections import deque
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'assets' / 'waves' / 'pickups'
CELL_W, CELL_H = 512, 512
CELLS = [
    ('shield-cell', 0, 0, 0), ('overdrive', 0, 1, 0), ('chain-lock', 0, 2, 0),
    ('shield-cell', 1, 0, 1), ('overdrive', 1, 1, 1), ('chain-lock', 1, 2, 1),
]

def is_background(pixel):
    r, g, b, _ = pixel
    return min(r, g, b) >= 200 and max(r, g, b) - min(r, g, b) <= 20

def remove_connected_background(cell):
    cell = cell.convert('RGBA')
    pix = cell.load()
    seen = bytearray(cell.width * cell.height)
    queue = deque()
    def seed(x, y):
        i = y * cell.width + x
        if not seen[i] and is_background(pix[x, y]):
            seen[i] = 1
            queue.append((x, y))
    for x in range(cell.width):
        seed(x, 0); seed(x, cell.height - 1)
    for y in range(cell.height):
        seed(0, y); seed(cell.width - 1, y)
    while queue:
        x, y = queue.popleft()
        r, g, b, _ = pix[x, y]
        pix[x, y] = (r, g, b, 0)
        for nx, ny in ((x-1,y),(x+1,y),(x,y-1),(x,y+1)):
            if 0 <= nx < cell.width and 0 <= ny < cell.height:
                i = ny * cell.width + nx
                if not seen[i] and is_background(pix[nx, ny]):
                    seen[i] = 1
                    queue.append((nx, ny))
    return cell

def extract(image, col, row):
    box = (col * CELL_W, row * CELL_H, (col + 1) * CELL_W, (row + 1) * CELL_H)
    cell = remove_connected_background(image.crop(box))
    bbox = cell.getchannel('A').getbbox()
    if not bbox:
        raise RuntimeError(f'empty cell {col},{row}')
    left, top, right, bottom = bbox
    pad = 10
    cell = cell.crop((max(0,left-pad), max(0,top-pad), min(CELL_W,right+pad), min(CELL_H,bottom+pad)))
    scale = min(1.0, 180 / max(cell.size))
    size = (max(1, round(cell.width * scale)), max(1, round(cell.height * scale)))
    return cell.resize(size, Image.Resampling.NEAREST)

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path, help='approved 1536x1024 source sheet')
    args = parser.parse_args()
    image = Image.open(args.source).convert('RGBA')
    if image.size != (1536, 1024):
        raise RuntimeError(f'unexpected sheet size {image.size}')
    for name, frame, col, row in CELLS:
        sprite = extract(image, col, row)
        directory = OUT / name
        directory.mkdir(parents=True, exist_ok=True)
        target = directory / f'{name}-{frame}.png'
        sprite.save(target, optimize=True)
        alpha = sprite.getchannel('A')
        print(target.relative_to(ROOT), sprite.size, alpha.getextrema(), 'opaque', sum(v == 255 for v in alpha.getdata()))

if __name__ == '__main__':
    main()
