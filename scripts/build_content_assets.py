#!/usr/bin/env python3
"""Build the user-supplied X1X Molt Core and generated Null Sower sprites."""
from collections import deque
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "art" / "source"


def connected_neutral_background(image: Image.Image) -> Image.Image:
    """Remove only bright, low-saturation pixels connected to an image edge."""
    rgba = image.convert("RGBA")
    px = rgba.load()
    width, height = rgba.size
    seen = bytearray(width * height)
    queue: deque[tuple[int, int]] = deque()

    def neutral(x: int, y: int) -> bool:
        r, g, b, _ = px[x, y]
        hi, lo = max(r, g, b), min(r, g, b)
        return hi >= 205 and hi - lo <= 18

    for x in range(width):
        for y in (0, height - 1):
            if neutral(x, y):
                queue.append((x, y))
    for y in range(height):
        for x in (0, width - 1):
            if neutral(x, y):
                queue.append((x, y))

    while queue:
        x, y = queue.popleft()
        index = y * width + x
        if seen[index] or not neutral(x, y):
            continue
        seen[index] = 1
        px[x, y] = (*px[x, y][:3], 0)
        if x:
            queue.append((x - 1, y))
        if x + 1 < width:
            queue.append((x + 1, y))
        if y:
            queue.append((x, y - 1))
        if y + 1 < height:
            queue.append((x, y + 1))
    return rgba


def alpha_bbox(image: Image.Image, minimum: int = 16):
    alpha = image.getchannel("A").point(lambda value: 255 if value >= minimum else 0)
    return alpha.getbbox()


