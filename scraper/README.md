# Listing scraper (BuyRentKenya)

Two parts, so Hodii's schema stays the single source of truth:

1. **Python (`scraper/`)** fetches pages politely and saves every fact each page shows as plain JSON in `scraper/out/`.
2. **TypeScript (`scripts/import-scraped.ts`)** maps that JSON to Hodii's schema, checks each document with the site's own zod schemas, and writes to MongoDB. Anything invalid is reported and skipped.

## Run it
```bash
cd scraper && pip install -r requirements.txt
python -m brk.cli agencies                 # directory pages, then every agency profile -> out/agencies/
python -m brk.cli listings <slug>          # one agency: search pages, then every listing page and photo size -> out/listings/<slug>/
python -m brk.cli listings --all           # every agency, 10 workers at once (--workers N, --rate R)
python -m brk.cli developments             # the /projects list, then every development page -> out/developments/
python -m brk.cli status                   # what has been collected
```
Then put it in MongoDB (run from the project root, where `.env` holds `MONGODB_URI`). Order matters, and `--dry-run` checks everything without touching the database:
```bash
bun scripts/import-scraped.ts agencies --dry-run     && bun scripts/import-scraped.ts agencies
bun scripts/import-scraped.ts listings --dry-run     && bun scripts/import-scraped.ts listings
bun scripts/import-scraped.ts developments --dry-run && bun scripts/import-scraped.ts developments
```
**When the site answers 401/403 to scripts on a supported desktop**, use a real browser instead of plain HTTP:
```bash
pip install -r requirements.txt && playwright install chromium
python -m brk.cli --browser agencies       # opens Chromium with its own saved profile (out/browser-profile)
# or attach to your own, already-cleared Chrome:
google-chrome --remote-debugging-port=9222 &      # open the site there once, clear any check, sign in if needed
python -m brk.cli --cdp http://127.0.0.1:9222 listings --all
```
If a verification page appears, the browser run can wait in the open window; the profile keeps the session. Caching and resume are unchanged.
This standalone Chromium setup is for supported desktop environments, not Android/Termux. On a phone, use HTTP mode; `--cdp URL` is only an option if a compatible Chromium browser exposes a reachable DevTools endpoint.

Runs resume where they stopped (pages are cached under `out/cache`; saved records are skipped unless `--refresh`). Each agency writes `out/reports/<slug>.json`, comparing the number of listings found with the number the site announces.

## A different address (proxy), set once
`HODII_PROXY` in `scraper/.env` (or `--proxy URL`) routes requests through the configured proxy. `python -m brk.cli check-ip` shows the outbound address. Details: `scraper/proxy/README.md`.

