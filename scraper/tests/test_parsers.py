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


def test_rent_land_office_warehouse_pages():
    from brk.parse import parse_listing as pl
    rent, land, office, wh = (pl(load(n)) for n in ("listing-rent", "listing-land", "listing-office", "listing-warehouse"))
    assert (rent["offerText"], rent["propertyTypeText"], rent["facts"], len(rent["images"])) == ("For Rent", "Townhouse", {"bedrooms": "5", "bathrooms": "6"}, 6)
    assert rent["analytics"]["offerType"] == "rent" and rent["analytics"]["price"] == 500000 and len(rent["nearby"]) == 20
    assert (land["propertyTypeText"], land["facts"], len(land["images"])) == ("Land", {"ac": "0.81"}, 3) and land["amenities"] == {} and land["analytics"]["prominence"] == "gold"
    assert office["factList"] == [{"label": "m²", "value": "6,937"}, {"label": "ac", "value": "~0.25"}] and len(office["surroundingAreas"]) > 10
    assert wh["facts"] == {"sqft": "9,700"} and wh["offerText"] == "For Rent"
    for d in (rent, land, office, wh):
        assert len({i["url"].split("?")[0] for i in d["images"]}) == len(d["images"]) >= 3     # every photo once, none repeated


def test_development_page():
    from brk.parse import parse_development
    d = parse_development(load("development"), "https://www.buyrentkenya.com/projects/x")
    assert d["title"] == "Riverside Azure in Riverside, Westlands" and d["fromPriceText"] == "From KSh 7,800,000" and d["totalUnits"] == 476 and d["deliveryText"] == "TBA"
    assert [u["label"] for u in d["unitTypes"]] == ["1 Bedroom", "2 Bedrooms", "3 Bedrooms"] and d["unitTypes"][1]["sizeText"] == "104.63 m²" and d["unitTypes"][2]["priceText"] == "KSh 19,250,100"
    assert len(d["images"]) == 6 and "_original" in d["images"][0]["url"] and d["sourceProjectId"] and d["sourceAgencyId"]
    assert d["description"].startswith("What if the perfect balance") and "\n\n" in d["description"] and abs(d["point"]["lat"] + 1.27) < 0.01


def test_project_links_are_found_once_and_in_order():
    from brk.parse import parse_project_links
    html = '<a href="/projects/a-one">A</a><a href="https://www.buyrentkenya.com/project/b-two/">B</a><a href="/project/a-one?x=1">A again</a><a href="/projects">list</a><a href="/projects?page=2">next</a><a href="/project/c-three#units">C</a>'
    assert parse_project_links(html) == ["https://www.buyrentkenya.com/project/a-one", "https://www.buyrentkenya.com/project/b-two", "https://www.buyrentkenya.com/project/c-three"]
