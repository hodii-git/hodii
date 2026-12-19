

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
