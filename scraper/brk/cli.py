"""python -m brk.cli agencies            all agency profiles
   python -m brk.cli listings <slug>    one agency's listings   (or --all; add --workers 10 to collect 10 agencies at once)
   python -m brk.cli development <url>  one development page
   python -m brk.cli status             what has been collected"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from .factory import make_fetcher
from .http import AccessDenied
from .pipeline import crawl_agencies, crawl_development, crawl_developments, crawl_listings


def main(argv: list[str] | None = None) -> int:
    try:
        return _main(argv)
    except AccessDenied as e:
        print(f"\nStopped: {e}")
        return 3


def _main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="brk")
    p.add_argument("--out", default="out", help="folder for the collected data")
    p.add_argument("--delay", type=float, default=1.5, help="seconds between requests")
    p.add_argument("--browser", action="store_true", help="use a real Chromium window (Playwright) instead of plain HTTP; clear any human check there yourself")
    p.add_argument("--cdp", metavar="URL", help="attach to your own Chrome started with --remote-debugging-port (implies --browser)")
    p.add_argument("--headless", action="store_true", help="browser mode without a window (only works when no human check appears)")
    p.add_argument("--profile", default=None, help="browser profile folder (default: <out>/browser-profile)")
    p.add_argument("--refresh", action="store_true", help="fetch again even if saved")
    p.add_argument("--workers", type=int, default=1, help="how many agencies to collect at once (listings --all). Each worker keeps --delay between its own requests")
    sub = p.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("agencies"); a.add_argument("--limit", type=int)
    l = sub.add_parser("listings"); l.add_argument("slug", nargs="?"); l.add_argument("--all", action="store_true"); l.add_argument("--limit", type=int); l.add_argument("--no-photos", action="store_true", help="skip measuring photos")
    ds = sub.add_parser("developments", help="find every development on /projects and collect each"); ds.add_argument("--limit", type=int); ds.add_argument("--no-photos", action="store_true")
    d = sub.add_parser("development"); d.add_argument("url", nargs="+"); d.add_argument("--no-photos", action="store_true")
    sub.add_parser("status")
    args = p.parse_args(argv)
    out = Path(args.out)
    if args.workers > 1 and args.browser and not args.cdp and not args.headless:
        raise SystemExit("Several workers need --cdp (each opens its own tab in your Chrome) or --headless; one visible Chromium window cannot be shared.")
    f = make_fetcher(out, args.delay, args.browser, args.cdp, args.headless, args.profile)
    try:
        return _run(args, f, out)
    finally:
        if hasattr(f, "close"):
            f.close()


def _run(args, f, out: Path) -> int:
    if args.cmd == "agencies":
        crawl_agencies(f, out, args.limit, args.refresh)
    elif args.cmd == "listings":
        files = sorted((out / "agencies").glob("*.json"))
        if not files:
            raise SystemExit("No agencies yet. Run:  python -m brk.cli agencies")
        picked = [r for r in (json.loads(fp.read_text(encoding="utf-8")) for fp in files) if args.all or r["card"]["slug"] == args.slug]
        if args.workers > 1 and len(picked) > 1:
            from .parallel import crawl_listings_parallel
            crawl_listings_parallel(picked, out, args.workers, args.delay, args.browser, args.cdp, args.headless, args.limit, args.refresh, not args.no_photos)
        else:
            for rec in picked:
                crawl_listings(f, out, rec, args.limit, args.refresh, not args.no_photos)
    elif args.cmd == "developments":
        crawl_developments(f, out, args.limit, args.refresh, not args.no_photos)
    elif args.cmd == "development":
        for u in args.url:
            crawl_development(f, out, u, args.refresh, not args.no_photos)
    else:
        ags = len(list((out / "agencies").glob("*.json")))
        reps = [json.loads(x.read_text()) for x in (out / "reports").glob("*.json")]
        print(f"agencies saved: {ags}; agencies with listings collected: {len(reps)}; complete: {sum(r['complete'] for r in reps)}; listings saved: {sum(r['saved'] + r['alreadyHad'] for r in reps)}; failed: {sum(r['failed'] for r in reps)}")
        for r in reps:
            if r.get("error"):
                print(f"  NOT COLLECTED {r['agency']}: {r['error']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
