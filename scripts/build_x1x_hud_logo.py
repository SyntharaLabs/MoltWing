#!/usr/bin/env python3
from pathlib import Path
from PIL import Image
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "art/source/x1x-logo-user-master.jpg"
OUTPUT = ROOT / "assets/ui/x1x-hud-logo.png"

image = Image.open(SOURCE).convert("RGB")
rgb = np.asarray(image, dtype=np.uint8)
peak = rgb.max(axis=2).astype(np.float32)
# Convert the supplied black presentation field into transparent HUD alpha while
# retaining the soft gold edge treatment and white X1X lettering.
alpha = np.clip((peak - 5.0) / 42.0, 0.0, 1.0)
alpha = np.power(alpha, 0.82)
alpha = (alpha * 255.0).astype(np.uint8)
ys, xs = np.where(alpha > 10)
if not len(xs):
    raise SystemExit("X1X logo extraction found no visible pixels")
left, right = int(xs.min()), int(xs.max()) + 1
top, bottom = int(ys.min()), int(ys.max()) + 1
content = Image.fromarray(np.dstack((rgb, alpha))).crop((left, top, right, bottom))
side = max(content.size)
pad = max(12, round(side * 0.08))
canvas = Image.new("RGBA", (side + pad * 2, side + pad * 2), (0, 0, 0, 0))
canvas.alpha_composite(content, ((canvas.width - content.width) // 2, (canvas.height - content.height) // 2))
OUTPUT.parent.mkdir(parents=True, exist_ok=True)
canvas.resize((256, 256), Image.Resampling.LANCZOS).save(OUTPUT, optimize=True)
print(f"wrote {OUTPUT} from bbox {(left, top, right, bottom)}")
