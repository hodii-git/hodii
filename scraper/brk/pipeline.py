"""The crawl: agencies first, then each agency's listings. Everything is written as JSON under `out/` and a re-run resumes where it stopped."""
from __future__ import annotations

import json
import time
from datetime import datetime, timezone
from pathlib import Path

from .http import Fetcher
from .images import measure
from .parse import BASE, absolute, parse_agency, parse_development, parse_directory, parse_listing, parse_project_links, parse_search

now = lambda: datetime.now(timezone.utc).isoformat()


def write_json(path: Path, data: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(path)                                                            # never leaves a half-written file


def crawl_agencies(f: Fetcher, out: Path, limit: int | None = None, refresh: bool = False, log=print) -> list[dict]:
    """Directory pages -> every agency card -> each profile. One file per agency in out/agencies/, plus out/agencies.index.json."""
    first = parse_directory(f.html(f"{BASE}/estate-agents", refresh))
    cards, page, max_page = list(first["agencies"]), 1, first["max_page"]
    while page < max_page:
        page += 1
        d = parse_directory(f.html(f"{BASE}/estate-agents?page={page}", refresh))
        cards += d["agencies"]
        max_page = max(max_page, d["max_page"])
    seen: dict[str, dict] = {}
    for c in cards:
        seen.setdefault(c["slug"], c)
    cards = list(seen.values())
    log(f"directory: {len(cards)} agencies found (site says {first['total']})")
    done: list[dict] = []
    for i, c in enumerate(cards[:limit], 1):
        target = out / "agencies" / f"{c['slug']}.json"
        if target.exists() and not refresh:
            done.append(json.loads(target.read_text(encoding="utf-8")))
            continue
        try:
            prof = parse_agency(f.html(c["url"], refresh), c["url"])
        except FileNotFoundError:
            log(f"  [{i}/{len(cards)}] {c['slug']}: profile page gone, skipped")
            continue
        logo = measure(f, prof["logoUrl"]) if hasattr(f, "request") and prof.get("logoUrl") else None
        rec = {"source": {"kind": "scraper", "site": "buyrentkenya.com", "directorySlug": c["slug"], "url": c["url"], "scrapedAt": now()}, "card": c, "profile": {**prof, "logo": ({"url": prof["logoUrl"], **logo} if logo else None)}}
        write_json(target, rec)
        done.append(rec)
        log(f"  [{i}/{len(cards)}] {prof['name']} ({prof.get('listingCount')} listings)")
    write_json(out / "agencies.index.json", {"scrapedAt": now(), "siteTotal": first["total"], "found": len(cards), "saved": len(done), "slugs": [r["card"]["slug"] for r in done]})
    return done


class WrongFilter(Exception):
    """The search page announced far more listings than the agency's own profile says it has: the agency filter was ignored
    (the slug is wrong), so the page is listing the whole site. Nothing from it may be saved under this agency."""


def expected_count(agency: dict) -> int | None:
    return agency["profile"].get("listingCount") or agency["card"].get("listingCount")


def plausible_total(total: int | None, expected: int | None) -> bool:
    """The search total and the profile count can differ a little (listings come and go, profile counts lag); not by a multiple."""
    if total is None or not expected:
        return True
    return total <= max(expected * 2, expected + 25)


def listing_urls(f: Fetcher, agency: dict, refresh: bool = False, log=print) -> tuple[list[dict], int | None]:
    """Every listing card of one agency, page by page. Returns (cards, total the site announces)."""
    slug = agency["profile"].get("searchSlug") or agency["profile"].get("slug") or agency["card"]["slug"]
    expected = expected_count(agency)
    cards, total, page = [], None, 1
    while True:
        url = f"{BASE}/search?agencySlug={slug}" + (f"&page={page}" if page > 1 else "")
        res = parse_search(f.html(url, refresh))
        total = res["total"] if total is None else total
        if page == 1 and not plausible_total(total, expected):
            raise WrongFilter(f"/search?agencySlug={slug} announces {total} listings but the agency profile says {expected}. The slug is not one the site filters by, so the page lists everything.")
        cards += res["cards"]
        if not res["cards"] or page >= res["max_page"] or (total is not None and len(cards) >= total):
            break
        page += 1
    uniq = {c["url"]: c for c in cards}
    return list(uniq.values()), total


def crawl_listings(f: Fetcher, out: Path, agency: dict, limit: int | None = None, refresh: bool = False, photos: bool = True, log=print) -> dict:
    name = agency["profile"].get("name") or agency["card"]["name"]
    expected = expected_count(agency)
    try:
        cards, total = listing_urls(f, agency, refresh, log)
    except WrongFilter as e:                                                     # saves nothing: better no listings than another agency's
        log(f"{name}: SKIPPED, {e}")
        report = {"agency": agency["card"]["slug"], "name": name, "siteTotal": None, "profileTotal": expected, "cards": 0, "saved": 0, "alreadyHad": 0, "failed": 0, "complete": False, "error": str(e), "at": now()}
        write_json(out / "reports" / f"{agency['card']['slug']}.json", report)
        return report
    log(f"{name}: {len(cards)} listing cards, site says {total} (profile {expected})")
    saved = skipped = failed = 0
    for i, c in enumerate(cards[:limit], 1):
        key = c["listingNumber"] or c["sourcePropertyId"]
        target = out / "listings" / agency["card"]["slug"] / f"{key}.json"
        if target.exists() and not refresh:
            skipped += 1
            continue
        try:
            d = parse_listing(f.html(c["url"], refresh), c["url"])
            imgs = []
            for im in d["images"]:
                m = measure(f, im["url"]) if photos else None
                if m or not photos:
                    imgs.append({**im, **(m or {})})
            rec = {"source": {"kind": "scraper", "site": "buyrentkenya.com", "externalId": key, "url": c["url"], "scrapedAt": now()},
                   "agencySlug": agency["card"]["slug"], "card": {k: v for k, v in c.items() if k != "images"}, "cardImages": c["images"], "detail": {**d, "images": imgs}}
            write_json(target, rec)
            saved += 1
        except FileNotFoundError:
            failed += 1
            log(f"  gone: {c['url']}")
        except Exception as e:                                                   # one bad page must not stop the agency
            failed += 1
            log(f"  failed: {c['url']}: {e}")
        if i % 10 == 0:
            log(f"  {i}/{len(cards)}")
    report = {"agency": agency["card"]["slug"], "name": name, "siteTotal": total, "profileTotal": expected, "cards": len(cards), "saved": saved, "alreadyHad": skipped, "failed": failed, "complete": failed == 0 and (total is None or len(cards) >= total), "at": now()}
    write_json(out / "reports" / f"{agency['card']['slug']}.json", report)
    return report


def crawl_development(f: Fetcher, out: Path, url: str, refresh: bool = False, photos: bool = True, log=print) -> dict:
    """One /projects/<slug> page -> out/developments/<slug>.json, with every photo measured. Its unit pages are ordinary listings."""
    d = parse_development(f.html(url, refresh), url)
    imgs = []
    for im in d["images"]:
        m = measure(f, im["url"]) if photos else None
        if m or not photos:
            imgs.append({**im, **(m or {})})
    slug = url.rstrip("/").rsplit("/", 1)[-1]
    rec = {"source": {"kind": "scraper", "site": "buyrentkenya.com", "externalId": d.get("sourceProjectId") or slug, "url": url, "scrapedAt": now()}, "development": {**d, "images": imgs}}
    write_json(out / "developments" / f"{slug}.json", rec)
    log(f"{d['title']}: {len(d['unitTypes'])} unit types, {len(imgs)}/{len(d['images'])} photos")
    return rec


def crawl_developments(f: Fetcher, out: Path, limit: int | None = None, refresh: bool = False, photos: bool = True, max_pages: int = 60, log=print) -> list[dict]:
    """The /projects list pages (?page=1, 2, ... until one adds nothing new) -> every development page."""
    urls: list[str] = []
    for page in range(1, max_pages + 1):
        try:
            found = parse_project_links(f.html(f"{BASE}/projects" + (f"?page={page}" if page > 1 else ""), refresh))
        except FileNotFoundError:
            break
        new = [u for u in found if u not in urls]
        if not new:
            break
        urls += new
    log(f"projects list: {len(urls)} developments found")
    if not urls:
        log("None found. If the list is filled in by script, run with --browser so the page is rendered, or pass page addresses to `development` yourself.")
    done = []
    for u in urls[:limit]:
        target = out / "developments" / f"{u.rstrip('/').rsplit('/', 1)[-1]}.json"
        if target.exists() and not refresh:
            done.append(json.loads(target.read_text(encoding="utf-8")))
            continue
        try:
            done.append(crawl_development(f, out, u, refresh, photos, log))
        except FileNotFoundError:
            log(f"  {u}: page gone, skipped")
    return done
