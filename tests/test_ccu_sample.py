import datetime as dt
import importlib
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))


def test_ccu_sample(tmp_path, monkeypatch):
    m = importlib.import_module("ccu_sample")
    monkeypatch.setattr(m, "SAMPLES", tmp_path / "s.csv")
    monkeypatch.setattr(m, "RANKS", tmp_path / "r.csv")
    monkeypatch.setattr(m, "MONTHLY", tmp_path / "m.csv")

    def fetch(url):
        if url == m.CHARTS:
            return {"response": {"ranks": [{"rank": 3, "appid": 230410, "last_week_rank": 4, "peak_in_game": 70000}]}}
        if url.endswith("2074920"):
            raise RuntimeError("429")
        return {"response": {"player_count": 100}}

    t = dt.datetime(2026, 12, 17, 9, 40, tzinfo=m.KST)
    assert len(m.sample(t, fetch)) == 5          # TFD 실패해도 나머지는 기록
    assert m.sample(t + dt.timedelta(hours=1), fetch) == []  # 같은 3시간 칸(9~11시)은 한 번만
    m.sample(t + dt.timedelta(hours=3), lambda u: {"response": {"player_count": 300}})
    m.sample(t + dt.timedelta(hours=4), lambda u: {"response": {"player_count": 999}})  # 같은 칸 → 건너뜀
    r = m.ranks(t, fetch)
    assert {x["short"]: x["rank"] for x in r}["WF"] == 3 and len(r) == 6
    assert m.ranks(t, fetch) == []               # 하루 1번만
    rows = {x["short"]: x for x in m.monthly()}
    assert rows["TFD"]["avg"] == 300 and rows["WF"]["avg"] == 200 and rows["WF"]["samples"] == 2 and rows["WF"]["days"] == 1
    assert rows["WF"]["slots"] == 2 and rows["WF"]["sample_max"] == 300


def test_ccu_monthly_slot_weighting(tmp_path, monkeypatch):
    """저녁 표본이 3개, 새벽 표본이 1개여도 월 평균은 칸별 평균의 평균 (시간대 쏠림 방지)"""
    m = importlib.import_module("ccu_sample")
    monkeypatch.setattr(m, "SAMPLES", tmp_path / "s.csv")
    monkeypatch.setattr(m, "MONTHLY", tmp_path / "m.csv")
    m.append(m.SAMPLES, ["collected_at_kst", "appid", "short", "players"],
             [{"collected_at_kst": f"2026-12-{d} 21:00", "appid": "2074920", "short": "TFD", "players": 400} for d in (17, 18, 19)]
             + [{"collected_at_kst": "2026-12-18 03:00", "appid": "2074920", "short": "TFD", "players": 200}])
    r = m.monthly()[0]
    assert r["avg"] == 300 and r["samples"] == 4 and r["slots"] == 2  # 단순 평균이면 350
