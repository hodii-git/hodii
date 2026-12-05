import type { Db } from "mongodb";
import { COUNTY_LIST } from "./mongodb/kenya";
import { closest, norm, type Named } from "./fuzzy";
import { liveFilter } from "./listing-search";
import { GAZETTEER } from "./gazetteer";

// Server-only. Finds the place a person means: counties, areas and estates that already have listings, then map data (Photon, built on OpenStreetMap).

export type PlaceHit = { id: string; label: string; detail: string; kind: "county" | "area" | "place"; countyCode?: number; areaSlug?: string; lat?: number; lng?: number; /** What the map says it is (mall, university, hospital, residential…). Used to prefer well-known places. */ type?: string };

type Area = { name: string; countyCode: number | null; county: string; areaSlug: string };
let cache: { at: number; areas: Area[] } | null = null;
export const forgetAreas = () => { cache = null; };
/** Areas that have a live listing. Cached for ten minutes: place suggestions run on every few keystrokes. */
export async function knownAreas(db: Db): Promise<Area[]> {
  if (cache && Date.now() - cache.at < 600_000) return cache.areas;
  const rows = await db.collection("properties").aggregate([
    { $match: { ...liveFilter(new Date()), "location.areaSlug": { $type: "string" } } },
    { $group: { _id: { c: "$location.countySlug", a: "$location.areaSlug" }, name: { $first: "$location.areaName" }, county: { $first: "$location.county" }, code: { $first: "$location.countyCode" } } },
    { $limit: 3000 },
  ]).toArray();
  const areas = rows.map((r) => ({ name: String(r["name"] ?? ""), county: String(r["county"] ?? ""), countyCode: typeof r["code"] === "number" ? r["code"] : null, areaSlug: String(r["_id"].a) })).filter((a) => a.name);
  cache = { at: Date.now(), areas };
  return areas;
}

type Photon = { features?: { geometry?: { coordinates?: [number, number] }; properties?: { name?: string; street?: string; district?: string; locality?: string; city?: string; county?: string; state?: string; osm_value?: string; countrycode?: string } }[] };

/** Map search limited to Kenya. Any failure just means no map suggestions. */
export async function mapPlaces(q: string, limit = 6, bias?: { lat: number; lng: number }): Promise<PlaceHit[]> {
  try {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=${limit + 4}&lang=en&bbox=33.8,-4.9,42.0,5.2${bias ? `&lat=${bias.lat}&lon=${bias.lng}` : ""}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(2500), headers: { "user-agent": "Hodii/1.0 (place suggestions)" } });
    if (!res.ok) return [];
    const j = (await res.json()) as Photon;
    const seen = new Set<string>();
    const out: PlaceHit[] = [];
    for (const f of j.features ?? []) {
      const p = f.properties ?? {}, c = f.geometry?.coordinates;
      if (!p.name || !c || (p.countrycode && p.countrycode !== "KE")) continue;
      const detail = [p.district ?? p.locality, p.city ?? p.county, p.state].filter((x, i, a) => x && a.indexOf(x) === i && x !== p.name).slice(0, 2).join(", ");
      const key = norm(`${p.name} ${detail}`);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ id: `m:${c[1]},${c[0]}:${p.name}`, label: p.name, detail: detail || "Kenya", kind: "place", lat: c[1], lng: c[0], ...(p.osm_value ? { type: p.osm_value } : {}) });
      if (out.length >= limit) break;
    }
    return out;
  } catch { return []; }
}

const countyNames: Named<number>[] = COUNTY_LIST.map((c) => ({ name: c.name, item: c.code }));

/** Suggestions for a place being typed: counties first, then areas with listings, then map places. */
export async function suggestPlaces(db: Db | null, text: string): Promise<PlaceHit[]> {
  const t = norm(text);
  if (t.length < 2) return [];
  const hits: PlaceHit[] = [];
  for (const c of COUNTY_LIST) if (norm(c.name).startsWith(t)) hits.push({ id: `c:${c.code}`, label: c.name, detail: "County", kind: "county", countyCode: c.code });
  if (db) {
    try {
      const areas = await knownAreas(db);
      for (const a of areas) if (norm(a.name).startsWith(t) || norm(a.name).split(" ").some((w) => w.startsWith(t) && t.length >= 3)) hits.push({ id: `a:${a.areaSlug}:${a.countyCode}`, label: a.name, detail: `${a.county} · has listings`, kind: "area", ...(a.countyCode ? { countyCode: a.countyCode } : {}), areaSlug: a.areaSlug });
    } catch { /* no database: map suggestions still work */ }
  }
  if (hits.length < 8 && t.length >= 3) hits.push(...(await mapPlaces(text, 8 - hits.length)));
  // Nothing typed correctly? Offer the closest county or area by spelling.
  if (!hits.length) {
    const m = closest(text, countyNames);
    if (m) hits.push({ id: `c:${m.item}`, label: m.name, detail: "County · did you mean", kind: "county", countyCode: m.item });
  }
  return hits.slice(0, 8);
}

