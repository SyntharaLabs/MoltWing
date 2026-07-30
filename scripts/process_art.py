#!/usr/bin/env python3
"""Build runtime PNG assets from the approved source sheets.

Frame bands are detected from the keyed alpha mask; no sprite rectangles are
hand-authored. The key removal is restricted to magenta connected to the sheet
edge, which protects isolated pink/purple details inside the artwork.
"""
from collections import deque
from pathlib import Path
import json
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "art" / "source"
OUT = ROOT / "assets"


def is_key(px):
    r, g, b = px[:3]
    # Source sheets contain a 1–2 px resampling fringe, not just exact FF00FF.
    # Legitimate pilot accents are darker purple or warm pink (red-dominant),
    # while the unwanted fringe remains bright, blue/red-balanced magenta.
    return r >= 170 and b >= 170 and g <= 105 and abs(r - b) <= 85


def key_sheet(path):
    im = Image.open(path).convert("RGBA")
    pix = im.load()
    w, h = im.size
    seen = bytearray(w * h)
    queue = deque()
    for x in range(w):
        queue.extend(((x, 0), (x, h - 1)))
    for y in range(h):
        queue.extend(((0, y), (w - 1, y)))
    while queue:
        x, y = queue.popleft()
        i = y * w + x
        if seen[i] or not is_key(pix[x, y]):
            continue
        seen[i] = 1
        pix[x, y] = (255, 0, 255, 0)
        if x: queue.append((x - 1, y))
        if x + 1 < w: queue.append((x + 1, y))
        if y: queue.append((x, y - 1))
        if y + 1 < h: queue.append((x, y + 1))
    # Contract only the residual magenta-tinted boundary by one pixel. This
    # removes the dark violet resampling halo without touching enclosed purple
    # cockpit/eye pixels or warm red-dominant antenna highlights.
    clear = []
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            r, g, b, a = pix[x, y]
            if not a or min(r, b) < 35 or g * 1.55 >= min(r, b) or abs(r - b) > 95:
                continue
            if any(pix[x + dx, y + dy][3] == 0 for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                clear.append((x, y))
    for x, y in clear:
        pix[x, y] = (255, 0, 255, 0)
    return im


def bands(values, min_value=2, bridge=5):
    active = [v >= min_value for v in values]
    # Bridge tiny holes caused by separated flame tips or mechanical gaps.
    last = None
    for i, on in enumerate(active):
        if on:
            if last is not None and i - last <= bridge + 1:
                for j in range(last, i + 1): active[j] = True
            last = i
    out, start = [], None
    for i, on in enumerate(active + [False]):
        if on and start is None: start = i
        if not on and start is not None:
            out.append((start, i))
            start = None
    return out


def projections(im):
    a = im.getchannel("A")
    w, h = im.size
    xs = [sum(1 for y in range(h) if a.getpixel((x, y))) for x in range(w)]
    ys = [sum(1 for x in range(w) if a.getpixel((x, y))) for y in range(h)]
    return bands(xs, 3, 18), bands(ys, 3, 18)


def alpha_bbox(im, box):
    crop = im.crop(box)
    bb = crop.getchannel("A").getbbox()
    if not bb: raise RuntimeError(f"empty detected frame {box}")
    return (box[0] + bb[0], box[1] + bb[1], box[0] + bb[2], box[1] + bb[3])


def save_aligned(im, boxes, names, folder, pad=8):
    tight = [alpha_bbox(im, b) for b in boxes]
    cw = max(b[2] - b[0] for b in tight) + pad * 2
    ch = max(b[3] - b[1] for b in tight) + pad * 2
    target = OUT / folder
    target.mkdir(parents=True, exist_ok=True)
    records = []
    for b, name in zip(tight, names):
        sprite = im.crop(b)
        canvas = Image.new("RGBA", (cw, ch))
        x = (cw - sprite.width) // 2
        y = (ch - sprite.height) // 2
        canvas.alpha_composite(sprite, (x, y))
        path = target / f"{name}.png"
        canvas.save(path, optimize=True)
        records.append({"id": name, "src": f"assets/{folder}/{name}.png", "width": cw, "height": ch})
    return records


def save_landmarks(path):
    """Slice the approved fixed 3x3 atlas, keying/cropping each cell alone."""
    source = Image.open(path).convert("RGBA")
    # The 1536x1024 source has exact columns and a one-pixel remainder across
    # rows; proportional fixed boundaries assign that final pixel safely.
    xs = [round(i * source.width / 3) for i in range(4)]
    ys = [round(i * source.height / 3) for i in range(4)]
    names = [
        "tank-bank", "broken-pod", "blast-door",
        "server-stack", "robot-arm", "security-gate",
        "rupture-fragments", "broken-rings", "fold-exit",
    ]
    target = OUT / "landmarks"
    target.mkdir(parents=True, exist_ok=True)
    records = []
    for index, name in enumerate(names):
        col, row = index % 3, index // 3
        cell = source.crop((xs[col], ys[row], xs[col + 1], ys[row + 1]))
        # A cell-local edge flood cannot leak through artwork into protected
        # cyan/violet details in neighbouring cells or enclosed sprite areas.
        keyed_path = target / f".{name}-cell.png"
        cell.save(keyed_path)
        keyed = key_sheet(keyed_path)
        keyed_path.unlink()
        # Unlike character sheets, this atlas deliberately contains open
        # arches/cable loops that enclose islands of the chroma backdrop.
        # Clear the same conservative near-magenta key throughout each cell.
        pixels = keyed.load()
        for y in range(keyed.height):
            for x in range(keyed.width):
                if is_key(pixels[x, y]):
                    pixels[x, y] = (255, 0, 255, 0)
        bbox = keyed.getchannel("A").getbbox()
        if not bbox:
            raise RuntimeError(f"empty landmark atlas cell {index}: {name}")
        sprite = keyed.crop(bbox)
        canvas = Image.new("RGBA", (sprite.width + 12, sprite.height + 12))
        canvas.alpha_composite(sprite, (6, 6))
        out_path = target / f"{name}.png"
        canvas.save(out_path, optimize=True)
        records.append({"id": name, "src": f"assets/landmarks/{name}.png", "width": canvas.width, "height": canvas.height})
    return records


def key_cell(cell):
    """Chroma-key one fixed atlas cell without writing a temporary file."""
    keyed = cell.convert("RGBA")
    pixels = keyed.load()
    for y in range(keyed.height):
        for x in range(keyed.width):
            if is_key(pixels[x, y]):
                pixels[x, y] = (255, 0, 255, 0)
    return keyed


def periodicize(image, overlap=48):
    """Make the horizontal boundary wrap-safe with a symmetric edge blend."""
    out = image.copy()
    source = image.load()
    pixels = out.load()
    overlap = min(overlap, max(2, image.width // 5))
    for y in range(image.height):
        for i in range(overlap):
            left = source[i, y]
            right = source[image.width - overlap + i, y]
            t = i / max(1, overlap - 1)
            t = t * t * (3 - 2 * t)
            mixed = tuple(round(left[c] * t + right[c] * (1 - t)) for c in range(4))
            pixels[i, y] = mixed
            pixels[image.width - overlap + i, y] = mixed
        pixels[image.width - 1, y] = pixels[0, y]
    return out


def save_corridor_rails(path):
    """Slice the approved strict 3x2 rail atlas into six seamless RGBA tiles."""
    source = Image.open(path).convert("RGBA")
    xs = [round(i * source.width / 2) for i in range(3)]
    ys = [round(i * source.height / 3) for i in range(4)]
    acts = ["containment", "foundry", "breach"]
    keyed = []
    for row, act in enumerate(acts):
        for col, edge in enumerate(("ceiling", "floor")):
            cell = key_cell(source.crop((xs[col], ys[row], xs[col + 1], ys[row + 1])))
            bbox = cell.getchannel("A").getbbox()
            if not bbox:
                raise RuntimeError(f"empty corridor rail cell {row},{col}")
            keyed.append((act, edge, cell.crop(bbox)))
    dims = {}
    for edge in ("ceiling", "floor"):
        group = [sprite for _, e, sprite in keyed if e == edge]
        dims[edge] = (max(s.width for s in group) + 16, max(s.height for s in group) + 12)
    target = OUT / "corridor"
    target.mkdir(parents=True, exist_ok=True)
    records = []
    for act, edge, sprite in keyed:
        width, height = dims[edge]
        canvas = Image.new("RGBA", (width, height))
        x = (width - sprite.width) // 2
        y = 0 if edge == "ceiling" else height - sprite.height
        canvas.alpha_composite(sprite, (x, y))
        canvas = periodicize(canvas)
        name = f"{act}-{edge}"
        out_path = target / f"{name}.png"
        canvas.save(out_path, optimize=True)
        records.append({"id": name, "act": act, "edge": edge,
                        "src": f"assets/corridor/{name}.png",
                        "width": width, "height": height})
    return records


def build():
    OUT.mkdir(exist_ok=True)
    manifest = {"hero": [], "enemies": {}, "boss": [], "pickups": {}, "landmarks": [], "corridor": [], "background": {"acts": []}}

    hero = key_sheet(SOURCE / "kestrel-moltling-sheet-source.png")
    hx, hy = projections(hero)
    if len(hx) != 4 or len(hy) != 1:
        raise RuntimeError(f"hero detection expected 4x1, got {hx} x {hy}")
    boxes = [(x0, hy[0][0], x1, hy[0][1]) for x0, x1 in hx]
    manifest["hero"] = save_aligned(hero, boxes, [f"hero-{i}" for i in range(4)], "hero", 10)

    enemies = key_sheet(SOURCE / "enemy-atlas-source.png")
    ex, ey = projections(enemies)
    if len(ex) != 2 or len(ey) != 6:
        raise RuntimeError(f"enemy detection expected 2x6, got {ex} x {ey}")
    # Atlas semantics: fighter, orb, cargo skimmer, ground turret, shield mine,
    # heavy elite. Rammer intentionally shares the fighter family at runtime.
    archetypes = ["dart", "orb", "skimmer", "turret", "mine", "elite"]
    for row, name in enumerate(archetypes):
        boxes = [(x0, ey[row][0], x1, ey[row][1]) for x0, x1 in ex]
        manifest["enemies"][name] = save_aligned(enemies, boxes, [f"{name}-{i}" for i in range(2)], f"enemies/{name}", 8)

    boss = key_sheet(SOURCE / "sovereign-warden-source.png")
    bx, by = projections(boss)
    if len(bx) != 3 or len(by) != 1:
        raise RuntimeError(f"boss detection expected 3x1, got {bx} x {by}")
    boxes = [(x0, by[0][0], x1, by[0][1]) for x0, x1 in bx]
    manifest["boss"] = save_aligned(boss, boxes, [f"boss-phase-{i}" for i in range(1, 4)], "boss", 10)

    pickups = key_sheet(SOURCE / "moltling-pickups-source.png")
    px, py = projections(pickups)
    if len(px) != 2 or len(py) != 4:
        raise RuntimeError(f"pickup detection expected 2x4, got {px} x {py}")
    pickup_names = ["core", "signal", "cache", "repair"]
    for row, name in enumerate(pickup_names):
        boxes = [(x0, py[row][0], x1, py[row][1]) for x0, x1 in px]
        manifest["pickups"][name] = save_aligned(
            pickups, boxes, [f"{name}-{i}" for i in range(2)], f"pickups/{name}", 8
        )

    manifest["landmarks"] = save_landmarks(SOURCE / "level-landmarks-source.png")
    manifest["corridor"] = save_corridor_rails(SOURCE / "corridor-rails-source.png")

    bg_dir = OUT / "background"
    bg_dir.mkdir(parents=True, exist_ok=True)
    backgrounds = [
        ("containment", "containment-lab-background.png"),
        ("foundry", "foundry-background-source.png"),
        ("breach", "fold-breach-background.png"),
    ]
    for name, source in backgrounds:
        bg = Image.open(SOURCE / source).convert("RGB")
        bg.save(bg_dir / f"{name}.png", optimize=True)
        # Authored local parallax layers, derived only from approved plates.
        mid = bg.crop((0, int(bg.height * .34), bg.width, int(bg.height * .73))).convert("RGBA")
        foreground = bg.crop((0, int(bg.height * .735), bg.width, bg.height)).convert("RGBA")
        mid.save(bg_dir / f"{name}-mid.png", optimize=True)
        foreground.save(bg_dir / f"{name}-foreground.png", optimize=True)
        manifest["background"]["acts"].append({
            "id": name,
            "plate": {"src": f"assets/background/{name}.png", "width": bg.width, "height": bg.height},
            "mid": {"src": f"assets/background/{name}-mid.png", "width": mid.width, "height": mid.height},
            "foreground": {"src": f"assets/background/{name}-foreground.png", "width": foreground.width, "height": foreground.height},
        })
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(json.dumps({"hero_bands": hx, "enemy_columns": ex, "enemy_rows": ey, "boss_bands": bx, "pickup_columns": px, "pickup_rows": py}, indent=2))


if __name__ == "__main__":
    build()
