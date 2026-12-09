"""Parsers for BuyRentKenya pages. Pure functions: HTML text in, plain dicts out. No network, no database.

Every parser keeps what the page says (strings and numbers as shown) and leaves mapping to Hodii's schema to the importer
(`scripts/import-scraped.ts`), so a change in Hodii's schema never needs a change here.
"""
from __future__ import annotations

import html as _html
import json
import re
from urllib.parse import parse_qs, urljoin, urlparse

from bs4 import BeautifulSoup, Tag

BASE = "https://www.buyrentkenya.com"


def soup(text: str) -> BeautifulSoup:
    return BeautifulSoup(text, "lxml")


def sq(s: str | None) -> str:
    return re.sub(r"\s+", " ", (s or "").replace("‎", "")).strip()


def num(s: str | None) -> float | None:
    """'KSh 24,000,000' -> 24000000.0 ; '4,500 sqft' -> 4500.0 ; None when there is no number."""
    m = re.search(r"-?\d[\d,]*(?:\.\d+)?", s or "")
    return float(m.group(0).replace(",", "")) if m else None


def whole(s: str | None) -> int | None:
    n = num(s)
    return int(n) if n is not None else None


def absolute(url: str | None) -> str | None:
    return urljoin(BASE, url) if url else None


def _blob(attr: str, opener: str) -> str | None:
    """The argument list of an Alpine call such as carousel({...}) or neighborhoodMap(...), HTML entities decoded."""
    s = _html.unescape(attr)
    i = s.find(opener)
    return s[i + len(opener):] if i >= 0 else None


def _json_after(text: str, start: str, open_ch: str, close_ch: str) -> object | None:
    """Decode the first balanced JSON value that starts at `start` + `open_ch`."""
    i = text.find(start)
    if i < 0:
        return None
    j = text.find(open_ch, i)
    if j < 0:
        return None
    depth, in_str, esc = 0, False, False
    for k in range(j, len(text)):
        c = text[k]
        if in_str:
            if esc:
                esc = False
            elif c == "\\":
                esc = True
            elif c == '"':
                in_str = False
            continue
        if c == '"':
            in_str = True
        elif c == open_ch:
            depth += 1
        elif c == close_ch:
            depth -= 1
            if depth == 0:
                try:
                    return json.loads(text[j:k + 1])
                except ValueError:
                    return None
    return None


def last_id(url: str | None) -> str | None:
    m = re.search(r"-(\d+)/?$", urlparse(url or "").path)
    return m.group(1) if m else None


# ───────────────────────────── agency directory ─────────────────────────────

def parse_directory(text: str) -> dict:
    """/estate-agents?page=N  ->  {total, page_from, page_to, max_page, agencies: [...]}"""
    s = soup(text)
    out: dict = {"total": None, "from": None, "to": None, "max_page": 1, "agencies": []}
    m = re.search(r"(\d[\d,]*)\s*[–-]\s*(\d[\d,]*)\s+of\s+(\d[\d,]*)\s+agenc", s.get_text(" "))
    if m:
        out["from"], out["to"], out["total"] = (int(g.replace(",", "")) for g in m.groups())
    pages = [int(q["page"][0]) for a in s.find_all("a", href=True) if "/estate-agents" in a["href"] and (q := parse_qs(urlparse(a["href"]).query)).get("page")]
    out["max_page"] = max(pages + [1])
    for h2 in s.select("#directory-results h2"):
        card = h2.find_parent("div", class_=re.compile("rounded-lg"))
        if not card:
            continue
        link = card.find("a", href=re.compile(r"^/estate-agent/"))
        if not link:
            continue
        img = card.find("img")
        count = re.search(r"(\d[\d,]*)\s+listing", card.get_text(" "))
        areas = card.find(string=re.compile("Service areas"))
        out["agencies"].append({
            "name": sq(h2.get_text()),
            "slug": link["href"].rstrip("/").rsplit("/", 1)[-1],
            "url": absolute(link["href"]),
            "logoThumbUrl": img["src"] if img and img.get("src") else None,
            "listingCount": int(count.group(1).replace(",", "")) if count else None,
            "serviceAreasPreview": sq(areas.parent.parent.get_text(" ").replace("Service areas:", "")) if areas else None,
            "featured": bool(card.find(string=re.compile(r"^\s*Featured\s*$"))),
        })
    return out


# ───────────────────────────── agency profile ─────────────────────────────

