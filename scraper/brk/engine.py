"""Collecting listings with many workers without ever mixing them up.

Design rules (they are what keeps the data right):
  * One coordinator decides what is collected. Workers only fetch what they are handed; they never choose, so two workers cannot
    pick the same listing. A listing key is handed out once per run, whichever agency's search it appears in.
  * The unit of work is one listing page, not one agency. Large and small agencies therefore spread over all workers evenly
    (big agencies are started first, the classic way to keep every worker busy until the end).
  * A listing is saved under an agency only when its own page names that agency (brk/identity.py). A page naming another agency is
    rejected, never saved, and enough of them stop that agency (the Breaker); a search that announces far more listings than the
    profile says is refused before any listing page is fetched.
  * Every file is written atomically and a re-run skips what exists, so a crash or Ctrl-C at any moment loses nothing and duplicates nothing.
  * One run at a time (out/run.lock), and one shared pace for all workers (Throttle), so ten workers are not ten times as impolite.
"""
from __future__ import annotations

import json
import os
import queue
import shutil
import threading
import time
from collections import deque
from pathlib import Path

from .http import AccessDenied, Fetcher
from .identity import Breaker, agency_context, suspicious_total, verify_agency
from .images import measure
from .parse import BASE, parse_listing, parse_search

PROFILE_SKIP = shutil.ignore_patterns("Cache", "Code Cache", "GPUCache", "DawnGraphiteCache", "DawnWebGPUCache", "Singleton*", "*.lock", "Crashpad", "ShaderCache")


# ───────────────────────────── the pieces a worker runs ─────────────────────────────
def discover(f: Fetcher, ag: dict, refresh: bool = False) -> dict:
    """Every listing card of one agency. {"cards", "total", "problem"}; a problem means: collect nothing for this agency."""
    slug, expected = ag.get("searchSlug"), ag.get("expected")
    if not slug:
        if expected == 0:
            return {"cards": [], "total": 0, "problem": None}
        return {"cards": [], "total": None, "problem": "the profile has no search slug, and searching without an agency filter would return other agencies' listings"}
    cards, total, page = [], None, 1
    while True:
        res = parse_search(f.html(f"{BASE}/search?agencySlug={slug}" + (f"&page={page}" if page > 1 else ""), refresh))
        total = res["total"] if total is None else total
        why = suspicious_total(total, expected)
        if why:
            return {"cards": [], "total": total, "problem": why}
        cards += res["cards"]
        if not res["cards"] or page >= res["max_page"] or (total is not None and len(cards) >= total):
            break
        page += 1
    return {"cards": list({c["url"]: c for c in cards}.values()), "total": total, "problem": None}


def listing_path(out: Path, folder: str, key) -> Path:
    return out / "listings" / folder / f"{key}.json"


def collect_listing(f: Fetcher, out: Path, ag: dict, card: dict, refresh: bool = False, photos: bool = True) -> dict:
    """Fetch one listing page, check it belongs to this agency, and only then save it."""
    from .pipeline import now, write_json
    key = card["listingNumber"] or card["sourcePropertyId"]
    target = listing_path(out, ag["slug"], key)
    if target.exists() and not refresh:
        return {"status": "had", "key": key}
    try:
        d = parse_listing(f.html(card["url"], refresh), card["url"])
    except FileNotFoundError:
        return {"status": "gone", "key": key, "url": card["url"]}
    check, seen = verify_agency(ag, d)
    if check == "mismatch":
        return {"status": "mismatch", "key": key, "url": card["url"], "seen": seen}
    imgs = []
    for im in d["images"]:
        m = measure(f, im["url"]) if photos else None
        if m or not photos:
            imgs.append({**im, **(m or {})})
    rec = {"source": {"kind": "scraper", "site": "buyrentkenya.com", "externalId": key, "url": card["url"], "scrapedAt": now()},
           "agencySlug": ag["slug"], "agencyCheck": check, "card": {k: v for k, v in card.items() if k != "images"}, "cardImages": card["images"], "detail": {**d, "images": imgs}}
    write_json(target, rec)
    return {"status": "saved" if check != "unverified" else "unverified", "key": key}


