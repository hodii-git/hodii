# Listing scraper (BuyRentKenya)

Two parts, so Hodii's schema stays the single source of truth:

1. **Python (`scraper/`)** fetches pages politely and saves every fact each page shows as plain JSON in `scraper/out/`.
2. **TypeScript (`scripts/import-scraped.ts`)** maps that JSON to Hodii's schema, checks each document with the site's own zod schemas, and writes to MongoDB. Anything invalid is reported and skipped.

## Run it
```bash
cd scraper && pip install -r requirements.txt
python -m brk.cli agencies                 # directory pages, then every agency profile -> out/agencies/
python -m brk.cli listings <slug>          # one agency: search pages, then every listing page and photo size -> out/listings/<slug>/
python -m brk.cli listings --all           # every agency
python -m brk.cli developments             # the /projects list, then every development page -> out/developments/
python -m brk.cli status                   # what has been collected
python -m brk.cli --cdp http://127.0.0.1:9222 --workers 10 listings --all    # ten agencies at a time
```
Then put it in MongoDB (run from the project root, where `.env` holds `MONGODB_URI`). Order matters, and `--dry-run` checks everything without touching the database:
```bash
bun scripts/import-scraped.ts agencies --dry-run     && bun scripts/import-scraped.ts agencies
bun scripts/import-scraped.ts listings --dry-run     && bun scripts/import-scraped.ts listings
bun scripts/import-scraped.ts developments --dry-run && bun scripts/import-scraped.ts developments
```
**When the site answers 401/403 to scripts**, use a real browser instead of plain HTTP:
```bash
pip install -r requirements.txt && playwright install chromium
python -m brk.cli --browser agencies       # opens Chromium with its own saved profile (out/browser-profile)
# or attach to your own, already-cleared Chrome:
google-chrome --remote-debugging-port=9222 &      # open the site there once, clear any check, sign in if needed
python -m brk.cli --cdp http://127.0.0.1:9222 listings --all
```
If a "verify you are human" page appears, you clear it in the window and the run continues by itself; the profile keeps that session. The scraper never solves or bypasses a check, and `--headless` stops instead of waiting. Politeness rules, caching and resume are unchanged.

Runs resume where they stopped (pages are cached under `out/cache`; saved records are skipped unless `--refresh`). Each agency writes `out/reports/<slug>.json`, comparing the number of listings found with the number the site announces.

## Workers
`--workers N` collects N agencies at once, biggest first. Each worker is its own process with its own tab in your Chrome (`--cdp`) or its own plain-HTTP session, and keeps `--delay` between its own requests, so the site sees about `N / delay` requests a second in total (10 workers at 1.5 s is about 6.7 a second). Raise `--delay` if that is too much. A human check cleared in Chrome applies to every tab. Workers share the page cache, so a stopped run resumes as before. A visible Chromium window (`--browser` without `--cdp`) cannot be shared, so use `--cdp` or `--headless` with workers.

## A wrong agency slug is caught
An agency's listings come from `/search?agencySlug=<slug>`. If the slug is not one the site filters by, the page silently lists the whole site (one agency once showed 14,355 listings against 15 on its profile). The scraper now compares the announced total with the profile's count, and when it is more than double (and 25 more) it saves nothing for that agency and says so. `status` lists these as NOT COLLECTED.

## Rules built in
- Identifies itself (`HodiiImporter/1.0`), obeys robots.txt, waits 1.5s+ between requests, backs off on 429/5xx.
- Imported agencies keep a placeholder phone and email (`HODII_IMPORT_PHONE`, `HODII_IMPORT_EMAIL`) only so the record is valid; they are flagged `placeholder` and Hodii never shows or uses them. A profile shows "No phone listed" until the real agency adds its own details.
- Photos are linked, not copied. Width, height and bytes are read from the first bytes of each photo.
- Imported agencies and listings keep their origin (`importSources` collection, `source.externalId`), so re-runs update in place and never duplicate.

## Tests
`python -m pytest` runs the parsers against saved pages in `tests/fixtures/` (the site's map key is removed from them), plus the crawl end to end with a fake site. `npx vitest run src/test/agency-import.test.ts` covers the mapping.
