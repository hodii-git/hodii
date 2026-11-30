import gzip
import struct
from pathlib import Path

from brk.images import dimensions
from brk.parse import last_id, num, parse_agency, parse_directory, parse_listing, parse_search

FX = Path(__file__).parent / "fixtures"
load = lambda n: gzip.open(FX / f"{n}.html.gz", "rt", encoding="utf-8").read()


def test_numbers():
    assert num("KSh 24,000,000") == 24000000 and num("4,500 sqft") == 4500 and num("none") is None
    assert last_id("/listings/4-bedroom-house-for-rent-lavington-10021410") == "10021410"


def test_directory():
    d = parse_directory(load("directory-1"))
    assert (d["total"], d["from"], d["to"], d["max_page"], len(d["agencies"])) == (244, 1, 20, 13, 20)
    a = d["agencies"][0]
    assert a["slug"] == "regus-kenya" and a["listingCount"] == 198 and a["featured"] and a["logoThumbUrl"].startswith("https://")
    assert parse_directory(load("directory-2"))["agencies"][0]["slug"] == "premier-gold-real-estate"


def test_agency_profile():
    a = parse_agency(load("agency-profile"))
    assert a["name"] == "Arkaya Real Estate" and a["slug"] == "premier-gold-real-estate" and a["searchSlug"] == "premier-gold-real-estate"
    assert (a["listingCount"], a["forSaleCount"], a["forRentCount"]) == (121, 31, 90)
    assert a["salePriceRangeKes"] == [1500000, 250000000] and a["rentPriceRangeKes"] == [200000, 980000]
    assert a["serviceAreas"] == ["Karen", "Kileleshwa", "Kilimani", "Lavington", "Muthaiga", "Westlands"]
    assert a["countySlug"] == "nairobi" and a["areaSlug"] == "lavington" and a["agencyType"] == "Real Estate Agency"
    assert abs(a["point"]["lat"] + 1.27398) < 1e-4 and a["phoneBehindReveal"] and a["sourceAgencyId"]
    assert len(a["listingMix"]) == 3 and a["listingMix"][0]["sale"]["items"]["Townhouses"] == 7
    assert a["about"].startswith("A premier Real Estate Agency")


def test_search_pages():
    s1, s2 = parse_search(load("search-1")), parse_search(load("search-2"))
    assert (s1["total"], s1["from"], s1["to"], s1["page_size"], s1["max_page"], len(s1["cards"])) == (121, 1, 25, 25, 5, 25)
    assert (s2["from"], s2["to"], len(s2["cards"])) == (26, 50, 25)
    c = s1["cards"][0]
    assert c["listingNumber"] == "10021410" and c["sourcePropertyId"] and c["priceText"] == "KSh 450,000" and c["isNew"] and len(c["images"]) == 5
    assert len({x["url"] for x in s1["cards"] + s2["cards"]}) == 50


def test_listing_detail():
    d = parse_listing(load("listing-sale"), "https://www.buyrentkenya.com/listings/x-3859775")
    assert d["title"] == "3, 4 & 5 bedroom apartments" and d["priceText"] == "KSh 24,000,000"
    assert (d["propertyTypeText"], d["offerText"], d["locationText"]) == ("Apartment", "For Sale", "Kileleshwa")
    assert d["facts"] == {"bedrooms": "3"} and d["referenceCode"] == "ACRE0400" and d["agentName"] == "Gatwiri Kimaita"
    assert d["amenities"]["Internal Features"][0] == "Alarm System" and "Swimming Pool" in d["amenities"]["External Features"]
    assert len(d["images"]) == 7 and d["images"][0]["url"].startswith("https://images.buyrentkenya.com/") and d["images"][0]["thumbUrl"]
    assert d["point"]["lat"] < -1.27 and d["pointIsApproximate"] and len(d["nearby"]) >= 5 and d["nearby"][0]["distanceKm"] == 0.6
    assert d["analytics"]["offerType"] == "sale" and d["analytics"]["price"] == 24000000 and d["sourcePropertyId"] and d["agencySlug"] == "premier-gold-real-estate"
    assert "Heated Swimming Pool" in d["description"]


def test_image_headers():
    png = b"\x89PNG\r\n\x1a\n" + b"\x00\x00\x00\rIHDR" + struct.pack(">II", 640, 480)
    assert dimensions(png) == (640, 480)
    vp8x = b"RIFF\x00\x00\x00\x00WEBPVP8X" + b"\x0a\x00\x00\x00" + b"\x00\x00\x00\x00" + (799).to_bytes(3, "little") + (599).to_bytes(3, "little")
    assert dimensions(vp8x) == (800, 600)
    assert dimensions(b"not an image") is None


def test_real_webp_headers():
    import io
    from PIL import Image
    for kw in ({"lossless": True}, {"quality": 80}):
        b = io.BytesIO()
        Image.new("RGB", (321, 123), "red").save(b, "WEBP", **kw)
        assert dimensions(b.getvalue()[:4096]) == (321, 123)
