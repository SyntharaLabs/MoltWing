from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "art" / "source" / "worlds"
OUTPUT = ROOT / "assets" / "waves" / "themes"
TARGET_SIZE = (1672, 941)
WORLD_IDS = (
    "frozen-relay",
    "ion-citadel",
    "ember-foundry",
    "overgrown-array",
)


def cover_crop(image: Image.Image, target_size: tuple[int, int]) -> Image.Image:
    target_ratio = target_size[0] / target_size[1]
    source_ratio = image.width / image.height
    if source_ratio > target_ratio:
        width = round(image.height * target_ratio)
        left = (image.width - width) // 2
        box = (left, 0, left + width, image.height)
    else:
        height = round(image.width / target_ratio)
        top = (image.height - height) // 2
        box = (0, top, image.width, top + height)
    return image.crop(box).resize(target_size, Image.Resampling.LANCZOS)


def build() -> None:
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for world_id in WORLD_IDS:
        source = SOURCE / f"{world_id}-source.png"
        image = Image.open(source).convert("RGBA")
        cover_crop(image, TARGET_SIZE).save(
            OUTPUT / f"{world_id}.png",
            format="PNG",
            optimize=True,
        )


if __name__ == "__main__":
    build()
