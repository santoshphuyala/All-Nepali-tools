# -*- coding: utf-8 -*-
"""
Optional automatic backup for the Nepali Fonts API.

Creates a timestamped zip of this ``api/`` directory (code + requirements,
excluding caches, virtualenvs and previous backups) and keeps the newest
``NEPALI_BACKUP_KEEP`` copies. When a destination folder is configured the
zip is also copied there — point it at a Dropbox or Google Drive for desktop
sync folder and the cloud client uploads it automatically. No OAuth needed.

Configuration (environment variables):

    NEPALI_BACKUP_DIR   destination sync folder, e.g.
                        C:\\Users\\you\\Dropbox\\nepali-tools-backups
                        or ...\\Google Drive\\My Drive\\nepali-tools-backups
                        (default: ./backups next to this script)
    NEPALI_BACKUP_KEEP  how many zips to keep (default: 30)

Run manually or schedule it with Task Scheduler / cron:

    python backup.py
"""

from __future__ import annotations

import os
import sys
import zipfile
from datetime import datetime
from pathlib import Path

API_DIR = Path(__file__).resolve().parent
DEFAULT_DIR = API_DIR / "backups"
KEEP = int(os.environ.get("NEPALI_BACKUP_KEEP", "30"))

# Never archive these inside the zip.
SKIP_DIRS = {"__pycache__", ".venv", "venv", "env", ".git", "backups", "node_modules"}
SKIP_SUFFIXES = {".pyc", ".pyo"}


def backup_dir() -> Path:
    raw = os.environ.get("NEPALI_BACKUP_DIR", "").strip()
    return Path(raw).expanduser() if raw else DEFAULT_DIR


def stamp() -> str:
    return datetime.now().strftime("%Y-%m-%d-%H%M%S")


def iter_files(root: Path):
    for path in sorted(root.rglob("*")):
        if not path.is_file():
            continue
        rel = path.relative_to(root)
        if any(part in SKIP_DIRS for part in rel.parts):
            continue
        if path.suffix.lower() in SKIP_SUFFIXES:
            continue
        yield path, rel


def prune(directory: Path, pattern: str) -> None:
    zips = sorted(directory.glob(pattern))
    for old in zips[: max(0, len(zips) - KEEP)]:
        try:
            old.unlink()
        except OSError:
            pass


def main() -> int:
    dest = backup_dir()
    dest.mkdir(parents=True, exist_ok=True)

    name = f"nepali-fonts-api-{stamp()}.zip"
    target = dest / name
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as zf:
        for path, rel in iter_files(API_DIR):
            # The zip itself and previous backups must not nest inside it.
            try:
                path.resolve().relative_to(dest.resolve())
                continue
            except ValueError:
                pass
            zf.write(path, f"api/{rel.as_posix()}")

    prune(dest, "nepali-fonts-api-*.zip")

    # Optional second copy into a cloud-synced folder.
    cloud = os.environ.get("NEPALI_CLOUD_DIR", "").strip()
    if cloud:
        cloud_dir = Path(cloud).expanduser()
        cloud_dir.mkdir(parents=True, exist_ok=True)
        copy = cloud_dir / name
        if copy != target:
            copy.write_bytes(target.read_bytes())
        prune(cloud_dir, "nepali-fonts-api-*.zip")
        print(f"cloud copy: {copy}")

    print(f"backup written: {target} ({target.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