_TYPE_LABELS = {"Houses", "Apartments", "Commercial Property", "Land", "Offices", "Townhouses", "Villas", "Bungalows", "Maisonettes", "Warehouses"}


def parse_agency(text: str, url: str | None = None) -> dict:
    """/estate-agent/<slug>  ->  everything the public profile shows."""
    s = soup(text)
    h1 = s.find("h1")
    out: dict = {"name": sq(h1.get_text()) if h1 else None, "url": url}
    box = h1.find_parent("div", class_=re.compile("min-w-0")) if h1 else None
    kind = box.find("p") if box else None
    out["tagline"] = sq(kind.get_text()) if kind else None                      # "Real Estate Agency in Lavington"
    m = re.match(r"(.+?) in (.+)$", out["tagline"] or "")
    out["agencyType"], out["areaName"] = (m.group(1), m.group(2)) if m else (out["tagline"], None)
    pin = box.find_all("p")[1] if box and len(box.find_all("p")) > 1 else None
    out["addressLine"] = sq(pin.get_text()) if pin else None                    # as shown beside the pin, e.g. a P.O. Box number
    logo = h1.find_parent("div", class_="flex-col") if h1 else None
    img = (box.find_parent("div").find("img") if box else None)
    out["logoUrl"] = img["src"] if img and img.get("src") else None

    crumbs = [(sq(a.get_text()), a["href"]) for a in s.select("nav[aria-label=Breadcrumb] a")]
    last = [c for c in crumbs if c[1].startswith("/estate-agents/")]
    if last:
        parts = last[-1][1].strip("/").split("/")                               # estate-agents / nairobi / lavington
        out["countySlug"] = parts[1] if len(parts) > 1 else None
        out["areaSlug"] = parts[2] if len(parts) > 2 else None
        out["areaName"] = out["areaName"] or last[-1][0]

    for sec in s.find_all("h2"):
        title = sq(sec.get_text())
        if title.startswith("About "):
            p = sec.parent.find("p", class_=re.compile("whitespace-pre-line"))
            out["about"] = sq_keep_lines(p.get_text()) if p else None
            sa = sec.parent.find(string=re.compile("Service areas"))
            out["serviceAreas"] = [x.strip() for x in sa.parent.parent.get_text().replace("Service areas:", "").split(",") if x.strip()] if sa else []
    strip = h1.find_parent("div", class_="flex-1") if h1 else None
    strip = strip.find("div", class_=re.compile("grid-cols-3")) if strip else None
    for label, key in (("Listings", "listingCount"), ("For Sale", "forSaleCount"), ("For Rent", "forRentCount")):
        out[key] = None
    if strip:
        for sp in strip.find_all("span", class_="min-w-0"):
            n, lab = sp.find("strong"), sq(sp.get_text())
            if n:
                for label, key in (("Listings", "listingCount"), ("For Sale", "forSaleCount"), ("For Rent", "forRentCount")):
                    if lab.endswith(label):
                        out[key] = whole(n.get_text())

    st = s.find("h2", string=re.compile("Listing statistics"))
    if st:
        sec = st.parent
        out["statisticsText"] = sq(sec.find("p").get_text(" ")) if sec.find("p") else None
        prices = [whole(x) for x in re.findall(r"KSh\s*[\d,]+", out["statisticsText"] or "")]
        out["salePriceRangeKes"] = prices[0:2] if len(prices) >= 2 else None
        out["rentPriceRangeKes"] = prices[2:4] if len(prices) >= 4 else None
        out["propertyTypesText"] = (re.search(r"across (.+?)\.", out["statisticsText"] or "") or [None, None])[1]
        mix = []
        for card in sec.select("div.overflow-hidden.rounded-card"):
            h3 = card.find("h3")
            if h3 and sq(h3.get_text()) in _TYPE_LABELS:
                mix.append({"category": sq(h3.get_text()), **_mix(sq(card.get_text(" ")))})
        out["listingMix"] = mix

    mp = re.search(r"neighborhoodMap\(\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)", _html.unescape(text))
    out["point"] = {"lat": float(mp.group(1)), "lng": float(mp.group(2))} if mp else None
    a = next((x for x in s.find_all("a", href=True) if "agencySlug=" in x["href"]), None)
    q = parse_qs(urlparse(a["href"]).query) if a else {}
    out["searchSlug"] = (q.get("agencySlug") or [None])[0]
    en = s.find("form", attrs={"hx-post": re.compile(r"/estate-agent/[^/]+/enquiry")})
    out["slug"] = re.search(r"/estate-agent/([^/]+)/", en["hx-post"]).group(1) if en else out["searchSlug"]
    ids = re.search(r"AGY_([0-9a-f-]{36})", _html.unescape(text))
    out["sourceAgencyId"] = ids.group(1) if ids else None
    out["phoneBehindReveal"] = bool(s.find(attrs={"x-data": re.compile("agencyPhoneReveal")}))
    return out


