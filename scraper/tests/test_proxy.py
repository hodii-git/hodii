"""The proxy option: a fixed address, validated, never rotated, and failing closed."""
from __future__ import annotations

from unittest import mock

import pytest
import requests

from brk import proxy as px
from brk.browser import BrowserFetcher
from brk.http import Fetcher


def test_resolve_prefers_the_flag_then_the_environment(monkeypatch):
    monkeypatch.delenv("HODII_PROXY", raising=False)
    assert px.resolve(None) is None
    monkeypatch.setenv("HODII_PROXY", "http://127.0.0.1:3128")
    assert px.resolve(None) == "http://127.0.0.1:3128"
    assert px.resolve("socks5h://127.0.0.1:1080") == "socks5h://127.0.0.1:1080"
    assert px.resolve("  ") == "http://127.0.0.1:3128"


@pytest.mark.parametrize("bad", ["127.0.0.1:3128", "ftp://x:21", "http://", "http://h:80/path", "http://h:80?x=1", "socks5://hostonly"])
def test_a_bad_address_stops_the_run_at_the_start(bad):
    with pytest.raises(SystemExit):
        px.validate(bad)


def test_passwords_are_never_printed():
    assert px.redact("http://bob:s3cret@10.0.0.2:3128") == "http://bob:***@10.0.0.2:3128"
    assert px.redact("http://10.0.0.2:3128") == "http://10.0.0.2:3128"


def test_playwright_gets_credentials_in_their_own_fields():
    assert px.playwright_proxy(None) is None
    assert px.playwright_proxy("http://bob:p%40ss@10.0.0.2:3128") == {"server": "http://10.0.0.2:3128", "username": "bob", "password": "p@ss"}
    assert px.playwright_proxy("socks5h://127.0.0.1:1080") == {"server": "socks5://127.0.0.1:1080"}
    with pytest.raises(SystemExit):
        px.playwright_proxy("socks5://bob:pw@127.0.0.1:1080")


def test_the_fetcher_uses_only_the_proxy_it_was_given(tmp_path, monkeypatch):
    monkeypatch.setenv("HTTPS_PROXY", "http://somewhere-else:9")
    f = Fetcher(tmp_path, proxy="http://127.0.0.1:3128")
    assert f.s.proxies["https"] == "http://127.0.0.1:3128" and f.s.proxies["http"] == "http://127.0.0.1:3128"
    assert f.s.trust_env is False
    assert Fetcher(tmp_path).s.proxies == {}


def test_it_still_identifies_itself_through_the_proxy(tmp_path):
    f = Fetcher(tmp_path, proxy="http://127.0.0.1:3128")
    assert "HodiiImporter" in f.s.headers["User-Agent"] and "info@hodii.co.ke" in f.s.headers["User-Agent"]


def test_an_unreachable_proxy_stops_the_run_and_never_goes_direct(tmp_path):
    f = Fetcher(tmp_path, delay=0, jitter=0, respect_robots=False, proxy="http://127.0.0.1:3128")
    calls = []
    def boom(method, url, **kw):
        calls.append(kw.get("proxies"))
        raise requests.exceptions.ProxyError("refused")
    with mock.patch.object(f.s, "request", side_effect=boom), mock.patch("time.sleep"):
        with pytest.raises(px.ProxyUnavailable):
            f.request("GET", "https://example.com/x")
    assert len(calls) == 1          # no retries, no second route


def test_the_browser_cannot_be_pointed_at_an_already_running_chrome_with_a_proxy(tmp_path):
    with pytest.raises(SystemExit):
        BrowserFetcher(tmp_path, cdp="http://127.0.0.1:9222", proxy="http://127.0.0.1:3128")


def test_check_ip_reports_the_difference(capsys):
    from brk import cli
    with mock.patch.object(cli, "egress_ip", side_effect=["41.1.1.1", "203.0.113.9"]):
        assert cli._check_ip("http://127.0.0.1:3128") == 0
    out = capsys.readouterr().out
    assert "41.1.1.1" in out and "203.0.113.9" in out and "OK" in out
    with mock.patch.object(cli, "egress_ip", side_effect=["41.1.1.1", "41.1.1.1"]):
        assert cli._check_ip("http://127.0.0.1:3128") == 1


def test_the_spec_sent_to_workers_carries_the_proxy(tmp_path):
    from brk.engine import build_fetcher
    f = build_fetcher({"out": str(tmp_path), "delay": 0, "proxy": "http://127.0.0.1:3128", "workers": 3}, None, 1)
    assert f.proxy == "http://127.0.0.1:3128"


def test_a_dead_proxy_is_not_mistaken_for_no_robots_rules(tmp_path):
    f = Fetcher(tmp_path, delay=0, jitter=0, proxy="http://127.0.0.1:3128")
    with mock.patch.object(f.s, "get", side_effect=requests.exceptions.ProxyError("refused")):
        with pytest.raises(px.ProxyUnavailable):
            f.request("GET", "https://example.com/x")


def test_the_proxy_can_be_set_once_in_a_file(tmp_path, monkeypatch):
    from brk import envfile
    f = tmp_path / ".env"
    f.write_text('# comment\nHODII_PROXY="socks5h://127.0.0.1:40000"\nexport OTHER=1\n\nbroken line\n', encoding="utf-8")
    monkeypatch.delenv("HODII_PROXY", raising=False); monkeypatch.delenv("OTHER", raising=False)
    assert envfile.load([f]) == [f]
    assert px.resolve(None) == "socks5h://127.0.0.1:40000"
    monkeypatch.setenv("HODII_PROXY", "http://127.0.0.1:3128")      # a value already set wins over the file
    envfile.load([f])
    assert px.resolve(None) == "http://127.0.0.1:3128"


def test_a_proxy_that_does_not_change_the_address_stops_the_run_before_anything_is_fetched():
    from brk import cli
    with mock.patch.object(cli, "egress_ip", side_effect=["41.1.1.1", "41.1.1.1"]):
        with pytest.raises(px.ProxyUnavailable):
            cli._guard("socks5h://127.0.0.1:40000")
    with mock.patch.object(cli, "egress_ip", side_effect=["41.1.1.1", "203.0.113.9"]):
        cli._guard("socks5h://127.0.0.1:40000")


def test_the_guard_runs_for_fetching_commands_and_can_be_skipped(tmp_path):
    from brk import cli
    with mock.patch.object(cli, "_guard") as g, mock.patch.object(cli, "crawl_agencies"), mock.patch.object(cli, "Fetcher"):
        cli.main(["--proxy", "http://127.0.0.1:3128", "--out", str(tmp_path), "agencies"])
        assert g.called
        g.reset_mock()
        cli.main(["--proxy", "http://127.0.0.1:3128", "--skip-ip-check", "--out", str(tmp_path), "agencies"])
        assert not g.called
