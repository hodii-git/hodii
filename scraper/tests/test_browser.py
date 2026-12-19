import os

import pytest

from brk.browser import BrowserFetcher, _configure_playwright_node, _is_termux, looks_like_challenge
from brk.http import AccessDenied


def test_playwright_uses_node_from_path_when_not_configured(monkeypatch):
    monkeypatch.delenv("PLAYWRIGHT_NODEJS_PATH", raising=False)
    monkeypatch.setattr("brk.browser.shutil.which", lambda name: "/termux/bin/node")

    _configure_playwright_node()

    assert os.environ["PLAYWRIGHT_NODEJS_PATH"] == "/termux/bin/node"


def test_termux_browser_launch_fails_with_phone_mode_guidance(tmp_path, monkeypatch):
    monkeypatch.setenv("PREFIX", "/data/data/com.termux/files/usr")

    with pytest.raises(SystemExit, match="without `--browser`"):
        BrowserFetcher(tmp_path / "cache")._open()


def test_termux_detection(monkeypatch):
    monkeypatch.setenv("TERMUX_VERSION", "0.118")
    assert _is_termux()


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


def test_hodi_first_party_challenge_page_does_not_wait(tmp_path, monkeypatch):
    from brk.browser import BrowserFetcher

    f = BrowserFetcher(tmp_path, delay=0, jitter=0)
    class Page:
        def goto(self, *args, **kwargs):
            return type("Response", (), {"status": 403})()
        def wait_for_load_state(self, *args, **kwargs):
            pass
        def content(self):
            return "<html><title>Access denied</title><body>test response</body></html>"
        def title(self):
            return "Access denied"
    f._page = Page()
    monkeypatch.setattr(f, "_open", lambda: None)
    monkeypatch.setattr(f, "_wait", lambda: None)
    result = f.html("https://buyrentkenya.co.ke/test", refresh=True)
    assert "test response" in result
