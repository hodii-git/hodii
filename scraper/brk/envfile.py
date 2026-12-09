"""A tiny .env reader, so the proxy can be set once in a file and every run just uses it (no flags to remember).
Reads KEY=VALUE lines from ./.env and from scraper/.env. Values already in the environment win. Lines starting with # are ignored."""
from __future__ import annotations

import os
from pathlib import Path


def load(paths: list[Path] | None = None) -> list[Path]:
    """Loads the files that exist; returns which ones were read."""
    here = Path(__file__).resolve().parent.parent
    found: list[Path] = []
    for p in paths or [Path(".env"), here / ".env"]:
        if not p.is_file():
            continue
        found.append(p)
        for raw in p.read_text(encoding="utf-8-sig").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            key, value = key.strip().removeprefix("export ").strip(), value.strip()
            if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
                value = value[1:-1]
            if key and key not in os.environ:
                os.environ[key] = value
    return found
