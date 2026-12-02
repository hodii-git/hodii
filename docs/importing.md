# Writing listings straight into MongoDB (scrapers and importers)

An importer writes to the `properties` collection directly. The site needs no other call: listings appear on search, the home page, saved-search alerts and price-drop notices on their own (see "What happens next").

## One-time setup
- Create an agency per source (for example "Hodii Imports – Source A") through the app, or insert it into `agencies`. Keep its `_id`, `slug` and the id of one `users` owner.
- Every document must follow `properties` in `mongodb/schema.json` (generated from `src/lib/mongodb/property-schemas.ts`). Apply the validators with `scripts/apply-mongodb-schema.ts` so MongoDB rejects bad documents instead of the site showing them.

## Who owns imported agencies
Agencies the scraper imports have no owner. The site gives them one by itself: the admin owns every imported agency until the real agency claims it.
- The owner is a normal site account made from the first admin's email, username and password hash (the same sign-in as the admin console). It is created the first time it is needed.
- **Automatic:** the hourly `/api/cron/promotions` run gives the admin ownership of any imported agency that has no active owner. It never touches an agency that already has one.
- **By hand:** Admin, Agencies tab, "Make admin the owner". Use it right after an import if you don't want to wait for the hour.
- **Handing over:** sign in on the main site as the admin, open the agency's Team page and invite the real owner by email as an owner. When they sign up or sign in, the invitation attaches. Then the admin can leave the team.
- An agency counts as imported when `importSources` has a record for it, or its contact is still flagged `placeholder`.
- The importer script needs no change: it writes agencies directly and the sweep does the rest. (Code: `src/lib/agency-owner.server.ts`, `src/lib/import/owner.ts`.)

## What a listing needs
- `_id`: a UUID string. `schemaVersion: 1`. `slug` (unique, lowercase, ends with a short id) and `referenceCode` (unique).
- `agencyId`, `agentId` (a member user id or null), `listingType`, `category`, `propertyType`, `title`, `description`, `price: { amount, currency, period }` and `price.amountKes` (the KES value used for sorting and filtering).
- `location`: `countyCode`, `county`, `areaSlug`, `areaName`, optional `subCounty`, and `point` as GeoJSON `{ type: "Point", coordinates: [lng, lat] }`.
- `images`: at least one `{ url, width, height, bytes, alt, position }`. **Linked images are fine**: use the source's URL as is. Width, height and bytes are required, so measure them while scraping.
- `status`: `"published"` to go live at once, or `"pending_review"` to wait for staff in the admin Moderation tab. When publishing also set `publishedAt`, `lastConfirmedAt`, `expiresAt` (90 days on) and `verified: { isVerified, verifiedAt }` to match the agency.
- `source: { kind, externalId, url }` so you can update and de-duplicate. Update an existing listing in place by `source.externalId`; set `updatedAt` on every change.

## Rules worth knowing
- The same index rejects a repeated `slug` or `referenceCode`.
- When the price changes, push the old value into `priceHistory` and set the new `price`. People who saved the listing are told about drops.
- To take a listing down, set `status` to `"closed"` (or `"expired"`) and `updatedAt`.
- An agency that later takes over an imported listing can keep, reorder and remove linked photos, but can only add new photos by uploading.

## What happens next (nothing for you to call)
- **Live site:** every visitor's page asks a cheap public "has anything changed?" question every 15 seconds, using the newest `updatedAt` among your listings. A change reloads the visible lists.
- **Saved searches:** each person's bell checks, at most every 5 minutes, for listings with `publishedAt` after their last alert that match each saved search, and notifies them.
- **Price drops:** the same check compares `price.amount` with the price the person saw when they saved the listing.
