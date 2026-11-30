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