# ───────────────────────────── one shared pace ─────────────────────────────
class Throttle:
    """At most one request every `gap` seconds across all workers (they share it through a lock and a timestamp)."""
    def __init__(self, ctx, gap: float):
        self.gap, self.lock, self.last = gap, ctx.Lock(), ctx.Value("d", 0.0)

    def wait(self) -> None:
        if self.gap <= 0:
            return
        with self.lock:
            sleep = self.last.value + self.gap - time.monotonic()
            if sleep > 0:
                time.sleep(sleep)
            self.last.value = time.monotonic()


def build_fetcher(spec: dict, throttle, n: int) -> Fetcher:
    cache = Path(spec["out"]) / "cache"
    if not (spec.get("browser") or spec.get("cdp")):
        f = Fetcher(cache, delay=spec["delay"], proxy=spec.get("proxy"))
    else:
        from .browser import BrowserFetcher
        profile = spec["profile"]
        if spec["workers"] > 1 and not spec.get("cdp"):
            mine = Path(f"{profile}-w{n}")                  # a browser profile can only be open once, so each worker has its own, started from the cleared one
            if not mine.exists() and Path(profile).exists():
                shutil.copytree(profile, mine, ignore=PROFILE_SKIP, dirs_exist_ok=True)
            profile = str(mine)
        f = BrowserFetcher(cache, delay=spec["delay"], profile=profile, cdp=spec.get("cdp"), headless=spec.get("headless", False), proxy=spec.get("proxy"))
    f.throttle = throttle
    return f


def worker_main(make, throttle, n: int, tasks, results, stop) -> None:
    f = make(n) if callable(make) else build_fetcher(make, throttle, n)
    try:
        while not stop.is_set():
            try:
                task = tasks.get(timeout=0.5)
            except queue.Empty:
                continue
            if task is None:
                break
            kind, tid, ag = task[0], task[1], task[2]
            try:
                if kind == "discover":
                    results.put((tid, kind, ag["slug"], discover(f, ag, task[3])))
                else:
                    results.put((tid, kind, ag["slug"], collect_listing(f, Path(task[5]), ag, task[3], task[4], task[6])))
            except AccessDenied as e:
                results.put((tid, "fatal", ag["slug"], {"message": str(e)}))
                break
            except Exception as e:                                          # one bad page must never stop the run
                results.put((tid, kind, ag["slug"], {"status": "failed", "problem": f"{type(e).__name__}: {e}", "key": (task[3] or {}).get("listingNumber") if kind == "listing" else None, "url": (task[3] or {}).get("url") if kind == "listing" else None}))
    finally:
        if hasattr(f, "close"):
            f.close()


# ───────────────────────────── the coordinator ─────────────────────────────
def pid_alive(pid: int) -> bool:
    """Is a Python process with this id still running? A lock left by a crash or a power cut points at a dead id, or at one Windows has since given to another program."""
    if pid <= 0:
        return False
    if os.name == "nt":
        # os.kill(pid, 0) must not be used here: on Windows it ends the process instead of testing it.
        import ctypes
        from ctypes import wintypes
        k = ctypes.WinDLL("kernel32", use_last_error=True)
        k.OpenProcess.restype = wintypes.HANDLE
        h = k.OpenProcess(0x1000, False, pid)                               # PROCESS_QUERY_LIMITED_INFORMATION
        if not h:
            return ctypes.get_last_error() == 5                             # access denied: it exists, we just cannot look inside
        try:
            code = wintypes.DWORD()
            if not k.GetExitCodeProcess(h, ctypes.byref(code)) or code.value != 259:   # 259 = still running
                return False
            size = wintypes.DWORD(520)
            buf = ctypes.create_unicode_buffer(size.value)
            if k.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(size)):
                return "python" in buf.value.lower()                        # a reused id that now belongs to another program is not our run
            return True
        finally:
            k.CloseHandle(h)
    try:
        os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    except OSError:
        return False


