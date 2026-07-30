#!/usr/bin/env python3
"""Build MoltWing's explicit public static boundary for Vercel."""
from __future__ import annotations

import hashlib
import json
import shutil
from pathlib import Path


RUNTIME_DIRS = ("css", "js", "vendor")
RUNTIME_ASSET_DIRS = (
    "background",
    "boss",
    "corridor",
    "enemies",
    "hero",
    "landmarks",
    "pickups",
    "ui",
    "waves",
    "audio/announcer",
    "audio/combat",
    "audio/user",
    "audio/waves",
)
RUNTIME_ASSET_FILES = (
    "manifest.json",
    "audio/manifest.json",
    "audio/THIRD-PARTY-AUDIO.md",
)


def _reject_symlinks(path: Path) -> None:
    if path.is_symlink() or any(candidate.is_symlink() for candidate in path.rglob("*")):
        raise ValueError(f"runtime input contains symlink: {path}")


def _manifest_audio_files(source: Path) -> tuple[str, ...]:
    manifest_path = source / "assets/audio/manifest.json"
    try:
        manifest = json.loads(manifest_path.read_text())
    except (OSError, json.JSONDecodeError) as error:
        raise ValueError("invalid runtime audio manifest") from error

    sources: set[str] = set()

    def collect(value: object) -> None:
        if isinstance(value, dict):
            for key, child in value.items():
                if key == "src" and isinstance(child, str):
                    sources.add(child)
                else:
                    collect(child)
        elif isinstance(value, list):
            for child in value:
                collect(child)

    collect(manifest)
    relative_files: list[str] = []
    audio_root = (source / "assets/audio").resolve()
    for declared in sorted(sources):
        relative = Path(declared)
        if (
            relative.is_absolute()
            or ".." in relative.parts
            or relative.parts[:2] != ("assets", "audio")
        ):
            raise ValueError(f"invalid runtime audio path: {declared}")
        path = (source / relative).resolve()
        if not path.is_relative_to(audio_root):
            raise ValueError(f"runtime audio path escapes assets/audio: {declared}")
        relative_files.append(Path(*relative.parts[1:]).as_posix())
    if not relative_files:
        raise ValueError("runtime audio manifest contains no sources")
    return tuple(relative_files)


def build_static(source: Path, output: Path) -> dict[str, object]:
    source = source.resolve()
    manifest_audio_files = _manifest_audio_files(source)
    required = [
        source / "index.html",
        *(source / directory for directory in RUNTIME_DIRS),
        *(source / "assets" / directory for directory in RUNTIME_ASSET_DIRS),
        *(source / "assets" / relative for relative in RUNTIME_ASSET_FILES),
        *(source / "assets" / relative for relative in manifest_audio_files),
    ]
    for path in required:
        if not path.exists() or (path.suffix == "" and not path.is_dir()):
            raise ValueError(f"missing runtime input: {path.relative_to(source)}")
        _reject_symlinks(path)

    staging = output.with_name(f"{output.name}.tmp")
    if staging.exists():
        shutil.rmtree(staging)
    staging.mkdir(parents=True)
    shutil.copyfile(source / "index.html", staging / "index.html")
    for directory in RUNTIME_DIRS:
        shutil.copytree(source / directory, staging / directory)
    for directory in RUNTIME_ASSET_DIRS:
        shutil.copytree(source / "assets" / directory, staging / "assets" / directory)
    for relative in (*RUNTIME_ASSET_FILES, *manifest_audio_files):
        destination = staging / "assets" / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source / "assets" / relative, destination)

    files = sorted(path for path in staging.rglob("*") if path.is_file())
    tree = hashlib.sha256()
    total_bytes = 0
    for path in files:
        relative = path.relative_to(staging).as_posix().encode()
        data = path.read_bytes()
        total_bytes += len(data)
        tree.update(relative + b"\0" + data)

    if output.exists():
        shutil.rmtree(output)
    staging.replace(output)
    return {
        "files": len(files),
        "bytes": total_bytes,
        "tree_sha256": tree.hexdigest(),
    }


def main() -> None:
    source = Path(__file__).resolve().parent
    output = source / ".vercel-static"
    print(json.dumps(build_static(source, output), indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
