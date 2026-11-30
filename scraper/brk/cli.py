"""python -m brk.cli agencies            all agency profiles
   python -m brk.cli listings <slug>    one agency's listings   (or --all)
   python -m brk.cli development <url>  one development page
   python -m brk.cli status             what has been collected"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from .http import AccessDenied, Fetcher
from .pipeline import crawl_agencies, crawl_development, crawl_listings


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
    p.add_argument("--refresh", action="store_true", help="fetch again even if saved")
    sub = p.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("agencies"); a.add_argument("--limit", type=int)
    l = sub.add_parser("listings"); l.add_argument("slug", nargs="?"); l.add_argument("--all", action="store_true"); l.add_argument("--limit", type=int); l.add_argument("--no-photos", action="store_true", help="skip measuring photos")
    d = sub.add_parser("development"); d.add_argument("url", nargs="+"); d.add_argument("--no-photos", action="store_true")
    sub.add_parser("status")
    args = p.parse_args(argv)
    out = Path(args.out)
    f = Fetcher(out / "cache", delay=args.delay)
    if args.cmd == "agencies":
        crawl_agencies(f, out, args.limit, args.refresh)
    elif args.cmd == "listings":
        files = sorted((out / "agencies").glob("*.json"))
        if not files:
            raise SystemExit("No agencies yet. Run:  python -m brk.cli agencies")
        for fp in files:
            rec = json.loads(fp.read_text(encoding="utf-8"))
            if args.all or rec["card"]["slug"] == args.slug:
                crawl_listings(f, out, rec, args.limit, args.refresh, not args.no_photos)
    elif args.cmd == "development":
        for u in args.url:
            crawl_development(f, out, u, args.refresh, not args.no_photos)
    else:
        ags = len(list((out / "agencies").glob("*.json")))
        reps = [json.loads(x.read_text()) for x in (out / "reports").glob("*.json")]
        print(f"agencies saved: {ags}; agencies with listings collected: {len(reps)}; complete: {sum(r['complete'] for r in reps)}; listings saved: {sum(r['saved'] + r['alreadyHad'] for r in reps)}; failed: {sum(r['failed'] for r in reps)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
