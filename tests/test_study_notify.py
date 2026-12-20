import datetime as dt
import importlib


def test_payload_name_and_no_mentions():
    d = importlib.import_module("discord")
    b = d.payload("안녕", username="사업PM될래용", avatar_url="https://x/a.png")
    assert b["username"] == "사업PM될래용" and b["avatar_url"] == "https://x/a.png"
    assert b["allowed_mentions"] == {"parse": []}
    assert "username" not in d.payload("안녕")   # 기존 알림은 그대로


def test_skip_without_study_webhook(monkeypatch):
    m = importlib.import_module("study_notify")
    monkeypatch.delenv("DISCORD_STUDY_WEBHOOK_URL", raising=False)
    monkeypatch.setenv("DISCORD_WEBHOOK_URL", "https://example.invalid/should-not-be-used")
    called = []
    monkeypatch.setattr(m.discord.urllib.request, "urlopen", lambda *a, **k: called.append(1))
    assert m.send("x").startswith("건너뜀") and not called   # 기존 채널로 새지 않음


def test_test_message_public_only():
    m = importlib.import_module("study_notify")
    t = m.test_message(dt.datetime(2026, 12, 20, 9, 0, tzinfo=m.KST))
    assert "사업PM될래용" in t and "12/20 09:00" in t and "@" not in t


def test_main_unknown_kind(monkeypatch):
    m = importlib.import_module("study_notify")
    monkeypatch.setattr(m, "send", lambda t, ch=None: "보냄(200)")
    assert m.main(["x", "test"]) == 0 and m.main(["x", "모름"]) == 1


def test_channel_routing(monkeypatch):
    m = importlib.import_module("study_notify")
    for e in m.CHANNEL_ENV.values():
        monkeypatch.delenv(e, raising=False)
    assert m.url_env_for("summary") == m.URL_ENV          # 채널 주소 없으면 기본 주소
    monkeypatch.setenv("DISCORD_STUDY_SUMMARY_WEBHOOK_URL", "https://example.invalid/s")
    assert m.url_env_for("summary") == "DISCORD_STUDY_SUMMARY_WEBHOOK_URL"
    assert m.url_env_for("schedule") == m.URL_ENV
    assert m.url_env_for(None) == m.URL_ENV