def _mix(text: str) -> dict:
    """'Houses Sale 17% 17 Houses 7 Townhouses Rental 83% 82 Houses' -> {sale: {share: 17, items: {...}}, rental: {...}}"""
    out: dict = {}
    for key, label in (("sale", "Sale"), ("rental", "Rental")):
        m = re.search(label + r"\s+(\d+)%\s+(.*?)(?=\s+(?:Sale|Rental)\s+\d+%|$)", text)
        if m:
            out[key] = {"share": int(m.group(1)), "items": {name.strip(): int(n) for n, name in re.findall(r"(\d+)\s+([A-Za-z][A-Za-z ]*?)(?=\s+\d+\s|$)", m.group(2))}}
    return out


def rich_text(el: Tag) -> str:
    """Text of an HTML block with its line breaks kept (<br> and block ends become newlines), blank runs squeezed to one empty line."""
    el = BeautifulSoup(str(el), "lxml")
    for br in el.find_all("br"):
        br.replace_with("\n")
    for blk in el.find_all(["p", "div", "li"]):
        blk.append("\n")
    lines = [sq(l) for l in el.get_text().replace("\r", "").split("\n")]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()


def sq_keep_lines(s: str) -> str:
    return "\n".join(sq(l) for l in (s or "").replace("\r", "").split("\n")).strip()


# ───────────────────────────── agency listings (search) ─────────────────────────────

def parse_search(text: str) -> dict:
    """/search?agencySlug=<slug>&page=N  ->  {total, from, to, page_size, max_page, cards: [...]}"""
    s = soup(text)
    flat = sq(s.get_text(" "))
    out: dict = {"total": None, "from": None, "to": None, "max_page": 1, "cards": []}
    m = re.search(r"(\d[\d,]*)\s*[–-]\s*(\d[\d,]*)\s+of\s+(\d[\d,]*)\s+propert", flat)
    if m:
        out["from"], out["to"], out["total"] = (int(g.replace(",", "")) for g in m.groups())
        out["page_size"] = out["to"] - out["from"] + 1
    pages = [int(q["page"][0]) for a in s.find_all("a", href=True) if "/search" in a["href"] and (q := parse_qs(urlparse(a["href"]).query)).get("page")]
    out["max_page"] = max(pages + [1])
    for art in s.find_all("article", attrs={"data-property-id": True}):
        links = [a["href"] for a in art.find_all("a", href=re.compile(r"^/listings/"))]
        if not links:
            continue
        url = links[0]
        txt = sq(art.get_text(" "))
        imgs = _carousel_items(art)
        agent = art.select_one("a.ml-auto")
        price = re.search(r"(?:KSh|USD|\$)\s?[\d,]+(?:\.\d+)?(?:\s*/\s*\w+|\s+per\s+\w+)?", txt)
        out["cards"].append({
            "sourcePropertyId": art["data-property-id"],
            "url": absolute(url),
            "listingNumber": last_id(url),
            "agentName": sq(agent.get_text()) if agent else None,
            "isNew": bool(re.search(r"\bNew\b", txt[:120])),
            "priceText": price.group(0) if price else None,
            "text": txt,
            "images": imgs,
        })
    return out


def _carousel_items(root: Tag) -> list[dict]:
    el = root.find(attrs={"x-data": re.compile("carousel")})
    blob = _blob(el["x-data"], "carousel(") if el else None
    items = _json_after(blob, "items", "[", "]") if blob else None
    return [i for i in (items or []) if isinstance(i, dict) and i.get("DesktopUrl")]


# ───────────────────────────── listing detail ─────────────────────────────

_DETAIL_LABELS = {
    "bedrooms": "bedrooms", "bathrooms": "bathrooms", "bedroom": "bedrooms", "bathroom": "bathrooms",
}


