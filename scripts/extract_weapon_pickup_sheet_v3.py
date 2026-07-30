#!/usr/bin/env python3
"""Extract physical pixel-art weapon pickups from the approved 3x2 source sheet."""
from collections import deque
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "art" / "source" / "generated-weapon-pickups-v3.png"
OUT = ROOT / "assets" / "waves" / "pickups"
CELL_W, CELL_H = 512, 512
CELLS = [
    ("trident", 0, 0, 0),
    ("seeker", 0, 1, 0),
    ("lance", 0, 2, 0),
    ("trident", 1, 0, 1),
    ("seeker", 1, 1, 1),
    ("lance", 1, 2, 1),
]


def is_background(pixel):
    r, g, b, _ = pixel
    return min(r, g, b) >= 180 and max(r, g, b) - min(r, g, b) <= 18


def remove_connected_background(cell):
    cell = cell.convert("RGBA")
    pixels = cell.load()
    seen = bytearray(cell.width * cell.height)
    queue = deque()

    def seed(x, y):
        index = y * cell.width + x
        if not seen[index] and is_background(pixels[x, y]):
            seen[index] = 1
            queue.append((x, y))

    for x in range(cell.width):
        seed(x, 0)
        seed(x, cell.height - 1)
    for y in range(cell.height):
        seed(0, y)
        seed(cell.width - 1, y)

    while queue:
        x, y = queue.popleft()
        r, g, b, _ = pixels[x, y]
        pixels[x, y] = (r, g, b, 0)
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < cell.width and 0 <= ny < cell.height:
                index = ny * cell.width + nx
                if not seen[index] and is_background(pixels[nx, ny]):
                    seen[index] = 1
                    queue.append((nx, ny))
    return cell


def extract(image, col, row):
    box = (col * CELL_W, row * CELL_H, (col + 1) * CELL_W, (row + 1) * CELL_H)
    cell = remove_connected_background(image.crop(box))
    bbox = cell.getchannel("A").getbbox()
    if not bbox:
        raise RuntimeError(f"empty cell {col},{row}")
    left, top, right, bottom = bbox
    pad = 10
    cell = cell.crop(
        (
            max(0, left - pad),
            max(0, top - pad),
            min(CELL_W, right + pad),
            min(CELL_H, bottom + pad),
        )
    )
    scale = min(1.0, 360 / max(cell.size))
    size = (max(1, round(cell.width * scale)), max(1, round(cell.height * scale)))
    return cell.resize(size, Image.Resampling.NEAREST)


def main():
    image = Image.open(SOURCE).convert("RGBA")
    if image.size != (1536, 1024):
        raise RuntimeError(f"unexpected sheet size {image.size}")
    for name, frame, col, row in CELLS:
        sprite = extract(image, col, row)
        directory = OUT / name
        directory.mkdir(parents=True, exist_ok=True)
        target = directory / f"{name}-{frame}.png"
        sprite.save(target, optimize=True)
        alpha = sprite.getchannel("A")
        print(
            target.relative_to(ROOT),
            sprite.size,
            alpha.getextrema(),
            "opaque",
            sum(value == 255 for value in alpha.getdata()),
        )


if __name__ == "__main__":
    main()