/** Reads a place word the language rules could not place: a county by spelling, a known area, or a spot on the map. */
export async function resolvePlace(db: Db | null, phrase: string): Promise<{ note: string; countyCodes?: number[]; q?: string; areaSlug?: string; circle?: { lat: number; lng: number; radiusM: number } } | null> {
  const words = norm(phrase).split(" ").filter((x) => x.length > 1);
  if (!words.length) return null;
  // Try the longest runs of words first, so "south b" beats "south", and stray words ("said", "make it") are ignored.
  const runs: string[] = [];
  for (let n = Math.min(3, words.length); n >= 1; n--) for (let i = 0; i + n <= words.length; i++) runs.push(words.slice(i, i + n).join(" "));
  let areas: Area[] = [];
  if (db) { try { areas = await knownAreas(db); } catch { /* use the built-in list */ } }
  const areaList = areas.map((x) => ({ name: x.name, item: x }));
  const gazList = GAZETTEER.map((g) => ({ name: g.name, item: g }));
  type Out = { note: string; countyCodes?: number[]; q?: string; areaSlug?: string };
  let best: { score: number; out: Out } | null = null;
  const offer = (score: number, out: Out) => { if (!best || score > best.score) best = { score, out }; };
  for (const w of runs) {
    if (w.length < 3) continue;
    const len = w.split(" ").length;
    const county = closest(w, countyNames);
    const gz = closest(w, gazList);
    const ar = areaList.length ? closest(w, areaList) : null;
    if (county?.exact) offer(100 + len, { note: `${county.name} county`, countyCodes: [county.item] });
    if (gz?.exact) offer(100 + len, { note: `${gz.name}, ${COUNTY_LIST.find((c) => c.code === gz.item.code)?.name ?? ""}`.replace(/, $/, ""), countyCodes: [gz.item.code], q: gz.name });
    if (ar?.exact) offer(100.5 + len, { note: ar.name, q: ar.name, areaSlug: ar.item.areaSlug, ...(ar.item.countyCode ? { countyCodes: [ar.item.countyCode] } : {}) });
    if (gz && !gz.exact) offer(50 + len, { note: `read “${w}” as ${gz.name}`, countyCodes: [gz.item.code], q: gz.name });
    if (ar && !ar.exact) offer(45 + len, { note: `read “${w}” as ${ar.name}`, q: ar.name, areaSlug: ar.item.areaSlug, ...(ar.item.countyCode ? { countyCodes: [ar.item.countyCode] } : {}) });
    if (county && !county.exact) offer(40 + len, { note: `read “${w}” as ${county.name} county`, countyCodes: [county.item] });
  }
  if (best) return (best as { out: Out }).out;
  // Last resort: the map. Only real places that look like what was typed; never a business that happens to share a word.
  for (const w of runs.filter((r) => r.length >= 4).slice(0, 2)) {
    const hits = await mapPlaces(w, 4);
    const m = hits.find((h) => h.lat !== undefined && h.kind !== "county" && !/\b(bed|breakfast|hotel|lodge|guest|restaurant|hostel|apartments?|school|church|bar|club)\b/i.test(h.label) && closest(w, [{ name: h.label, item: h }]));
    if (m) return { note: `${m.label}${m.detail ? `, ${m.detail}` : ""} on the map`, q: m.label };
  }
  return null;
}

/* ─────────────── "Within 3 km of Sarit Centre": a place on the map and a distance ─────────────── */

/** Words that describe a place without naming it, so they are the first to go when a map search finds nothing. */
/** Places people mean when they name something: shopping centres, universities, hospitals, stadiums, stations. A "villas" or a street of the same name is rarely it. */
const PROMINENT = /^(?:mall|department_store|supermarket|marketplace|university|college|hospital|stadium|aerodrome|airport|station|bus_station|attraction|theme_park|zoo|museum|library|arena|sports_centre|townhall|government|embassy|hotel|school|place_of_worship)$/;
const NOT_THE_MAIN_ONE = /\b(?:city campus|town campus|nairobi campus|branch|annex|extension|cbd|town)\b/i;
/** Out of what the map found, the one the person most likely means: it holds every distinctive word asked for, is a well-known kind of place, and is not a side branch when they said "main". */
export function bestHit(name: string, hits: PlaceHit[]): PlaceHit | undefined {
  const want = norm(name).split(" ").filter((w) => w.length > 2 && !GENERIC_PLACE_WORDS.test(w));
  const saidMain = /\bmain\b/i.test(name);
  const score = (h: PlaceHit) => {
    const l = norm(h.label);
    return (want.length && want.every((w) => l.includes(w)) ? 100 : want.filter((w) => l.includes(w)).length * 10)
      + (h.type && PROMINENT.test(h.type) ? 30 : 0)
      + (saidMain && NOT_THE_MAIN_ONE.test(h.label) ? -60 : 0);
  };
  return [...hits].sort((a, b) => score(b) - score(a))[0];
}
const GENERIC_PLACE_WORDS = /^(?:main|campus|branch|building|head|office|town|the|premises|gate|area)$/i;

