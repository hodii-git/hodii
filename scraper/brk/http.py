"""HTTP client with request pacing, retries, and on-disk page caching."""
from __future__ import annotations

import hashlib
import os
import random
import time
from pathlib import Path
from urllib.parse import urlparse
from urllib.robotparser import RobotFileParser

import requests

from .proxy import ProxyUnavailable, requests_proxies

USER_AGENT = "HodiiImporter/1.0 (+https://hodii.co.ke; info@hodii.co.ke)"

# First-party test targets: only Hodi and its subdomains receive the local-test
# exemptions below. All other hosts retain the scraper's normal safeguards.
FIRST_PARTY_HOST = "buyrentkenya.co.ke"


def is_first_party_url(url: str) -> bool:
    host = (urlparse(url).hostname or "").lower().rstrip(".")
    return host == FIRST_PARTY_HOST or host.endswith("." + FIRST_PARTY_HOST)


class AccessDenied(Exception):
    """The site answered 401/403: it does not let this client in. We stop instead of trying to get around it."""

    @classmethod
    def from_response(cls, response: requests.Response, url: str) -> "AccessDenied":
        details = [f"{response.status_code} for {url}"]
        reason = getattr(response, "reason", None)
        if reason:
            details.append(str(reason).replace("\r", " ").replace("\n", " ")[:120])

        headers = getattr(response, "headers", {})
        diagnostic_headers = (
            ("CF-Mitigated", "CF-Mitigated"),
            ("CF-Ray", "CF-Ray"),
            ("X-Request-ID", "X-Request-ID"),
            ("Server", "Server"),
        )
        diagnostics = []
        for label, name in diagnostic_headers:
            value = headers.get(name)
            if value:
                safe_value = str(value).replace("\r", " ").replace("\n", " ")[:160]
                diagnostics.append(f"{label}={safe_value}")
        if diagnostics:
            details.append("response details: " + "; ".join(diagnostics))
        if headers.get("CF-Ray"):
            details.append("If you administer this site, look up the CF-Ray value in Cloudflare Security Events for the matched rule")
        details.append("The response body is omitted; the client will not retry or work around this denial")
        return cls(". ".join(details) + ".")


def save_page(path: Path, text: str) -> None:
    """Atomic, so two workers (or a crash) never leave half a page in the cache."""
    tmp = path.with_name(f"{path.name}.{os.getpid()}.tmp")
    tmp.write_text(text, encoding="utf-8")
    tmp.replace(path)


class Blocked(Exception):
    """robots.txt disallows this path for our user-agent."""


class Fetcher:
    def __init__(self, cache_dir: str | Path = "out/cache", delay: float = 1.5, jitter: float = 0.8, timeout: float = 30, retries: int = 4, respect_robots: bool = True, proxy: str | None = None):
        self.cache = Path(cache_dir)
        self.cache.mkdir(parents=True, exist_ok=True)
        self.delay, self.jitter, self.timeout, self.retries, self.respect_robots = delay, jitter, timeout, retries, respect_robots
        self.proxy = proxy
        self.s = requests.Session()
        if proxy:
            self.s.trust_env = False                    # only the proxy we were given, never one picked up from the environment
            self.s.proxies.update(requests_proxies(proxy))
        self.s.headers.update({"User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml,image/webp,*/*;q=0.8", "Accept-Language": "en-KE,en;q=0.9"})
        self._robots: dict[str, RobotFileParser] = {}
        self._last = 0.0
        self.throttle = None            # set by the worker pool: one pace for every worker together

    def _allowed(self, url: str) -> bool:
        # Hodi is our own application; robots.txt must not block first-party
        # integration and smoke tests. This exemption never applies to portals.
        if is_first_party_url(url) or not self.respect_robots:
            return True
        host = "{0.scheme}://{0.netloc}".format(urlparse(url))
        rp = self._robots.get(host)
        if rp is None:
            rp = RobotFileParser()
            try:
                r = self.s.get(host + "/robots.txt", timeout=self.timeout)
                rp.parse(r.text.splitlines() if r.status_code == 200 else [])
            except requests.exceptions.ProxyError as e:
                raise ProxyUnavailable(f"the proxy refused or could not be reached while reading {host}/robots.txt: {e.__class__.__name__}") from e
            except requests.RequestException:
                rp.parse([])
            self._robots[host] = rp
        return rp.can_fetch(USER_AGENT, url)

    def _wait(self) -> None:
        if self.throttle is not None:
            self.throttle.wait()        # the shared pace across all workers, on top of this worker's own delay
        gap = self.delay + random.random() * self.jitter - (time.monotonic() - self._last)
        if gap > 0:
            time.sleep(gap)
        self._last = time.monotonic()

    def request(self, method: str, url: str, **kw) -> requests.Response:
        if not self._allowed(url):
            raise Blocked(url)
        err: Exception | None = None
        for attempt in range(self.retries + 1):
            self._wait()
            try:
                r = self.s.request(method, url, timeout=self.timeout, **kw)
                if r.status_code in (429, 500, 502, 503, 504):
                    wait = float(r.headers.get("Retry-After", "") or 0) or min(120, 5 * 2 ** attempt)
                    time.sleep(wait)
                    err = RuntimeError(f"{r.status_code} for {url}")
                    continue
                return r
            except requests.exceptions.ProxyError as e:
                # Fail closed: a proxy was asked for, so we never go out from this machine's own address instead.
                raise ProxyUnavailable(f"the proxy refused or could not be reached while fetching {url}: {e.__class__.__name__}") from e
            except requests.RequestException as e:
                err = e
                time.sleep(min(60, 3 * 2 ** attempt))
        raise RuntimeError(f"giving up on {url}: {err}")

    def html(self, url: str, refresh: bool = False) -> str:
        """The page text. A page already saved is read from disk, so a re-run never asks the site twice."""
        f = self.cache / (hashlib.sha1(url.encode()).hexdigest() + ".html")
        if f.exists() and not refresh:
            return f.read_text(encoding="utf-8")
        r = self.request("GET", url)
        if r.status_code == 404:
            raise FileNotFoundError(url)
        if r.status_code in (401, 403) and not is_first_party_url(url):
            raise AccessDenied.from_response(r, url)
        r.raise_for_status()
        save_page(f, r.text)
        return r.text
