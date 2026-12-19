from types import SimpleNamespace

from brk import cli


def test_phone_browser_mode_uses_and_closes_browser_fetcher(tmp_path, monkeypatch):
    calls = {}

    class FakeBrowserFetcher:
        def __init__(self, *args, **kwargs):
            calls["args"] = args
            calls["kwargs"] = kwargs

        def close(self):
            calls["closed"] = True

    monkeypatch.setattr(cli, "BrowserFetcher", FakeBrowserFetcher)
    monkeypatch.setattr(cli.sender, "settings", lambda: ("https://hodii.test/api/import", "token"))
    monkeypatch.setattr(cli.sender, "send_agencies", lambda *args: [])
    monkeypatch.setattr(cli.sender, "summary", lambda result: "0")
    monkeypatch.setattr(cli, "crawl_agencies", lambda *args: [])

    args = SimpleNamespace(
        delay=0,
        browser=True,
        cdp=None,
        headless=False,
        profile=None,
        refresh=False,
        limit=1,
        only=None,
        no_photos=True,
    )
    assert cli._phone(args, tmp_path, None) == 0
    assert calls["kwargs"]["profile"] == str(tmp_path / "browser-profile")
    assert calls["closed"] is True
