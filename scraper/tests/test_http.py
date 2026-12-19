import pytest


def test_hodi_first_party_hosts_skip_robots_and_allow_auth_responses(tmp_path, monkeypatch):
    from brk.http import Fetcher, is_first_party_url

    assert is_first_party_url("https://buyrentkenya.co.ke/private")
    assert is_first_party_url("https://www.buyrentkenya.co.ke/")
    assert is_first_party_url("https://api.buyrentkenya.co.ke/v1/test")
    assert not is_first_party_url("https://not-buyrentkenya.co.ke/")
    assert not is_first_party_url("https://buyrentkenya.co.ke.example.org/")

    f = Fetcher(tmp_path, delay=0, jitter=0)
    monkeypatch.setattr(f, "request", lambda method, url, **kw: type("Response", (), {
        "status_code": 403, "text": "first-party test response", "raise_for_status": lambda self: None
    })())
    assert f._allowed("https://buyrentkenya.co.ke/robots-disallowed") is True
    assert f.html("https://buyrentkenya.co.ke/private", refresh=True) == "first-party test response"


def test_external_forbidden_response_reports_safe_diagnostics(tmp_path, monkeypatch):
    from brk.http import AccessDenied, Fetcher

    f = Fetcher(tmp_path, delay=0, jitter=0)
    response = type("Response", (), {
        "status_code": 403,
        "reason": "Forbidden",
        "headers": {
            "CF-Mitigated": "challenge",
            "CF-Ray": "abc123-NBO",
            "Server": "cloudflare",
        },
        "text": "<html>private challenge content</html>",
    })()
    monkeypatch.setattr(f, "request", lambda method, url, **kw: response)

    with pytest.raises(AccessDenied) as exc:
        f.html("https://www.buyrentkenya.com/estate-agents", refresh=True)

    message = str(exc.value)
    assert "403 for https://www.buyrentkenya.com/estate-agents" in message
    assert "CF-Mitigated=challenge" in message
    assert "CF-Ray=abc123-NBO" in message
    assert "Security Events" in message
    assert "private challenge content" not in message
