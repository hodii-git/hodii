"""Sending the scraper's traffic out through a server we run, instead of from the machine it is started on.

One fixed proxy, set once (`--proxy URL` or the HODII_PROXY environment variable). That is all this does:
  * it never rotates addresses, never keeps a pool, never retries "from somewhere else" after a refusal. A 401/403 still stops the run;
  * the scraper keeps identifying itself (same User-Agent with our contact address) and still obeys robots.txt and the shared pace;
  * it fails closed: when a proxy is set and it cannot be reached, the run stops. It never quietly goes out from this machine's own address.

The proxy itself is ours: see scraper/proxy/README.md (a small Squid on a server, reached through an SSH tunnel).
"""
from __future__ import annotations

import os
from urllib.parse import unquote, urlparse

import requests

ENV_NAME = "HODII_PROXY"
SCHEMES = ("http", "https", "socks5", "socks5h")
IP_ECHO = "https://api.ipify.org"


class ProxyUnavailable(Exception):
    """A proxy is configured but could not be used. The run stops; it does not fall back to this machine's own address."""


def resolve(cli_value: str | None) -> str | None:
    """The proxy to use: the command-line value, else HODII_PROXY, else none. Validated, so a typo stops the run at the start."""
    raw = (cli_value or "").strip() or os.environ.get(ENV_NAME, "").strip()
    return validate(raw) if raw else None


def validate(url: str) -> str:
    u = urlparse(url)
    if u.scheme not in SCHEMES:
        raise SystemExit(f"The proxy must start with one of {', '.join(s + '://' for s in SCHEMES)} (got {redact(url)!r}).")
    if not u.hostname or u.port is None and u.scheme.startswith("socks"):
        raise SystemExit(f"The proxy needs a host and a port, for example http://127.0.0.1:3128 (got {redact(url)!r}).")
    if u.path not in ("", "/") or u.query or u.fragment:
        raise SystemExit("The proxy address must be just scheme://[user:password@]host:port.")
    return url.rstrip("/")


def redact(url: str) -> str:
    """The proxy address with any password hidden, safe to print."""
    u = urlparse(url)
    if not u.password:
        return url
    return url.replace(f":{u.password}@", ":***@", 1)


def requests_proxies(proxy: str | None) -> dict[str, str]:
    return {"http": proxy, "https": proxy} if proxy else {}


def playwright_proxy(proxy: str | None) -> dict[str, str] | None:
    """The `proxy=` option of Playwright's Chromium (credentials go in their own fields)."""
    if not proxy:
        return None
    u = urlparse(proxy)
    if u.scheme.startswith("socks") and (u.username or u.password):
        raise SystemExit("Chromium cannot sign in to a SOCKS proxy with a password. Use an http:// proxy, or an SSH tunnel to a proxy that needs no password (see scraper/proxy/README.md).")
    out = {"server": f"{'socks5' if u.scheme.startswith('socks') else u.scheme}://{u.hostname}:{u.port or (443 if u.scheme == 'https' else 80)}"}
    if u.username:
        out["username"] = unquote(u.username)
        out["password"] = unquote(u.password or "")
    return out


def egress_ip(proxy: str | None = None, timeout: float = 20) -> str:
    """The address the outside world sees for requests sent this way."""
    try:
        r = requests.get(IP_ECHO, proxies=requests_proxies(proxy) if proxy else {"http": None, "https": None}, timeout=timeout, headers={"User-Agent": "HodiiImporter/1.0 (+https://hodii.co.ke; info@hodii.co.ke)"})
        r.raise_for_status()
        return r.text.strip()
    except requests.RequestException as e:
        raise ProxyUnavailable(f"could not reach {IP_ECHO}{' through the proxy' if proxy else ''}: {e.__class__.__name__}") from e
