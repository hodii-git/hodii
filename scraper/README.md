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
python -m brk.cli status                   # what has been collected
cd .. && bun scripts/import-scraped.ts agencies --dry-run     # check mapping without a database
```
Runs resume where they stopped (pages are cached under `out/cache`; saved records are skipped unless `--refresh`). Each agency writes `out/reports/<slug>.json`, comparing the number of listings found with the number the site announces.

## Rules built in
- Identifies itself (`HodiiImporter/1.0`), obeys robots.txt, waits 1.5s+ between requests, backs off on 429/5xx.
- Never touches the site's click-to-reveal phone numbers or enquiry forms. Imported agencies carry Hodii's own contact (`HODII_IMPORT_PHONE`, `HODII_IMPORT_EMAIL`) until the real agency claims them.
- Photos are linked, not copied. Width, height and bytes are read from the first bytes of each photo.
- Imported agencies and listings keep their origin (`importSources` collection, `source.externalId`), so re-runs update in place and never duplicate.

## Tests
`python -m pytest` runs the parsers against saved pages in `tests/fixtures/` (the site's map key is removed from them), plus the crawl end to end with a fake site. `npx vitest run src/test/agency-import.test.ts` covers the mapping.