## Many workers, without mixing anything up
`listings --all` runs **10 workers** by default (`--workers N`; `--workers 1` goes one at a time). `--rate R` caps requests per second across *all* workers together (default 2), so ten workers are not ten times as impolite; each worker also keeps its own `--delay`.
- **One coordinator hands out the work.** Workers never choose what to fetch, so two workers cannot take the same listing. A listing key is handed out once per run, whichever agency's search it shows up in.
- **The unit of work is one listing page, not one agency**, and the biggest agencies start first, so a 1,400-listing agency is shared by every worker instead of holding one worker for hours.
- **A listing is saved under an agency only if its own page names that agency.** The page's agency id is compared with the agency profile's id (second check: the agency slug the page links to). A page that names another agency is rejected (written to `out/rejected.jsonl`, never saved); a few of those in a row stop that agency. A page that names nobody is saved flagged `agencyCheck: "unverified"`.
- **A search that announces far more listings than the profile says is refused** before any listing page is fetched (this is what happens when the site ignores the agency filter and returns everyone's listings), and an agency with no search slug is never searched without a filter.
- Files are written atomically and a re-run skips what exists, so Ctrl-C or a crash at any moment loses nothing and duplicates nothing. Only one run at a time (`out/run.lock`).
- **Browser mode:** `--cdp` workers share your one cleared Chrome (one tab each). `--browser` gives each worker its own profile (`browser-profile-w1…`), started as a copy of the cleared one; the first time, you may have to clear the human check in a window.
- Each agency writes `out/reports/<slug>.json` with `saved`, `alreadyHad`, `mismatched`, `duplicatesElsewhere`, `problem`, and `complete`.

### Repairing listings an earlier run filed under the wrong agency
```bash
python -m brk.cli audit            # counts listings whose page names a different agency than their folder (changes nothing)
python -m brk.cli audit --fix      # moves them to the agency they belong to, or to out/quarantine/ when that agency was not collected
python -m brk.cli listings --all   # fill in what is still missing
bun scripts/import-scraped.ts listings --dry-run
bun scripts/import-scraped.ts listings --remove-misfiled   # also deletes copies that were wrongly attached to the folder's agency
```
The importer applies the same rule on its own: a listing goes to the agency its page names (another imported agency gets it, an unknown one is skipped), and a listing whose page names nobody is skipped unless `--allow-unverified`.

## Rules built in
- Uses request pacing, retries with back-off on 429/5xx, and caches fetched pages.
- Imported agencies keep a placeholder phone and email (`HODII_IMPORT_PHONE`, `HODII_IMPORT_EMAIL`) only so the record is valid; they are flagged `placeholder` and Hodii never shows or uses them. A profile shows "No phone listed" until the real agency adds its own details.
- Photos are linked, not copied. Width, height and bytes are read from the first bytes of each photo.
- Imported agencies and listings keep their origin (`importSources` collection, `source.externalId`), so re-runs update in place and never duplicate.

## Tests
`python -m pytest` runs the parsers against saved pages in `tests/fixtures/` (the site's map key is removed from them), plus the crawl end to end with a fake site. `npx vitest run src/test/agency-import.test.ts` covers the mapping.

## Running it from an Android phone (auto-upload)

The phone uploads each agency to Hodii as soon as it is collected. Run `python -m brk.cli phone` (no `--browser`): it uses plain HTTP, fetches sequentially, and uploads as it goes. If the site refuses the HTTP request with 401/403, the scraper stops; it does not bypass that refusal. Browser mode requires a supported Chromium environment and is not supported on Android/Termux. It never connects to the database; it only talks to `POST /api/import`, which needs a secret token.

1. On the site's server set `HODII_IMPORT_TOKEN` to a long random value (16+ characters). Without it the endpoint stays closed.
2. Install **Termux** from F-Droid, open it, then: `pkg install git`, clone the repo, `cd hodii/scraper`, run `sh termux-setup.sh`.
3. `nano .env` and set `HODII_SEND_URL=https://<your site>/api/import` and `HODII_SEND_TOKEN=<the same token>`.
4. `termux-wake-lock` (keeps it running with the screen off), then `python -m brk.cli phone` (or `python -m brk.cli phone --limit 5`, `--only <agency-slug>`, `--no-photos` to use less data). Do not add `--browser` in Termux; Playwright's downloaded Chromium does not run there. If Node is on your path, Playwright can now find it automatically; that does not make Android Chromium supported.

Stopping or losing signal loses nothing: run it again and it skips saved pages and files already sent (`out/sent.jsonl`). `python -m brk.cli send` uploads whatever is already saved in `out/`.

## No duplicate listings

- One property per portal listing id (database unique index), whichever machine scraped it.
- Before a new listing is saved, both the desktop importer and the phone upload compare it with the agency's existing properties: same agency, sale/rent, price and at least half the photos in common means it is the same property, so it is not added again. Such listings are remembered in `importSkips`.
- From the phone: `python -m brk.cli dedupe` (report only), then `python -m brk.cli dedupe --apply`.
- From a computer: `bun scripts/dedupe-properties.ts` (report only, writes `dedupe-report.json`), then `bun scripts/dedupe-properties.ts --apply`. Removed copies are first saved in `duplicateBackups`, and their source ids go to `importSkips` so they never come back.

### First-party Hodi testing

Requests to `buyrentkenya.co.ke` and its subdomains are treated as first-party integration
and smoke tests: the scraper does not consult that host's `robots.txt`, and
401/403 or challenge-like responses are returned to the test pipeline instead of
triggering the external-site access-denied / human-wait flow. This exception is
strictly hostname-scoped; all other hosts retain the normal safeguards.