def parse_listing(text: str, url: str | None = None) -> dict:
    """/listings/<slug>-<id>  ->  every fact the detail page carries."""
    s = soup(text)
    raw = _html.unescape(text)
    out: dict = {"url": url, "listingNumber": last_id(url)}
    h1 = s.find("h1")
    out["title"] = sq(h1.get_text()) if h1 else None
    price = h1.find_parent("div").find("span", class_=re.compile("text-primary")) if h1 else None
    out["priceText"] = sq(price.get_text()) if price else None

    crumbs = [sq(a.get_text()) for a in s.select("nav[aria-label=Breadcrumb] a")]
    out["breadcrumb"] = [c for c in crumbs if c]

    info = s.find(string=re.compile(r"·\s*(For Sale|For Rent|To Let|Short Stay)", re.I))
    if info:
        kind, _, offer = [sq(x) for x in info.partition("·")]
        out["propertyTypeText"], out["offerText"] = kind, offer
        facts = info.find_parent("div", class_=re.compile("flex-wrap"))
        loc = facts.find("span", class_="line-clamp-1") if facts else None
        out["locationText"] = sq(loc.get_text()) if loc else None
        counts, fact_list = {}, []
        for d in (facts.find_all("div", class_=re.compile("items-center")) if facts else []):
            n, lab = d.find("span", class_="font-medium"), d.find("span", class_="text-sm")
            if n and lab:
                counts[sq(lab.get_text()).lower()] = sq(n.get_text())
                fact_list.append({"label": sq(lab.get_text()), "value": sq(n.get_text())})
        out["factList"] = fact_list
        out["facts"] = counts                                                   # e.g. {"bedrooms": "3", "bathrooms": "2", "size": ...}
    desc = s.find("div", id="listing-description-panel")
    d = desc.find("div", class_=re.compile("whitespace-pre-line")) if desc else None
    out["description"] = sq_keep_lines(d.get_text()) if d else None

    am: dict[str, list[str]] = {}
    for h2 in s.find_all("h2", string=re.compile(r"^\s*Amenities\s*$")):
        for h3 in h2.parent.find_all("h3"):
            am[sq(h3.get_text())] = [sq(x.get_text()) for x in h3.find_next_sibling("div").find_all("span", class_="text-sm")] if h3.find_next_sibling("div") else []
    out["amenities"] = am

    sur = s.find("h2", string=re.compile(r"^\s*Surrounding Areas\s*$"))
    out["surroundingAreas"] = [{"text": sq(a.get_text()), "href": a.get("href")} for a in (sur.parent.find_all("a") if sur else [])]
    pr = h1.find_parent("div").find_parent("div") if h1 else None
    out["priceNote"] = next((sq(x) for x in (pr.find_all(string=re.compile(r"per (month|night|day|week|year|acre|sqm|sq)|/\s*(month|mo|night)", re.I)) if pr else [])), None)

    nm = re.search(r"neighborhoodMap\(\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)", raw)
    out["point"] = {"lat": float(nm.group(1)), "lng": float(nm.group(2))} if nm else None
    out["pointIsApproximate"] = "Approximate area" in raw
    pois = _json_after(raw[raw.find("neighborhoodMap"):], "[", "[", "]") if nm else None
    out["nearby"] = [{"id": p.get("id"), "name": p.get("name"), "category": p.get("category"), "lat": p.get("lat"), "lng": p.get("lng"), "distanceKm": p.get("distance")} for p in (pois or []) if isinstance(p, dict)]

    gal = s.find(attrs={"x-data": re.compile(r"carousel\(\{\s*items:\s*\[\s*\"")})
    blob = _blob(gal["x-data"], "carousel(") if gal else None
    full = _json_after(blob, "items", "[", "]") if blob else None
    thumbs = _json_after(blob, "thumbs", "[", "]") if blob else None
    out["images"] = [{"url": u, "thumbUrl": (thumbs or [None] * len(full))[i] if thumbs and i < len(thumbs) else None, "position": i} for i, u in enumerate(full or []) if isinstance(u, str)]

    ana = re.search(r'data-lead-analytics="([^"]+)"', text)
    if ana:
        try:
            item = json.loads(_html.unescape(ana.group(1)))["analytics"]["item"]
            out["analytics"] = {
                "listingNumber": item.get("listing_number"), "offerType": item.get("offer_type"), "propertyType": item.get("property_type"),
                "prominence": item.get("listing_prominence"), "agencyId": (item.get("affiliation") or "").replace("AGY_", "") or None, "price": item.get("price"),
            }
        except (ValueError, KeyError):
            pass
    beacon = re.search(r'"type":"listing","id":"([0-9a-f-]{36})","viewType":"DetailView"', raw)
    out["sourcePropertyId"] = beacon.group(1) if beacon else None

    ag = s.find(attrs={"x-data": re.compile("leadButtons")})
    if ag:
        a = ag.find("a", href=re.compile(r"^/estate-agent/"))
        out["agencySlug"] = a["href"].rstrip("/").rsplit("/", 1)[-1] if a else None
        out["agencyName"] = sq(a.get_text()) if a else None
        ref = ag.find(string=re.compile("Listing ref"))
        out["referenceCode"] = sq(ref.find_next("span").get_text()) if ref else None
        h3 = ag.find("h3")
        out["agentName"] = sq(h3.get_text()) if h3 else None
        role = h3.find_next("p") if h3 else None
        out["agentRole"] = sq(role.get_text()) if role else None
    return out


