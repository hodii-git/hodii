"""Sends what was collected to Hodii (POST /api/import), so a phone can scrape and upload without a computer.

Only records that are new or changed since the last send go out; what was sent is remembered in <out>/sent.jsonl, so
stopping and starting again (or a dropped connection) just carries on. The server is safe to send the same thing twice and
never saves the same property twice, so a desktop import of the same data cannot clash with this.
Set in scraper/.env:  HODII_SEND_URL=https://<your site>/api/import   HODII_SEND_TOKEN=<same value as HODII_IMPORT_TOKEN on the server>
"""
from __future__ import annotations

import json
import os
import time
from pathlib import Path

import requests

BATCH = 20  # the server accepts up to 25 per request


class SendError(Exception):
    pass


def _stamp(p: Path) -> str:
    s = p.stat()
    return f"{s.st_size}:{int(s.st_mtime)}"


def _load_sent(out: Path) -> dict[str, str]:
    done: dict[str, str] = {}
    f = out / "sent.jsonl"
    if f.exists():
        for line in f.read_text(encoding="utf-8").splitlines():
            try:
                r = json.loads(line)
                done[r["path"]] = r["stamp"]
            except (ValueError, KeyError):
                continue
    return done


def settings(url: str | None = None, token: str | None = None) -> tuple[str, str]:
    url = (url or os.environ.get("HODII_SEND_URL") or "").strip()
    token = (token or os.environ.get("HODII_SEND_TOKEN") or "").strip()
    if not url or not token:
        raise SendError("Set HODII_SEND_URL and HODII_SEND_TOKEN in scraper/.env (the token is HODII_IMPORT_TOKEN from the site's settings).")
    if not url.startswith("https://") and not url.startswith("http://localhost"):
        raise SendError("HODII_SEND_URL must start with https:// (the token is sent with every request).")
    return url, token


def _post(url: str, token: str, body: dict, tries: int = 4) -> list[dict]:
    err = ""
    for n in range(tries):
        try:
            r = requests.post(url, json=body, headers={"Authorization": f"Bearer {token}"}, timeout=60)
            if r.status_code == 401:
                raise SendError("The site refused the token (401). Check HODII_SEND_TOKEN matches HODII_IMPORT_TOKEN on the site.")
            if r.status_code == 400:
                raise SendError(f"The site rejected the request: {r.text[:200]}")
            if r.ok:
                return r.json()["results"]
            err = f"HTTP {r.status_code}"
        except requests.RequestException as e:
            err = str(e)[:120]
        time.sleep(2 * (n + 1))
    raise SendError(f"Could not reach the site ({err}). Nothing is lost; run it again to carry on.")


def _send_files(out: Path, url: str, token: str, files: list[Path], kind: str, folder: str | None, tally: dict[str, int], say) -> None:
    sent = _load_sent(out)
    todo = [p for p in files if sent.get(str(p.relative_to(out))) != _stamp(p)]
    for i in range(0, len(todo), BATCH):
        chunk = todo[i:i + BATCH]
        body: dict = {"kind": kind, "records": [json.loads(p.read_text(encoding="utf-8")) for p in chunk]}
        if folder:
            body["folder"] = folder
        results = _post(url, token, body)
        with (out / "sent.jsonl").open("a", encoding="utf-8") as log:
            for p, r in zip(chunk, results):
                tally[r["status"]] = tally.get(r["status"], 0) + 1
                if r["status"] == "skipped":
                    # A skip is final for this version of the file (wrong agency, invalid): say why, do not resend it forever.
                    say(f"  skipped {p.name}: {r.get('reason', '')}")
                log.write(json.dumps({"path": str(p.relative_to(out)), "stamp": _stamp(p), "status": r["status"]}) + "\n")


def send_agencies(out: Path, url: str, token: str, say=print) -> dict[str, int]:
    tally: dict[str, int] = {}
    _send_files(out, url, token, sorted((out / "agencies").glob("*.json")), "agencies", None, tally, say)
    return tally


def send_listings(out: Path, url: str, token: str, slug: str | None = None, say=print) -> dict[str, int]:
    tally: dict[str, int] = {}
    for d in sorted((out / "listings").glob("*")):
        if d.is_dir() and (slug is None or d.name == slug):
            _send_files(out, url, token, sorted(d.glob("*.json")), "listings", d.name, tally, say)
    return tally


def summary(t: dict[str, int]) -> str:
    return f"new {t.get('created', 0)}, updated {t.get('updated', 0)}, already there {t.get('duplicate', 0)}, skipped {t.get('skipped', 0)}"


def dedupe(url: str, token: str, apply: bool) -> dict:
    """Asks the site to find (and with apply=True remove) extra copies of the same property."""
    r = requests.post(url, json={"kind": "dedupe", "apply": apply}, headers={"Authorization": f"Bearer {token}"}, timeout=300)
    if r.status_code == 401:
        raise SendError("The site refused the token (401).")
    if not r.ok:
        raise SendError(f"The site answered HTTP {r.status_code}: {r.text[:200]}")
    return r.json()
