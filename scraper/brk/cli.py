"""python -m brk.cli agencies            all agency profiles
   python -m brk.cli listings <slug>    one agency's listings   (or --all)
   python -m brk.cli development <url>  one development page
   python -m brk.cli status             what has been collected"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from .http import AccessDenied, Fetcher
from . import envfile
from .proxy import ProxyUnavailable, egress_ip, redact, resolve as resolve_proxy
from .browser import BrowserFetcher
from .engine import RunLock, audit, run_listings
from . import send as sender
from .pipeline import crawl_agencies, crawl_development, crawl_developments, crawl_listings


def main(argv: list[str] | None = None) -> int:
    try:
        return _main(argv)
    except AccessDenied as e:
        print(f"\nStopped: {e}")
        return 3
    except ProxyUnavailable as e:
        print(f"\nStopped: {e}.\nThe proxy was asked for, so nothing was sent from this machine's own address.")
        return 4


def _main(argv: list[str] | None = None) -> int:
    envfile.load()
    p = argparse.ArgumentParser(prog="brk")
    p.add_argument("--out", default="out", help="folder for the collected data")
    p.add_argument("--delay", type=float, default=1.5, help="seconds between requests")
    p.add_argument("--browser", action="store_true", help="use a real Chromium window (Playwright) instead of plain HTTP; clear any human check there yourself")
    p.add_argument("--cdp", metavar="URL", help="attach to your own Chrome started with --remote-debugging-port (implies --browser)")
    p.add_argument("--headless", action="store_true", help="browser mode without a window (only works when no human check appears)")
    p.add_argument("--profile", default=None, help="browser profile folder (default: <out>/browser-profile)")
    p.add_argument("--refresh", action="store_true", help="fetch again even if saved")
    p.add_argument("--skip-ip-check", action="store_true", help="do not check, before fetching, that the proxy really changes the address the site sees")
    p.add_argument("--proxy", metavar="URL", default=None, help="send everything out through our own proxy, e.g. http://127.0.0.1:3128 (or set HODII_PROXY). Fixed, never rotated; if it cannot be used the run stops")
    sub = p.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("agencies"); a.add_argument("--limit", type=int)
    l = sub.add_parser("listings"); l.add_argument("slug", nargs="?"); l.add_argument("--all", action="store_true"); l.add_argument("--limit", type=int); l.add_argument("--no-photos", action="store_true", help="skip measuring photos"); l.add_argument("--workers", type=int, default=None, help="how many at once (default 10 with --all, otherwise 1)"); l.add_argument("--rate", type=float, default=2.0, help="most requests per second across ALL workers together (default 2)")
    ds = sub.add_parser("developments", help="find every development on /projects and collect each"); ds.add_argument("--limit", type=int); ds.add_argument("--no-photos", action="store_true")
    d = sub.add_parser("development"); d.add_argument("url", nargs="+"); d.add_argument("--no-photos", action="store_true")
    au = sub.add_parser("audit", help="check saved listings against their agency folder; --fix moves wrong ones to the right agency or out/quarantine"); au.add_argument("--fix", action="store_true")
    sub.add_parser("send", help="upload what is saved to Hodii (needs HODII_SEND_URL and HODII_SEND_TOKEN)")
    dd = sub.add_parser("dedupe", help="find copies of the same listing in the database; add --apply to remove them"); dd.add_argument("--apply", action="store_true")
    ph = sub.add_parser("phone", help="for a phone: collect each agency's listings one after another and upload them as you go"); ph.add_argument("--limit", type=int, help="most agencies to do"); ph.add_argument("--no-photos", action="store_true", help="skip measuring photos (uses less data)"); ph.add_argument("--only", help="one agency slug")
    sub.add_parser("status")
    sub.add_parser("check-ip", help="show the address the site would see, with and without the proxy")
    args = p.parse_args(argv)
    out = Path(args.out)
    proxy = resolve_proxy(args.proxy)
    args.proxy = proxy
    if args.cmd == "check-ip":
        return _check_ip(proxy)
    if proxy:
        print(f"Everything goes out through {redact(proxy)}")
        if args.cmd not in ("audit", "status") and not args.skip_ip_check:
            _guard(proxy)
    if args.cmd in ("audit", "status"):
        return _run(args, None, out)
    if args.cmd == "dedupe":
        url, token = sender.settings()
        r = sender.dedupe(url, token, args.apply)
        print(f"{r['checked']} listings checked. {r['groups']} have copies; {r['extraCopies']} extra copies " + (f"removed ({r['removed']}). Backups are kept." if r["applied"] else "would be removed. Nothing changed yet. To remove them run:  python -m brk.cli dedupe --apply"))
        for x in r["report"][:10]:
            print(f"  {x.get('title') or ''}  {x.get('price') or ''}  keep 1, drop {len(x['remove'])}")
        return 0
    if args.cmd == "send":
        url, token = sender.settings()
        print("Agencies:", sender.summary(sender.send_agencies(out, url, token)))
        print("Listings:", sender.summary(sender.send_listings(out, url, token)))
        return 0
    workers = (args.workers if args.workers is not None else (10 if args.cmd == "listings" and args.all else 1)) if args.cmd == "listings" else 1
    if args.cmd == "phone":
        return _phone(args, out, proxy)
    if args.cmd == "listings" and workers > 1 and (args.all or not args.slug):
        return _run_many(args, out, workers)
    f = BrowserFetcher(out / "cache", delay=args.delay, profile=args.profile or str(out / "browser-profile"), cdp=args.cdp, headless=args.headless, proxy=proxy) if (args.browser or args.cdp) else Fetcher(out / "cache", delay=args.delay, proxy=proxy)
    try:
        return _run(args, f, out)
    finally:
        if hasattr(f, "close"):
            f.close()


def _phone(args, out: Path, proxy: str | None) -> int:
    """Fetch sequentially and upload each agency as collected, optionally through Chromium."""
    url, token = sender.settings()
    f = BrowserFetcher(out / "cache", delay=args.delay, profile=args.profile or str(out / "browser-profile"), cdp=args.cdp, headless=args.headless, proxy=proxy) if (args.browser or args.cdp) else Fetcher(out / "cache", delay=args.delay, proxy=proxy)
    try:
        with RunLock(out):
            crawl_agencies(f, out, args.limit, args.refresh)
            print("Agencies:", sender.summary(sender.send_agencies(out, url, token)))
            files = sorted((out / "agencies").glob("*.json"))
            for fp in files:
                rec = json.loads(fp.read_text(encoding="utf-8"))
                slug = rec["card"]["slug"]
                if args.only and slug != args.only:
                    continue
                crawl_listings(f, out, rec, None, args.refresh, not args.no_photos)
                print(f"{slug}:", sender.summary(sender.send_listings(out, url, token, slug)))
    finally:
        if hasattr(f, "close"):
            f.close()
    return 0


def _guard(proxy: str) -> None:
    """Before anything is fetched: the site must see the proxy's address, not this machine's. Otherwise stop, so a proxy that is not really applied can never leak the real one."""
    own, via = egress_ip(None), egress_ip(proxy)
    if own == via:
        raise ProxyUnavailable(f"the address seen through the proxy ({via}) is this machine's own address, so the proxy is not being applied")
    print(f"Checked: the site will see {via}, not this machine's {own}.")


def _check_ip(proxy: str | None) -> int:
    """Shows who the site would see: this machine, and through the proxy. Succeeds only when they differ."""
    if not proxy:
        print("No proxy is set (use --proxy URL or HODII_PROXY). Without one, the site sees this machine's own address:")
        print(f"  {egress_ip(None)}")
        return 0
    own, via = egress_ip(None), egress_ip(proxy)
    print(f"This machine's own address:  {own}\nThrough {redact(proxy)}:  {via}")
    if own == via:
        print("These are the same, so the proxy is not being used. Check that it is running and the address is right.")
        return 1
    print("OK: the site would see the second address, not this machine's.")
    return 0


def _run_many(args, out: Path, workers: int) -> int:
    files = sorted((out / "agencies").glob("*.json"))
    if not files:
        raise SystemExit("No agencies yet. Run:  python -m brk.cli agencies")
    records = [json.loads(fp.read_text(encoding="utf-8")) for fp in files]
    spec = {"out": str(out), "delay": args.delay, "browser": bool(args.browser or args.cdp), "cdp": args.cdp, "headless": args.headless, "profile": args.profile or str(out / "browser-profile"), "proxy": args.proxy}
    print(f"{len(records)} agencies, {workers} workers, at most {args.rate:g} requests a second altogether.")
    with RunLock(out):
        res = run_listings(out, records, spec, workers=workers, refresh=args.refresh, photos=not args.no_photos, rate=args.rate)
    bad = [k for k, v in res.items() if v["problem"]]
    print(f"\nDone. saved {sum(v['saved'] for v in res.values())}, already had {sum(v['had'] for v in res.values())}, wrong agency (rejected) {sum(v['mismatch'] for v in res.values())}, failed {sum(v['failed'] for v in res.values())}.")
    if bad:
        print(f"{len(bad)} agencies were stopped or refused; see out/reports/<agency>.json and out/rejected.jsonl: {', '.join(bad[:10])}{' ...' if len(bad) > 10 else ''}")
    return 0


def _run(args, f, out: Path) -> int:
    if args.cmd == "audit":
        audit(out, args.fix)
        return 0
    if args.cmd == "agencies":
        crawl_agencies(f, out, args.limit, args.refresh)
    elif args.cmd == "listings":
        files = sorted((out / "agencies").glob("*.json"))
        if not files:
            raise SystemExit("No agencies yet. Run:  python -m brk.cli agencies")
        with RunLock(out):
            for fp in files:
                rec = json.loads(fp.read_text(encoding="utf-8"))
                if args.all or rec["card"]["slug"] == args.slug:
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
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
