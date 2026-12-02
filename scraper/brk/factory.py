"""One place that decides which fetcher a run uses, so the main process and every worker build it the same way."""
from __future__ import annotations

from pathlib import Path

from .browser import BrowserFetcher
from .http import Fetcher


def make_fetcher(out: Path, delay: float, browser: bool = False, cdp: str | None = None, headless: bool = False, profile: str | None = None):
    if browser or cdp:
        return BrowserFetcher(out / "cache", delay=delay, profile=profile or str(out / "browser-profile"), cdp=cdp, headless=headless)
    return Fetcher(out / "cache", delay=delay)
