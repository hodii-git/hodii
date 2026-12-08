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


def crawl_listings(f: Fetcher, out: Path, agency: dict, limit: int | None = None, refresh: bool = False, photos: bool = True, log=print) -> dict:
    """One agency, one listing at a time (the many-worker version is engine.run_listings). Same checks: a listing is saved only if its page names this agency."""
    from .engine import collect_listing, discover, existing_keys
    from .identity import Breaker, agency_context
    ag = agency_context(agency)
    found = discover(f, ag, refresh)
    cards, total = found["cards"], found["total"]
    log(f"{ag['name']}: {len(cards)} listing cards, site says {total} (profile {ag['expected']})")
    counts = {"saved": 0, "had": 0, "failed": 0, "mismatch": 0, "unverified": 0, "dup": 0, "gone": 0}
    problem, br = found["problem"], Breaker()
    if problem:
        log(f"  !! {problem}")
        cards = []
    elsewhere = existing_keys(out) if not refresh else {}
    for i, c in enumerate(cards[:limit], 1):
        key = str(c["listingNumber"] or c["sourcePropertyId"])
        if elsewhere.get(key, ag["slug"]) != ag["slug"]:
            counts["dup"] += 1                                                   # saved under another agency already
            continue
        try:
            res = collect_listing(f, out, ag, c, refresh, photos)
        except FileNotFoundError:
            res = {"status": "gone", "url": c["url"]}
        except Exception as e:                                                   # one bad page must not stop the agency
            log(f"  failed: {c['url']}: {e}")
            res = {"status": "failed"}
        st = res["status"]
        if st == "mismatch":
            counts["mismatch"] += 1
            with (out / "rejected.jsonl").open("a", encoding="utf-8") as fh:
                fh.write(json.dumps({"agency": ag["slug"], "key": res.get("key"), "url": res.get("url"), "seen": res.get("seen"), "at": now()}, ensure_ascii=False) + "\n")
            if br.add(True):
                problem = "its listing pages keep naming other agencies; stopped so nothing else is mixed in"
                log(f"  !! {problem}")
                break
        elif st in ("saved", "unverified"):
            counts["saved"] += 1
            counts["unverified"] += st == "unverified"
            br.add(False)
        elif st == "had":
            counts["had"] += 1
            br.add(False)
        else:
            counts["failed" if st == "failed" else "gone"] += 1
        if i % 10 == 0:
            log(f"  {i}/{len(cards)}")
    report = {"agency": ag["slug"], "name": ag["name"], "siteTotal": total, "profileTotal": ag["expected"], "cards": len(cards), "saved": counts["saved"], "alreadyHad": counts["had"], "failed": counts["failed"],
              "mismatched": counts["mismatch"], "unverified": counts["unverified"], "duplicatesElsewhere": counts["dup"], "problem": problem, "aborted": bool(problem),
              "complete": not problem and counts["failed"] == 0 and counts["mismatch"] == 0 and (total is None or len(cards) >= total), "at": now()}
    write_json(out / "reports" / f"{ag['slug']}.json", report)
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
