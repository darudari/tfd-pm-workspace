import datetime as dt
import importlib


def test_recently_checked():
    m = importlib.import_module("youtube_live")
    now = dt.datetime(2026, 12, 18, 19, 25, tzinfo=m.KST)
    assert m.recently_checked({"checked_at_kst": "2026-12-18T19:05"}, now, 40)       # 20분 전: 건너뜀
    assert not m.recently_checked({"checked_at_kst": "2026-12-18T18:05"}, now, 40)   # 80분 전: 확인
    assert not m.recently_checked({}, now, 40)
    assert not m.recently_checked({"checked_at_kst": "깨진값"}, now, 40)
    assert not m.recently_checked({"checked_at_kst": "2026-12-18T19:05"}, now, 0)


def test_discord_test_mode(monkeypatch):
    m = importlib.import_module("youtube_live")
    sent = []
    monkeypatch.setenv("DISCORD_TEST", "1")
    monkeypatch.setattr(m.discord, "send", lambda t: sent.append(t) or "보냄(200)")
    monkeypatch.setattr(m, "find_lives", lambda k: (_ for _ in ()).throw(AssertionError("API 부르면 안 됨")))
    assert m.main() == 0 and len(sent) == 1 and "테스트" in sent[0]
