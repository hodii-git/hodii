"""Several workers collect different agencies at the same time.

Each worker is its own process with its own fetcher (and, with --cdp, its own tab in your Chrome), because Playwright's sync
browser cannot be shared between threads. They share the page cache on disk, which is written atomically, so a page is never
fetched twice and a stopped run resumes as before. Every worker keeps the usual spacing between its own requests; the site sees
roughly `workers / delay` requests a second in total, so raise --delay if that is more than you want to ask of it."""
from __future__ import annotations

import multiprocessing as mp
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

from .factory import make_fetcher
from .http import AccessDenied
from .pipeline import crawl_listings, expected_count

_F = None


def _init(out: str, delay: float, browser: bool, cdp: str | None, headless: bool) -> None:
    global _F
    _F = make_fetcher(Path(out), delay, browser, cdp, headless)


def _say(msg: str) -> None:
    print(f"[{mp.current_process().name.rsplit('-', 1)[-1]}] {msg}", flush=True)


def _work(rec: dict, out: str, limit: int | None, refresh: bool, photos: bool) -> dict:
    try:
        return crawl_listings(_F, Path(out), rec, limit, refresh, photos, log=_say)
    except AccessDenied as e:
        return {"agency": rec["card"]["slug"], "denied": str(e)}
    except Exception as e:                                                       # one agency failing must not take the others down
        _say(f"{rec['card']['slug']}: stopped by an error: {e}")
        return {"agency": rec["card"]["slug"], "error": str(e)}


def crawl_listings_parallel(agencies: list[dict], out: Path, workers: int, delay: float, browser: bool, cdp: str | None, headless: bool,
                            limit: int | None = None, refresh: bool = False, photos: bool = True, log=print) -> list[dict]:
    # biggest agencies first, so the last worker is not left alone with a long one
    todo = sorted(agencies, key=lambda a: expected_count(a) or 0, reverse=True)
    workers = max(1, min(workers, len(todo)))
    log(f"{len(todo)} agencies, {workers} workers, about {workers / max(delay, 0.1):.1f} requests a second in total")
    reports: list[dict] = []
    ctx = mp.get_context("spawn")                                                # the same on Windows, macOS and Linux
    with ProcessPoolExecutor(max_workers=workers, mp_context=ctx, initializer=_init, initargs=(str(out), delay, browser, cdp, headless)) as pool:
        futures = [pool.submit(_work, rec, str(out), limit, refresh, photos) for rec in todo]
        try:
            for fut in as_completed(futures):
                r = fut.result()
                if r.get("denied"):
                    for g in futures:
                        g.cancel()
                    raise AccessDenied(r["denied"])
                reports.append(r)
                log(f"done {len(reports)}/{len(todo)}: {r.get('name') or r['agency']}" + (f" (error: {r['error']})" if r.get("error") else ""))
        except BaseException:
            for g in futures:
                g.cancel()
            raise
    return reports
