import pytest

from brk.browser import BrowserFetcher, looks_like_challenge
from brk.http import AccessDenied


def test_challenge_pages_are_recognised():
    assert looks_like_challenge("Just a moment...", "<html></html>", 200)
    assert looks_like_challenge("Anything", "<html></html>", 403)
    assert looks_like_challenge("Home", '<div id="cf-challenge-running"></div>', 200)
    assert not looks_like_challenge("Houses for sale in Kenya", "<html>" + "x" * 30000 + "</html>", 200)


def test_headless_stops_instead_of_waiting(tmp_path):
    f = BrowserFetcher(tmp_path / "c", headless=True)
    with pytest.raises(AccessDenied):
        f._wait_for_person("https://example.test/x")


def test_saved_pages_never_open_a_browser(tmp_path):
    import hashlib
    url = "https://example.test/a"
    (tmp_path / "c").mkdir()
    (tmp_path / "c" / (hashlib.sha1(url.encode()).hexdigest() + ".html")).write_text("<p>saved</p>", encoding="utf-8")
    f = BrowserFetcher(tmp_path / "c")
    assert f.html(url) == "<p>saved</p>" and f._ctx is None
