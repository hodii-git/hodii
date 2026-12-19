"""A real browser instead of plain HTTP, for when the site answers 401/403 to scripts.

It drives Chromium with Playwright, so pages load the way they do for a visitor: scripts run, cookies are kept. Two ways in:

  python -m brk.cli --browser agencies               opens a Chromium window with its own saved profile (out/browser-profile).
                                                     If the site shows a "verify you are human" page, YOU clear it in that window;
                                                     the run waits, then carries on. The profile keeps the cleared session next time.
  python -m brk.cli --cdp http://127.0.0.1:9222 ...  attaches to a Chrome you started yourself with --remote-debugging-port=9222,
                                                     already open and signed in or cleared. Nothing is launched or changed there.

Requests are paced, pages are cached on disk and re-runs resume."""
from __future__ import annotations

import os
import shutil
import time
from types import SimpleNamespace
from urllib.parse import urlparse

from .http import AccessDenied, Blocked, Fetcher, is_first_party_url, save_page
from .proxy import playwright_proxy

CHALLENGE_TITLES = ("just a moment", "attention required", "verify you are human", "are you a robot", "access denied", "checking your browser")


def _configure_playwright_node() -> None:
    if not os.environ.get("PLAYWRIGHT_NODEJS_PATH"):
        node = shutil.which("node")
        if node:
            os.environ["PLAYWRIGHT_NODEJS_PATH"] = node


def _is_termux() -> bool:
    return bool(os.environ.get("TERMUX_VERSION")) or os.environ.get("PREFIX", "").startswith("/data/data/com.termux/")


def looks_like_challenge(title: str, html: str, status: int | None) -> bool:
    """True when the page we got is a human-check or refusal page rather than the listing page."""
    t = (title or "").strip().lower()
    if status in (401, 403):
        return True
    if any(x in t for x in CHALLENGE_TITLES):
        return True
    head = (html or "")[:6000].lower()
    return "cf-challenge" in head or ("challenge-platform" in head and len(html or "") < 20000)


class BrowserFetcher(Fetcher):
    def __init__(self, *args, profile: str = "out/browser-profile", cdp: str | None = None, headless: bool = False, challenge_wait: float = 600, **kw):
        super().__init__(*args, **kw)
        if cdp and self.proxy:
            raise SystemExit("--proxy cannot change a Chrome that is already running. Start that Chrome with --proxy-server=URL, or drop --cdp and let the scraper open its own window.")
        self.profile, self.cdp, self.headless, self.challenge_wait = profile, cdp, headless, challenge_wait
        self._pw = self._browser = self._ctx = self._page = None

    # -- browser lifecycle ---------------------------------------------------------------------------------------------
    def _open(self):
        if self._ctx is not None:
            return
        if not self.cdp and _is_termux():
            raise SystemExit(
                "Playwright cannot launch its Chromium browser in Termux. "
                "Run `python -m brk.cli phone` without `--browser`, or use `--cdp URL` "
                "only with a compatible browser already exposing a reachable DevTools endpoint."
            )
        try:
            from playwright.sync_api import sync_playwright
        except ImportError as e:  # pragma: no cover
            raise SystemExit("The browser mode needs Playwright:  pip install playwright && playwright install chromium") from e
        _configure_playwright_node()
        try:
            self._pw = sync_playwright().start()
        except Exception as e:
            if "PLAYWRIGHT_NODEJS_PATH" in str(e):
                raise SystemExit(
                    "Playwright cannot find Node.js. Install it (`pkg install nodejs-lts` in Termux), "
                    "then set `export PLAYWRIGHT_NODEJS_PATH=\"$(command -v node)\"` and try again. "
                    "On Android, use `python -m brk.cli phone` without `--browser`; Playwright's "
                    "downloaded Chromium is not supported there."
                ) from e
            raise
        if self.cdp:
            self._browser = self._pw.chromium.connect_over_cdp(self.cdp)
            self._ctx = self._browser.contexts[0] if self._browser.contexts else self._browser.new_context()
        else:
            self._ctx = self._pw.chromium.launch_persistent_context(self.profile, headless=self.headless, locale="en-KE", viewport={"width": 1280, "height": 900}, **({"proxy": playwright_proxy(self.proxy)} if self.proxy else {}))
        self._page = self._ctx.new_page() if self.cdp else (self._ctx.pages[0] if self._ctx.pages else self._ctx.new_page())

    def close(self) -> None:
        try:
            if self._page is not None and self.cdp:
                self._page.close()      # only the tab we opened; the person's own browser stays untouched
            if self._ctx is not None and not self.cdp:
                self._ctx.close()
            if self._pw is not None:
                self._pw.stop()
        finally:
            self._pw = self._browser = self._ctx = self._page = None

    # -- robots.txt (read once, with plain HTTP; a refusal there simply means no rules) ---------------------------------------
    # -- pages ----------------------------------------------------------------------------------------------------------
    def _goto(self, url: str):
        self._wait()
        resp = self._page.goto(url, wait_until="domcontentloaded", timeout=int(self.timeout * 1000))
        try:
            self._page.wait_for_load_state("networkidle", timeout=8000)
        except Exception:
            pass
        return resp

    def html(self, url: str, refresh: bool = False) -> str:
        import hashlib
        f = self.cache / (hashlib.sha1(url.encode()).hexdigest() + ".html")
        if f.exists() and not refresh:
            return f.read_text(encoding="utf-8")
        if not self._allowed(url):
            raise Blocked(url)
        self._open()
        resp = self._goto(url)
        status = resp.status if resp else None
        if status == 404:
            raise FileNotFoundError(url)
        content = self._page.content()
        # Hodi is a first-party test target. Do not pause integration tests on
        # challenge-page heuristics for our own host; preserve this behaviour
        # for every external target.
        if not is_first_party_url(url) and looks_like_challenge(self._page.title(), content, status):
            content = self._wait_for_person(url)
        save_page(f, content)
        return content

    def _wait_for_person(self, url: str) -> str:
        """The site is asking for a human check. In a visible window we wait for the person to clear it; headless we stop."""
        if self.headless:
            raise AccessDenied(f"{url} asks for a human check and this run has no visible window. Run again without --headless and clear it once in the window, or use --cdp with a Chrome you have already cleared.")
        print(f"\n>>> {url}\n>>> The site wants a human check. Please clear it in the browser window; this run continues by itself (waiting up to {int(self.challenge_wait)}s).")
        end = time.monotonic() + self.challenge_wait
        while time.monotonic() < end:
            time.sleep(2)
            try:
                content = self._page.content()
                if not looks_like_challenge(self._page.title(), content, 200):
                    return content
            except Exception:
                continue
        raise AccessDenied(f"The check at {url} was not cleared in time. Run again and clear it in the window.")

    # -- photo measuring: same cookies as the page, so the same access ---------------------------------------------------
    def request(self, method: str, url: str, **kw):
        if not self._allowed(url):
            raise Blocked(url)
        self._open()
        self._wait()
        r = self._ctx.request.fetch(url, method=method, headers=kw.get("headers"), timeout=int(self.timeout * 1000))
        body = r.body()
        return SimpleNamespace(status_code=r.status, headers=r.headers, content=body, text=body.decode("utf-8", "ignore"))
