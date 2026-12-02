import gzip
import json
from pathlib import Path

from brk import pipeline
from brk.parse import BASE

FX = Path(__file__).parent / "fixtures"
load = lambda n: gzip.open(FX / f"{n}.html.gz", "rt", encoding="utf-8").read()


class Fake:
    """Serves the saved pages instead of the site."""
    def __init__(self):
        self.asked = []

    def html(self, url, refresh=False):
        self.asked.append(url)
        if url == f"{BASE}/estate-agents":
            return load("directory-1")
        if url.startswith(f"{BASE}/estate-agents?page="):
            return load("directory-2")
        if "/estate-agent/" in url:
            return load("agency-profile")
        if url.startswith(f"{BASE}/search"):
            return load("search-2" if "page=2" in url else "search-1")
        if "/listings/" in url:
            return load("listing-sale")
        raise FileNotFoundError(url)


def test_agencies_then_listings(tmp_path):
    f = Fake()
    ags = pipeline.crawl_agencies(f, tmp_path, limit=2, log=lambda *_: None)
    assert len(ags) == 2 and (tmp_path / "agencies" / "regus-kenya.json").exists()
    rec = json.loads((tmp_path / "agencies" / "regus-kenya.json").read_text())
    assert rec["source"]["kind"] == "scraper" and rec["profile"]["name"] == "Arkaya Real Estate"   # the fake serves one profile for every agency
    rep = pipeline.crawl_listings(f, tmp_path, ags[0], limit=3, photos=False, log=lambda *_: None)
    assert rep["siteTotal"] == 121 and rep["saved"] == 3 and rep["failed"] == 0
    again = pipeline.crawl_listings(f, tmp_path, ags[0], limit=3, photos=False, log=lambda *_: None)
    assert again["saved"] == 0 and again["alreadyHad"] == 3                                      # resumes, never repeats


def test_development(tmp_path):
    f = Fake()
    f.html = lambda url, refresh=False: load("development")
    rec = pipeline.crawl_development(f, tmp_path, f"{BASE}/projects/riverside-azure", photos=False, log=lambda *_: None)
    assert rec["development"]["totalUnits"] == 476 and (tmp_path / "developments" / "riverside-azure.json").exists()


def _agency(slug, expected):
    return {"card": {"slug": slug, "name": slug, "listingCount": expected}, "profile": {"name": slug, "searchSlug": slug, "listingCount": expected}}


def test_ignored_agency_filter_saves_nothing(tmp_path):
    """The site lists everything when the slug is not one it filters by. The page says 121 but this agency has 15: stop before saving anything."""
    f = Fake()
    rep = pipeline.crawl_listings(f, tmp_path, _agency("bueno-property-management", 15), photos=False, log=lambda *_: None)
    assert rep["saved"] == 0 and rep["cards"] == 0 and not rep["complete"] and "profile says 15" in rep["error"]
    assert not (tmp_path / "listings").exists()
    assert not any("/listings/" in u for u in f.asked) and len([u for u in f.asked if "/search" in u]) == 1   # one search page, no listing pages


def test_plausible_totals():
    assert pipeline.plausible_total(28, 30) and pipeline.plausible_total(121, 100) and pipeline.plausible_total(40, 15)
    assert not pipeline.plausible_total(14355, 15) and not pipeline.plausible_total(500, 100) and not pipeline.plausible_total(60, 15)
    assert pipeline.plausible_total(14355, None) and pipeline.plausible_total(None, 15)                       # nothing to compare with: do not block


def test_workers_collect_different_agencies(tmp_path):
    """The real multi-process path, offline: the cache holds the saved pages, so no worker needs the network."""
    import hashlib
    from brk.parallel import crawl_listings_parallel
    cache = tmp_path / "cache"
    cache.mkdir()
    put = lambda url, name: (cache / (hashlib.sha1(url.encode()).hexdigest() + ".html")).write_text(load(name), encoding="utf-8")
    first = pipeline.parse_search(load("search-1"))
    for slug in ("a-one", "b-two", "c-three"):
        put(f"{BASE}/search?agencySlug={slug}", "search-1")
        for n in range(2, first["max_page"] + 1):
            put(f"{BASE}/search?agencySlug={slug}&page={n}", "search-2")
    for c in first["cards"][:2]:
        put(c["url"], "listing-sale")
    ags = [_agency(s, 121) for s in ("a-one", "b-two", "c-three")]
    reps = crawl_listings_parallel(ags, tmp_path, workers=3, delay=0.1, browser=False, cdp=None, headless=False, limit=2, photos=False, log=lambda *_: None)
    assert sorted(r["agency"] for r in reps) == ["a-one", "b-two", "c-three"]
    assert all(r["saved"] == 2 for r in reps)
    assert all(len(list((tmp_path / "listings" / s).glob("*.json"))) == 2 for s in ("a-one", "b-two", "c-three"))