# ───────────────────────────── development (project) detail ─────────────────────────────

def parse_development(text: str, url: str | None = None) -> dict:
    """/project/<slug>  ->  a new development with its unit types, photos and location."""
    s = soup(text)
    raw = _html.unescape(text)
    out: dict = {"url": url}
    h1 = s.find("h1")
    out["title"] = sq(h1.get_text()) if h1 else None
    loc = h1.find_parent("div").find("span", class_="line-clamp-1") if h1 else None
    out["locationText"] = sq(loc.get_text()) if loc else None
    flat = sq(s.get_text(" "))
    m = re.search(r"From\s+(?:KSh|KES)\s*[\d,]+", flat)
    out["fromPriceText"] = m.group(0) if m else None
    m = re.search(r"Delivery\s+(.+?)\s+Units", flat)
    out["deliveryText"] = m.group(1).strip() if m else None
    m = re.search(r"Units\s+(\d[\d,]*)\s+units?", flat)
    out["totalUnits"] = whole(m.group(1)) if m else None
    about = s.find("h2", string=re.compile("About this development"))
    d = about.parent.find("div", id="project-description-panel") if about else None
    out["description"] = rich_text(d) if d else None

    units = []
    h2 = s.find("h2", string=re.compile(r"^\s*Unit types\s*$"))
    for card in (h2.parent.select("div.overflow-hidden.rounded-lg") if h2 else []):
        label = card.find("span", class_=re.compile("font-medium"))
        dl = {sq(dt.get_text()).lower(): sq(dd.get_text()) for dt, dd in zip(card.find_all("dt"), card.find_all("dd"))}
        links = [a["href"] for a in card.find_all("a", href=re.compile(r"^/listings/"))]
        units.append({"label": sq(label.get_text()) if label else None, "available": whole(dl.get("available")), "sizeText": dl.get("size"), "priceText": dl.get("price"), "listingUrls": [absolute(x) for x in dict.fromkeys(links)]})
    out["unitTypes"] = units

    nm = re.search(r"neighborhoodMap\(\s*(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)", raw)
    out["point"] = {"lat": float(nm.group(1)), "lng": float(nm.group(2))} if nm else None
    gal = s.find(attrs={"x-data": re.compile(r"^carousel\(")})
    blob = _blob(gal["x-data"], "carousel(") if gal else None
    large = _json_after(blob, "items", "[", "]") if blob else None
    hi = _json_after(blob, "hiDpi", "[", "]") if blob else None
    out["images"] = [{"url": (hi[i] if hi and i < len(hi) else u), "largeUrl": u, "position": i} for i, u in enumerate(large or []) if isinstance(u, str)]
    pl = s.find(attrs={"x-data": re.compile("projectLeadButtons")})
    if pl:
        v = _html.unescape(pl["x-data"])
        ids = re.search(r"projectLeadButtons\('([0-9a-f-]{36})'", v)
        out["sourceProjectId"] = ids.group(1) if ids else None
        ag = re.search(r"AGY_([0-9a-f-]{36})", v)
        out["sourceAgencyId"] = ag.group(1) if ag else None
    return out


def parse_project_links(text: str) -> list[str]:
    """Every development link on a /projects list page, in page order, without repeats. The site's own address for one is /project/<slug> (singular); /projects/<slug> is read too."""
    seen: dict[str, None] = {}
    for a in soup(text).find_all("a", href=True):
        m = re.match(r"^(?:https?://(?:www\.)?buyrentkenya\.com)?/projects?/([a-z0-9][a-z0-9-]*)/?(?:[?#].*)?$", a["href"].strip(), re.I)
        if m and m.group(1).lower() not in {"page"}:
            seen.setdefault(f"{BASE}/project/{m.group(1).lower()}", None)
    return list(seen)
