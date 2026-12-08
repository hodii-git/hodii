"""Whose listing is this? The site's search can hand back other agencies' listings (for instance when its agency filter is not understood),
so a listing is only saved under an agency when the listing page itself says it belongs there.

Two independent checks, strongest first:
  1. the agency id the page carries (the same id the agency profile carries);
  2. the agency slug the page links to, compared with the profile's slugs.
If the page offers neither, the listing is "unverified": it is saved but flagged, and the importer leaves it out unless told otherwise."""
from __future__ import annotations


def agency_context(rec: dict) -> dict:
    """What a worker needs to know about one agency (plain data, safe to send to another process)."""
    prof, card = rec.get("profile") or {}, rec.get("card") or {}
    slugs = [s for s in {prof.get("slug"), prof.get("searchSlug"), card.get("slug")} if s]
    expected = prof.get("listingCount")
    if expected is None:
        expected = card.get("listingCount")
    return {"slug": card["slug"], "name": prof.get("name") or card.get("name") or card["slug"], "id": prof.get("sourceAgencyId"), "slugs": sorted(slugs),
            "searchSlug": prof.get("searchSlug"), "expected": expected}


def verify_agency(ag: dict, detail: dict) -> tuple[str, dict]:
    """-> ("id" | "slug" | "unverified" | "mismatch", what the page said). Never guesses: a page that says another agency is a mismatch."""
    a = detail.get("analytics") or {}
    seen_id = a.get("agencyId") or detail.get("sourceAgencyId")
    seen_slug = detail.get("agencySlug")
    seen = {"agencyId": seen_id, "agencySlug": seen_slug, "agencyName": detail.get("agencyName")}
    if ag.get("id") and seen_id:
        return ("id" if str(seen_id).lower() == str(ag["id"]).lower() else "mismatch"), seen
    if seen_slug and ag.get("slugs"):
        return ("slug" if seen_slug in ag["slugs"] else "mismatch"), seen
    return "unverified", seen


def suspicious_total(total: int | None, expected: int | None) -> str | None:
    """The search says it holds far more listings than the agency's profile announces: the filter was probably ignored."""
    if total is None or expected is None:
        return None
    if total > expected * 1.25 + 5:
        return f"the search announces {total} listings but the agency profile says {expected}: the site probably ignored the agency filter"
    return None


class Breaker:
    """Stops an agency when its listing pages keep naming other agencies (a few early misses, or a steady share of them)."""
    def __init__(self, early: int = 3, share: float = 0.2, min_for_share: int = 5):
        self.checked = self.bad = 0
        self.early, self.share, self.min_for_share = early, share, min_for_share

    def add(self, mismatch: bool) -> bool:
        self.checked += 1
        self.bad += bool(mismatch)
        return self.tripped

    @property
    def tripped(self) -> bool:
        return (self.bad >= self.early and self.checked <= 10) or (self.bad >= self.min_for_share and self.bad / max(1, self.checked) >= self.share)