class RunLock:
    def __init__(self, out: Path):
        self.path = out / "run.lock"

    def __enter__(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        if self.path.exists():
            try:
                pid = int(self.path.read_text().strip() or 0)
            except ValueError:
                pid = 0
            if pid and pid != os.getpid() and pid_alive(pid):
                raise SystemExit(f"Another collection is already running here (process {pid}). Two at once would fetch the same pages and ignore the shared pace. Wait for it, or stop it first.")
        self.path.write_text(str(os.getpid()))
        return self

    def __exit__(self, *a):
        self.path.unlink(missing_ok=True)


def existing_keys(out: Path) -> dict[str, str]:
    """Listing key -> the agency folder that already has it."""
    have: dict[str, str] = {}
    for d in (out / "listings").glob("*/"):
        for fp in d.glob("*.json"):
            have.setdefault(fp.stem, d.name)
    return have


def run_listings(out: Path, records: list[dict], spec: dict | None, workers: int = 10, refresh: bool = False, photos: bool = True, rate: float = 2.0,
                 make=None, backend: str = "process", log=print) -> dict:
    """Collect the listings of every agency in `records` with `workers` workers. Returns a summary."""
    from .pipeline import now, write_json
    agencies = [agency_context(r) for r in records]
    agencies.sort(key=lambda a: -(a["expected"] or 0))                      # biggest first: the last tasks are small, so no worker waits at the end
    st = {a["slug"]: {"ag": a, "phase": "new", "pending": deque(), "inflight": 0, "br": Breaker(), "total": None, "cards": 0, "saved": 0, "had": 0, "dup": 0, "gone": 0, "failed": 0,
                      "mismatch": 0, "unverified": 0, "problem": None, "aborted": False} for a in agencies}
    on_disk = existing_keys(out) if not refresh else {}
    claimed: dict[str, str] = {}                                            # listing key -> the agency it was handed out for in this run
    deferred: dict[str, list[tuple[str, dict]]] = {}                        # key -> other agencies that also list it, waiting to see whose it really is
    rejected: list[dict] = []
    workers = max(1, workers)
    if backend == "process":
        import multiprocessing as mp
        ctx = mp.get_context("spawn")
        throttle = Throttle(ctx, rate and 1.0 / rate)
        tasks, results, stop = ctx.Queue(), ctx.Queue(), ctx.Event()
        procs = [ctx.Process(target=worker_main, args=({**spec, "workers": workers} if spec else make, throttle, i + 1, tasks, results, stop), daemon=True) for i in range(workers)]
    else:
        tasks, results, stop = queue.Queue(), queue.Queue(), threading.Event()
        procs = [threading.Thread(target=worker_main, args=(make, None, i + 1, tasks, results, stop), daemon=True) for i in range(workers)]
    for p in procs:
        p.start()
    tid, inflight, fatal = 0, 0, None
    order = [a["slug"] for a in agencies]

    def finish(slug: str) -> None:
        s = st[slug]
        a = s["ag"]
        complete = not s["problem"] and not s["aborted"] and s["failed"] == 0 and s["mismatch"] == 0 and (s["total"] is None or s["cards"] >= s["total"])
        write_json(out / "reports" / f"{slug}.json", {"agency": slug, "name": a["name"], "siteTotal": s["total"], "profileTotal": a["expected"], "cards": s["cards"], "saved": s["saved"], "alreadyHad": s["had"],
                   "failed": s["failed"], "mismatched": s["mismatch"], "unverified": s["unverified"], "duplicatesElsewhere": s["dup"], "problem": s["problem"], "aborted": s["aborted"], "complete": complete, "at": now()})
        log(f"{a['name']}: saved {s['saved']}, had {s['had']}, wrong agency {s['mismatch']}, failed {s['failed']}" + (f"  !! {s['problem']}" if s["problem"] else ""))
        s["phase"] = "done"

    def settle(wkey: str | None, status: str | None, slug: str) -> None:
        """A key's holder has a verdict (or was dropped). Agencies waiting on the same listing either take over (it was not the holder's) or have nothing to add."""
        if wkey is None:
            return
        promoted = False
        if status in ("saved", "unverified", "had"):
            on_disk[wkey] = slug
        waiting = deferred.get(wkey)
        if waiting:
            if status == "mismatch":                                        # the holder's page names someone else: the next agency that lists it takes over
                nslug, ncard = waiting.pop(0)
                st[nslug]["inflight"] -= 1
                st[nslug]["pending"].append(ncard)
                claimed[wkey] = nslug
                promoted = True
                if not waiting:
                    deferred.pop(wkey)
            else:                                                           # settled (saved, had, gone, failed): the others have nothing to add
                for nslug, _ in deferred.pop(wkey):
                    st[nslug]["inflight"] -= 1
                    st[nslug]["dup"] += 1
        if not promoted:
            claimed.pop(wkey, None)

    def next_task():
        """Discovery runs ahead of the workers so they never wait for the next agency; otherwise the biggest agency with work left goes first."""
        ready_work = sum(1 for k in order if st[k]["phase"] == "ready" and st[k]["pending"])
        disc = sum(1 for k in order if st[k]["phase"] == "discovering")
        new = next((k for k in order if st[k]["phase"] == "new"), None)
        if new and ready_work + disc < 3:
            return ("discover", new)
        for k in order:
            s = st[k]
            if s["phase"] == "ready" and s["pending"]:
                return ("listing", k)
        return ("discover", new) if new else None

    try:
        while True:
            while inflight < workers * 2 and not fatal:
                nxt = next_task()
                if nxt is None:
                    break
                kind, slug = nxt
                s = st[slug]
                tid += 1
                if kind == "discover":
                    s["phase"] = "discovering"
                    tasks.put(("discover", tid, s["ag"], refresh))
                else:
                    card = s["pending"].popleft()
                    tasks.put(("listing", tid, s["ag"], card, refresh, str(out), photos))
                    s["inflight"] += 1
                inflight += 1
            for slug in order:                                             # agencies with nothing left in the queue or in flight are finished
                s = st[slug]
                if s["phase"] == "ready" and not s["pending"] and s["inflight"] == 0:
                    finish(slug)
            if inflight == 0 and (fatal or all(st[k]["phase"] == "done" for k in order)):
                break
            try:
                rid, kind, slug, res = results.get(timeout=1.0)
            except queue.Empty:
                if not any(p.is_alive() for p in procs):
                    fatal = fatal or "All workers stopped unexpectedly."
                    break
                continue
            inflight -= 1
            s = st.get(slug)
            if kind == "fatal":
                fatal = res["message"]
                stop.set()
                continue
            if kind == "discover":
                s["total"], s["problem"] = res.get("total"), res.get("problem")
                if res.get("problem"):
                    s["aborted"] = True
                    s["phase"] = "ready"
                    continue
                s["cards"] = len(res["cards"])
                for c in res["cards"]:
                    key = str(c["listingNumber"] or c["sourcePropertyId"])
                    mine = listing_path(out, slug, key).exists() and not refresh
                    if mine:
                        s["had"] += 1
                    elif key in on_disk and on_disk[key] != slug:
                        s["dup"] += 1                                       # already saved under another agency: never fetched twice
                    elif key in claimed:
                        deferred.setdefault(key, []).append((slug, c))      # being fetched for another agency: wait for its verdict before deciding
                        s["inflight"] += 1
                    else:
                        claimed[key] = slug
                        s["pending"].append(c)
                s["phase"] = "ready"
                log(f"{s['ag']['name']}: {s['cards']} listings found (site {s['total']}, profile {s['ag']['expected']}), {len(s['pending'])} to collect")
                continue
            s["inflight"] -= 1
            status = res.get("status")
            wkey = str(res.get("key")) if res.get("key") is not None else None
            settle(wkey, status, slug)
            if status == "had":
                s["had"] += 1
            elif status == "saved":
                s["saved"] += 1
            elif status == "unverified":
                s["saved"] += 1
                s["unverified"] += 1
            elif status == "gone":
                s["gone"] += 1
            elif status == "mismatch":
                s["mismatch"] += 1
                rejected.append({"agency": slug, **{k: res.get(k) for k in ("key", "url", "seen")}})
                if s["br"].add(True) and not s["aborted"]:
                    s["aborted"] = True
                    s["problem"] = "its listing pages keep naming other agencies; stopped so nothing else is mixed in"
                    dropped = list(s["pending"])
                    s["pending"].clear()
                    for c in dropped:                                       # these were claimed for this agency; hand them back so the right agency can take them
                        settle(str(c["listingNumber"] or c["sourcePropertyId"]), "mismatch", slug)
            else:
                s["failed"] += 1
                log(f"  failed: {res.get('url')}: {res.get('problem')}")
            if status in ("saved", "unverified", "had"):
                s["br"].add(False)
    finally:
        stop.set()
        for p in procs:
            if backend == "process":
                p.join(timeout=5)
                if p.is_alive():
                    p.terminate()
            else:
                p.join(timeout=5)
        if rejected:
            with (out / "rejected.jsonl").open("a", encoding="utf-8") as fh:
                for r in rejected:
                    fh.write(json.dumps({**r, "at": now()}, ensure_ascii=False) + "\n")
    if fatal:
        raise AccessDenied(fatal)
    return {k: {x: v for x, v in s.items() if x in ("total", "cards", "saved", "had", "dup", "gone", "failed", "mismatch", "unverified", "problem", "aborted")} for k, s in st.items()}


# ───────────────────────────── repair what an earlier, unchecked run saved ─────────────────────────────
def audit(out: Path, fix: bool = False, log=print) -> dict:
    """Check every saved listing against the agency folder it sits in (by the agency id on the listing's own page).
    With fix: move it to the agency it really belongs to when that agency was collected, otherwise to out/quarantine/."""
    by_id: dict[str, str] = {}
    folder_id: dict[str, str | None] = {}
    for fp in (out / "agencies").glob("*.json"):
        ctx = agency_context(json.loads(fp.read_text(encoding="utf-8")))
        folder_id[ctx["slug"]] = ctx["id"]
        if ctx["id"]:
            by_id[str(ctx["id"]).lower()] = ctx["slug"]
    totals = {"checked": 0, "ok": 0, "wrong": 0, "moved": 0, "quarantined": 0, "unverifiable": 0}
    per_folder: dict[str, int] = {}
    for d in sorted((out / "listings").glob("*/")):
        want = folder_id.get(d.name)
        for fp in sorted(d.glob("*.json")):
            totals["checked"] += 1
            rec = json.loads(fp.read_text(encoding="utf-8"))
            det = rec.get("detail") or {}
            seen = ((det.get("analytics") or {}).get("agencyId") or det.get("sourceAgencyId") or "")
            if not (want and seen):
                totals["unverifiable"] += 1
                continue
            if str(seen).lower() == str(want).lower():
                totals["ok"] += 1
                continue
            totals["wrong"] += 1
            per_folder[d.name] = per_folder.get(d.name, 0) + 1
            if not fix:
                continue
            true = by_id.get(str(seen).lower())
            dest_dir = out / "listings" / true if true else out / "quarantine" / d.name
            dest_dir.mkdir(parents=True, exist_ok=True)
            dest = dest_dir / fp.name
            if dest.exists():
                fp.unlink()                                                  # the right agency already has its own copy
            else:
                rec["agencySlug"] = true or d.name
                rec["agencyCheck"] = "id" if true else "mismatch"
                tmp = dest.with_suffix(".tmp")
                tmp.write_text(json.dumps(rec, ensure_ascii=False, indent=1), encoding="utf-8")
                tmp.replace(dest)
                fp.unlink()
            totals["moved" if true else "quarantined"] += 1
    for name, n in sorted(per_folder.items(), key=lambda x: -x[1])[:15]:
        log(f"  {name}: {n} listings belong to another agency")
    log(("Fixed: " if fix else "Found (nothing changed; add --fix to move them): ") + ", ".join(f"{k} {v}" for k, v in totals.items()))
    return totals
