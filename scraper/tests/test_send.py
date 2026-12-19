import json
from pathlib import Path

import pytest

from brk import send


def _tree(tmp_path: Path):
    (tmp_path / "agencies").mkdir()
    (tmp_path / "agencies" / "acme.json").write_text(json.dumps({"card": {"slug": "acme"}}))
    (tmp_path / "listings" / "acme").mkdir(parents=True)
    for i in range(45):
        (tmp_path / "listings" / "acme" / f"{i}.json").write_text(json.dumps({"source": {"externalId": i}}))


def test_sends_in_batches_and_only_once(tmp_path, monkeypatch):
    _tree(tmp_path)
    calls = []

    def fake(url, token, body, tries=4):
        calls.append((body["kind"], body.get("folder"), len(body["records"])))
        return [{"key": "k", "status": "created"} for _ in body["records"]]

    monkeypatch.setattr(send, "_post", fake)
    t = send.send_listings(tmp_path, "https://x/api/import", "t")
    assert [c[2] for c in calls] == [20, 20, 5] and all(c[1] == "acme" for c in calls)
    assert t["created"] == 45
    calls.clear()
    assert send.send_listings(tmp_path, "https://x/api/import", "t") == {} and calls == []


def test_changed_file_is_sent_again_and_resumes_after_a_failure(tmp_path, monkeypatch):
    _tree(tmp_path)
    state = {"n": 0}

    def flaky(url, token, body, tries=4):
        state["n"] += 1
        if state["n"] == 2:
            raise send.SendError("offline")
        return [{"key": "k", "status": "created"} for _ in body["records"]]

    monkeypatch.setattr(send, "_post", flaky)
    with pytest.raises(send.SendError):
        send.send_listings(tmp_path, "https://x", "t")
    sent = len((tmp_path / "sent.jsonl").read_text().splitlines())
    assert sent == 20  # the first batch is remembered, the failed one is not
    monkeypatch.setattr(send, "_post", lambda u, t, b, tries=4: [{"key": "k", "status": "duplicate"} for _ in b["records"]])
    assert send.send_listings(tmp_path, "https://x", "t") == {"duplicate": 25}


def test_settings_need_https_and_a_token(monkeypatch):
    monkeypatch.delenv("HODII_SEND_URL", raising=False)
    monkeypatch.delenv("HODII_SEND_TOKEN", raising=False)
    with pytest.raises(send.SendError):
        send.settings()
    with pytest.raises(send.SendError):
        send.settings("http://example.com/api/import", "tok")
    assert send.settings("https://example.com/api/import", " tok ") == ("https://example.com/api/import", "tok")
