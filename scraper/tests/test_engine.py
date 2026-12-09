import gzip
import json
import threading
from pathlib import Path

from brk import engine, pipeline
from brk.identity import Breaker, agency_context, suspicious_total, verify_agency
from brk.parse import BASE

FX = Path(__file__).parent / "fixtures"
load = lambda n: gzip.open(FX / f"{n}.html.gz", "rt", encoding="utf-8").read()
REAL_ID = "fc5ef651-c2bb-46a8-a984-1f69323c8bcd"          # the agency every saved listing page in the fixtures names
OTHER_ID = "11111111-2222-4333-8444-555555555555"


def agency(slug, id=REAL_ID, expected=121, search="premier-gold-real-estate"):
    return {"card": {"slug": slug, "name": slug.title(), "listingCount": expected}, "profile": {"slug": slug, "searchSlug": search, "sourceAgencyId": id, "listingCount": expected, "name": slug.title()}}


class Site:
    """Serves saved pages. Counts how many times each listing page is asked for."""
    def __init__(self, search_total=None):
        self.listing_hits, self.lock, self.search_total = {}, threading.Lock(), search_total

    def html(self, url, refresh=False):
        if url.startswith(f"{BASE}/search"):
            return load("search-2" if ("page=2" in url or "agencySlug=bueno-search" in url) else "search-1")
        if "/listings/" in url:
            with self.lock:
                self.listing_hits[url] = self.listing_hits.get(url, 0) + 1
            return load("listing-sale")
        raise FileNotFoundError(url)


def test_identity_id_beats_slug_and_unknown_is_unverified():
    ag = agency_context(agency("premier-gold-real-estate"))
    page = {"analytics": {"agencyId": REAL_ID}, "agencySlug": "someone-else"}
    assert verify_agency(ag, page)[0] == "id"                                        # the id is the strong check
    assert verify_agency(ag, {"analytics": {"agencyId": OTHER_ID}, "agencySlug": "premier-gold-real-estate"})[0] == "mismatch"
    assert verify_agency(ag, {"agencySlug": "premier-gold-real-estate"})[0] == "slug"
    assert verify_agency(ag, {"agencySlug": "bueno-homes"})[0] == "mismatch"
    assert verify_agency(ag, {})[0] == "unverified"
    no_id = agency_context(agency("premier-gold-real-estate", id=None))
    assert verify_agency(no_id, {"analytics": {"agencyId": OTHER_ID}, "agencySlug": "premier-gold-real-estate"})[0] == "slug"


def test_a_search_far_bigger_than_the_profile_is_refused_early():
    assert suspicious_total(1400, 13) and not suspicious_total(15, 13) and not suspicious_total(None, 13) and not suspicious_total(500, None)
    site = Site()
    ag = agency_context(agency("tiny", expected=13))
    found = engine.discover(site, ag)                                               # the fixture says 121 listings, the profile 13
    assert found["problem"] and found["cards"] == []


def test_a_listing_naming_another_agency_is_never_saved(tmp_path):
    ag = agency_context(agency("bueno-homes", id=OTHER_ID))
    card = pipeline.parse_search(load("search-1"))["cards"][0]
    res = engine.collect_listing(Site(), tmp_path, ag, card, photos=False)
    assert res["status"] == "mismatch" and res["seen"]["agencyId"] == REAL_ID
    assert not list(tmp_path.rglob("*.json"))


def test_breaker_stops_an_agency_after_a_few_early_misses():
    b = Breaker()
    assert not b.add(True) and not b.add(True) and b.add(True)
    ok = Breaker()
    for _ in range(40):
        ok.add(False)
    assert not ok.add(True)


def run(tmp_path, records, workers=4):
    site = Site()
    res = engine.run_listings(tmp_path, records, None, workers=workers, photos=False, make=lambda n: site, backend="thread", log=lambda *_: None)
    return site, res


def test_many_workers_fetch_each_listing_once(tmp_path):
    good = agency("premier-gold-real-estate")
    twin = agency("twin-agency")                                                    # same id and same search results: a duplicate of the first
    site, res = run(tmp_path, [twin, good], workers=6)
    assert all(n == 1 for n in site.listing_hits.values()), "a listing page was fetched twice"
    files = [p for p in tmp_path.glob("listings/*/*.json")]
    assert len(files) == len(site.listing_hits) == len({p.stem for p in files})     # every listing saved exactly once, in one folder
    assert res["twin-agency"]["saved"] + res["premier-gold-real-estate"]["saved"] == len(files)
    assert res["twin-agency"]["dup"] + res["premier-gold-real-estate"]["dup"] == len(files)


