#!/usr/bin/env python3
"""Build the four Codex-style MoltWing enemy families from retained 2x2 source sheets."""
from collections import deque
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "art" / "source"
OUT = ROOT / "assets" / "waves" / "enemies"

SHEETS = {
    "phase-halo-coil-viper-sheet.png": [
        ("phase-halo", 0, (0, 0), (240, 240)),
        ("phase-halo", 1, (1, 0), (240, 240)),
        ("coil-viper", 0, (0, 1), (360, 240)),
        ("coil-viper", 1, (1, 1), (360, 240)),
    ],
    "fork-hunter-orbit-razor-sheet.png": [
        ("fork-hunter", 0, (0, 0), (360, 220)),
        ("fork-hunter", 1, (1, 0), (360, 220)),
        ("orbit-razor", 0, (0, 1), (240, 240)),
        ("orbit-razor", 1, (1, 1), (240, 240)),
    ],
}


def remove_checkerboard(cell: Image.Image) -> Image.Image:
    """Remove the generated neutral checkerboard, including enclosed ring interiors."""
    rgba = cell.convert("RGBA")
    px = rgba.load()
    width, height = rgba.size
    transparent = bytearray(width * height)
    queue: deque[tuple[int, int]] = deque()

    # Strict global pass removes the exact checker pattern, including enclosed holes.
    for y in range(height):
        for x in range(width):
            r, g, b, _ = px[x, y]
            hi, lo = max(r, g, b), min(r, g, b)
            if lo >= 224 and hi - lo <= 10:
                px[x, y] = (r, g, b, 0)
                transparent[y * width + x] = 1
                queue.append((x, y))

    # Grow only through lighter near-neutral antialias pixels touching removed matte.
    seen = bytearray(width * height)
    while queue:
        x, y = queue.popleft()
        index = y * width + x
        if seen[index]:
            continue
        seen[index] = 1
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if nx < 0 or ny < 0 or nx >= width or ny >= height:
                continue
            ni = ny * width + nx
            if seen[ni] or transparent[ni]:
                continue
            r, g, b, _ = px[nx, ny]
            hi, lo = max(r, g, b), min(r, g, b)
            if lo >= 205 and hi - lo <= 16:
                px[nx, ny] = (r, g, b, 0)
                transparent[ni] = 1
                queue.append((nx, ny))
    return rgba


def alpha_bbox(image: Image.Image, minimum: int = 16):
    return image.getchannel("A").point(lambda value: 255 if value >= minimum else 0).getbbox()


def fit_sprite(image: Image.Image, size: tuple[int, int], padding: int = 10) -> Image.Image:
    box = alpha_bbox(image)
    if not box:
        raise RuntimeError("sprite cell contains no visible pixels")
    crop = image.crop(box)
    crop.thumbnail((size[0] - padding * 2, size[1] - padding * 2), Image.Resampling.LANCZOS)
    output = Image.new("RGBA", size, (0, 0, 0, 0))
    output.alpha_composite(crop, ((size[0] - crop.width) // 2, (size[1] - crop.height) // 2))
    return output


def build() -> None:
    for source_name, cells in SHEETS.items():
        sheet = Image.open(SOURCE / source_name)
        width, height = sheet.size
        if width != height or width % 2 or height % 2:
            raise RuntimeError(f"source sheet must be even and square for {source_name}: {sheet.size}")
        half_w, half_h = width // 2, height // 2
        for enemy, frame, (column, row), size in cells:
            box = (column * half_w, row * half_h, (column + 1) * half_w, (row + 1) * half_h)
            sprite = fit_sprite(remove_checkerboard(sheet.crop(box)), size)
            directory = OUT / enemy
            directory.mkdir(parents=True, exist_ok=True)
            target = directory / f"{enemy}-{frame}.png"
            sprite.save(target, optimize=True)
            print(target.relative_to(ROOT), sprite.size, sprite.getchannel("A").getextrema())


if __name__ == "__main__":
    build()