export type Geocoder = (q: string, limit: number, bias?: { lat: number; lng: number }) => Promise<PlaceHit[]>;
/** What the AI (or the plain reader) understood about a map search: the place, and how far, or whether to change the distance already set. */
export type NearAsk = { place?: string | undefined; radiusKm?: number | undefined; change?: "smaller" | "larger" | undefined; remove?: boolean | undefined };

export const NEAR_DEFAULT_M = 2000, NEAR_MIN_M = 500, NEAR_MAX_M = 50_000;
const clampM = (m: number) => Math.max(NEAR_MIN_M, Math.min(NEAR_MAX_M, Math.round(m / 100) * 100));

/**
 * Turns a map search into a circle. The place is found on the map by name (nothing about landmarks is built in), and the distance is
 * either said ("3 km"), changed from what is already set ("a bit closer", "wider"), or a sensible default when someone only says "near".
 */
export async function resolveNear(ask: NearAsk, current: { lat: number; lng: number; radiusM: number; label?: string | undefined } | undefined, geocode: Geocoder = mapPlaces):
  Promise<{ circle?: { lat: number; lng: number; radiusM: number; label?: string }; removed?: boolean; note: string } | null> {
  if (ask.remove) return { removed: true, note: "I took the distance filter off" };
  const base = current?.radiusM ?? NEAR_DEFAULT_M;
  let radiusM = ask.radiusKm !== undefined && ask.radiusKm > 0 ? clampM(ask.radiusKm * 1000) : ask.change === "smaller" ? clampM(base * 0.5) : ask.change === "larger" ? clampM(base * 2) : base;
  const name = ask.place?.trim();
  // No new place: the distance changes around the pin that is already there.
  if (!name) {
    if (!current) return null;
    return { circle: { lat: current.lat, lng: current.lng, radiusM, ...(current.label ? { label: current.label } : {}) }, note: `within ${radiusM >= 1000 ? `${radiusM / 1000} km` : `${radiusM} m`} of ${current.label ?? "your pin"}` };
  }
  const bias = current ? { lat: current.lat, lng: current.lng } : undefined;
  const found = async (q: string) => (await geocode(q, 5, bias)).filter((h) => h.lat !== undefined && h.lng !== undefined);
  let hits = await found(name);
  // Nothing for the full words ("Zetech main campus")? Drop the generic ones ("main", "campus", "branch") and look for the name itself.
  if (!hits.length) {
    const core = name.split(/\s+/).filter((w) => !GENERIC_PLACE_WORDS.test(w)).join(" ");
    if (core && core.toLowerCase() !== name.toLowerCase()) hits = await found(core);
  }
  // The most fitting result first: the one whose name holds every distinctive word asked for ("Garden City Mall"), else the map's own first pick.
  const want = norm(name).split(" ").filter((w) => w.length > 2 && !GENERIC_PLACE_WORDS.test(w));
  const hit = bestHit(name, hits);
  if (!hit) return { note: `I could not find “${name}” on the map` };
  const label = hit.label.slice(0, 80);
  return { circle: { lat: hit.lat!, lng: hit.lng!, radiusM, label }, note: `within ${radiusM >= 1000 ? `${radiusM / 1000} km` : `${radiusM} m`} of ${label}${hit.detail && hit.detail !== "Kenya" ? ` (${hit.detail})` : ""}` };
}

/** Several places in one request ("Kikuyu or Gigiri"): the ones that are estates with listings become area filters, county-only ones become counties. */
export async function resolvePlaces(db: Db | null, names: string[]): Promise<{ areaSlugs: string[]; countyCodes: number[]; notes: string[] }> {
  const areaSlugs: string[] = [], countyCodes: number[] = [], notes: string[] = [];
  for (const n of names.slice(0, 4)) {
    const hit = await resolvePlace(db, n).catch(() => null);
    if (hit?.areaSlug) { if (!areaSlugs.includes(hit.areaSlug)) areaSlugs.push(hit.areaSlug); }
    else if (hit?.countyCodes?.length) { for (const c of hit.countyCodes) if (!countyCodes.includes(c)) countyCodes.push(c); }
    else notes.push(`I could not find a place called “${n}”`);
  }
  // Area filters and county filters are both required at once, so when every place is an area only areas are kept; otherwise counties.
  return areaSlugs.length && !countyCodes.length ? { areaSlugs, countyCodes: [], notes } : countyCodes.length && !areaSlugs.length ? { areaSlugs: [], countyCodes, notes } : { areaSlugs, countyCodes: [], notes: [...notes, ...(countyCodes.length ? ["I kept the estates and left the county-wide places out"] : [])] };
}