def test_an_agency_whose_pages_name_someone_else_gets_nothing_and_is_stopped(tmp_path):
    wrong = agency("bueno-homes", id=OTHER_ID, search="bueno-search")
    site, res = run(tmp_path, [wrong])
    assert not list(tmp_path.glob("listings/*/*.json"))
    assert res["bueno-homes"]["aborted"] and res["bueno-homes"]["mismatch"] >= 3 and res["bueno-homes"]["saved"] == 0
    assert len(site.listing_hits) < 25                                              # stopped early instead of fetching everything it was offered
    assert json.loads((tmp_path / "reports" / "bueno-homes.json").read_text())["complete"] is False
    assert (tmp_path / "rejected.jsonl").exists()


def test_listings_a_wrong_agency_was_offered_still_reach_their_real_agency(tmp_path):
    wrong = agency("bueno-homes", id=OTHER_ID, search="bueno-search")               # offered page 2's listings, which really belong to the other agency
    good = agency("premier-gold-real-estate")
    site, res = run(tmp_path, [wrong, good], workers=4)
    folders = {p.parent.name for p in tmp_path.glob("listings/*/*.json")}
    assert folders == {"premier-gold-real-estate"}
    assert len(list(tmp_path.glob("listings/*/*.json"))) == 50                      # all 50 of the real agency's, none lost to the wrong one


def test_a_rerun_fetches_nothing_new(tmp_path):
    ag = agency("premier-gold-real-estate")
    site, first = run(tmp_path, [ag])
    n = len(site.listing_hits)
    site2, second = run(tmp_path, [ag])
    assert n > 0 and site2.listing_hits == {} and second["premier-gold-real-estate"]["had"] == n


def test_audit_moves_misfiled_listings_to_their_real_agency(tmp_path):
    for slug, id in (("premier-gold-real-estate", REAL_ID), ("bueno-homes", OTHER_ID)):
        pipeline.write_json(tmp_path / "agencies" / f"{slug}.json", agency(slug, id=id))
    card = pipeline.parse_search(load("search-1"))["cards"][0]
    site = Site()
    ag = agency_context(agency("premier-gold-real-estate"))
    engine.collect_listing(site, tmp_path, ag, card, photos=False)
    key = card["listingNumber"] or card["sourcePropertyId"]
    wrong = tmp_path / "listings" / "bueno-homes"
    wrong.mkdir(parents=True)
    src = tmp_path / "listings" / "premier-gold-real-estate" / f"{key}.json"
    (wrong / f"{key}.json").write_text(src.read_text())
    src.unlink()                                                                    # the page says REAL_ID, but the file sits in bueno-homes
    assert engine.audit(tmp_path, fix=False, log=lambda *_: None)["wrong"] == 1 and (wrong / f"{key}.json").exists()
    assert engine.audit(tmp_path, fix=True, log=lambda *_: None)["moved"] == 1
    assert src.exists() and not (wrong / f"{key}.json").exists()
    assert json.loads(src.read_text())["agencySlug"] == "premier-gold-real-estate"


def test_run_lock_refuses_a_second_run(tmp_path):
    import os
    with engine.RunLock(tmp_path):
        assert (tmp_path / "run.lock").read_text() == str(os.getpid())
    assert not (tmp_path / "run.lock").exists()


def test_pid_alive_knows_itself_and_a_dead_process():
    import os, subprocess, sys
    assert engine.pid_alive(os.getpid())
    p = subprocess.Popen([sys.executable, "-c", "pass"])
    p.wait()
    assert not engine.pid_alive(p.pid)
    assert not engine.pid_alive(0)


def test_run_lock_takes_over_from_a_dead_run(tmp_path):
    """A power cut leaves run.lock behind. The next run must carry on instead of refusing or crashing."""
    import os, subprocess, sys
    p = subprocess.Popen([sys.executable, "-c", "pass"])
    p.wait()
    (tmp_path / "run.lock").write_text(str(p.pid))
    with engine.RunLock(tmp_path):
        assert (tmp_path / "run.lock").read_text() == str(os.getpid())