def fit_sprite(image: Image.Image, size: tuple[int, int], padding: int = 8) -> Image.Image:
    box = alpha_bbox(image)
    if not box:
        raise RuntimeError("sprite has no visible pixels")
    crop = image.crop(box)
    crop.thumbnail((size[0] - padding * 2, size[1] - padding * 2), Image.Resampling.LANCZOS)
    output = Image.new("RGBA", size, (0, 0, 0, 0))
    output.alpha_composite(crop, ((size[0] - crop.width) // 2, (size[1] - crop.height) // 2))
    return output


def build_null_sower() -> None:
    source = connected_neutral_background(Image.open(SOURCE / "null-sower-generated-sheet.png"))
    width, height = source.size
    halves = [source.crop((0, 0, width // 2, height)), source.crop((width // 2, 0, width, height))]
    out_dir = ROOT / "assets" / "waves" / "enemies" / "null-sower"
    out_dir.mkdir(parents=True, exist_ok=True)
    for index, half in enumerate(halves):
        sprite = fit_sprite(half, (420, 300), 10)
        sprite.save(out_dir / f"null-sower-{index}.png", optimize=True)


def remove_black_background(image: Image.Image) -> Image.Image:
    """Recover antialiased logo pixels composited over pure black."""
    rgb = image.convert("RGB")
    output = Image.new("RGBA", rgb.size, (0, 0, 0, 0))
    source = rgb.load()
    target = output.load()
    for y in range(rgb.height):
        for x in range(rgb.width):
            r, g, b = source[x, y]
            peak = max(r, g, b)
            if peak <= 5:
                continue
            alpha = min(255, round((peak - 4) * 255 / 251))
            target[x, y] = (
                min(255, round(r * 255 / peak)),
                min(255, round(g * 255 / peak)),
                min(255, round(b * 255 / peak)),
                alpha,
            )
    return output


def sparkle(draw: ImageDraw.ImageDraw, x: int, y: int, radius: int) -> None:
    gold = (255, 215, 112, 255)
    white = (255, 255, 245, 255)
    draw.line((x - radius, y, x + radius, y), fill=gold, width=2)
    draw.line((x, y - radius, x, y + radius), fill=gold, width=2)
    draw.rectangle((x - 1, y - 1, x + 1, y + 1), fill=white)


def build_x1x_core() -> None:
    logo = remove_black_background(Image.open(SOURCE / "x1x-logo-user-supplied.jpg"))
    frame = fit_sprite(logo, (640, 640), 22)
    out_dir = ROOT / "assets" / "pickups" / "core"
    out_dir.mkdir(parents=True, exist_ok=True)
    frame.save(out_dir / "core-0.png", optimize=True)
    bright = frame.copy()
    draw = ImageDraw.Draw(bright)
    sparkle(draw, 112, 142, 15)
    sparkle(draw, 531, 506, 12)
    bright.save(out_dir / "core-1.png", optimize=True)


def build_generated_enemy(source_name: str, enemy_name: str, size: tuple[int, int]) -> None:
    source = connected_neutral_background(Image.open(SOURCE / source_name))
    width, height = source.size
    halves = [source.crop((0, 0, width // 2, height)), source.crop((width // 2, 0, width, height))]
    out_dir = ROOT / "assets" / "waves" / "enemies" / enemy_name
    out_dir.mkdir(parents=True, exist_ok=True)
    for index, half in enumerate(halves):
        fit_sprite(half, size, 10).save(out_dir / f"{enemy_name}-{index}.png", optimize=True)


def outlined_polygon(draw: ImageDraw.ImageDraw, points, fill, outline="#100b1c", width=8) -> None:
    draw.polygon(points, fill=fill)
    draw.line([*points, points[0]], fill=outline, width=width, joint="curve")


def weapon_frame(kind: str, active: bool) -> Image.Image:
    image = Image.new("RGBA", (360, 240), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    dark, cyan, gold, white, magenta = "#100b1c", "#61f5e6", "#ffc75a", "#fff8dd", "#f45d91"
    shell = "#32214d"
    pulse = gold if active else cyan

    if kind == "trident":
        # One armored pickup body; the three internal channels communicate spread fire
        # without reading as three accidentally duplicated sprites.
        outlined_polygon(
            draw,
            [(36, 120), (88, 64), (252, 64), (326, 94), (326, 146), (252, 176), (88, 176)],
            white,
        )
        draw.rounded_rectangle((92, 78, 284, 162), 24, fill=shell, outline=gold, width=7)
        for y in (98, 120, 142):
            outlined_polygon(draw, [(58, y), (112, y - 13), (170, y - 7), (188, y), (170, y + 7), (112, y + 13)], pulse if y == 120 else cyan, width=5)
        draw.rounded_rectangle((218, 92, 302, 148), 16, fill=dark, outline=white, width=6)
        draw.ellipse((242, 104, 278, 140), fill=pulse, outline=dark, width=5)
    elif kind == "seeker":
        # A single homing pod with two recessed seeker apertures.
        outlined_polygon(
            draw,
            [(36, 120), (92, 68), (270, 68), (328, 104), (328, 136), (270, 172), (92, 172)],
            white,
        )
        draw.rounded_rectangle((94, 82, 286, 158), 24, fill=shell, outline=cyan, width=7)
        for cy in (104, 136):
            draw.rounded_rectangle((128, cy - 14, 246, cy + 14), 12, fill=dark, outline=gold, width=5)
            draw.ellipse((210, cy - 10, 232, cy + 10), fill=pulse if cy == 104 else magenta, outline=white, width=3)
        outlined_polygon(draw, [(256, 96), (310, 108), (326, 120), (310, 132), (256, 144)], pulse, width=5)
    else:
        # Matching single-body piercing emitter.
        outlined_polygon(draw, [(30, 120), (130, 78), (302, 94), (338, 120), (302, 146), (130, 162)], white)
        outlined_polygon(draw, [(64, 120), (150, 104), (298, 111), (320, 120), (298, 129), (150, 136)], cyan)
        draw.ellipse((186, 84, 258, 156), fill=shell, outline=gold, width=7)
        draw.ellipse((207, 105, 237, 135), fill=white if active else magenta, outline=dark, width=4)
    return image


def build_weapon_pickups() -> None:
    for kind in ("trident", "seeker", "lance"):
        out_dir = ROOT / "assets" / "waves" / "pickups" / kind
        out_dir.mkdir(parents=True, exist_ok=True)
        for index in range(2):
            weapon_frame(kind, bool(index)).save(out_dir / f"{kind}-{index}.png", optimize=True)


if __name__ == "__main__":
    build_null_sower()
    build_x1x_core()
    build_generated_enemy("warden-anchor-generated-sheet.png", "warden-anchor", (360, 440))
    build_generated_enemy("x1x-leech-generated-sheet.png", "x1x-leech", (420, 240))
    build_weapon_pickups()
    print("built X1X, Null Sower, Warden Anchor, X1X Leech, and weapon pickups")
