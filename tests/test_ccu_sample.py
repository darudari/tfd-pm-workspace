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
    m.sample(t + dt.timedelta(hours=3), lambda u: {"response": {"player_count": 300}})
    r = m.ranks(t, fetch)
    assert {x["short"]: x["rank"] for x in r}["WF"] == 3 and len(r) == 6
    assert m.ranks(t, fetch) == []               # 하루 1번만
    rows = {x["short"]: x for x in m.monthly()}
    assert rows["TFD"]["avg"] == 300 and rows["WF"]["avg"] == 200 and rows["WF"]["samples"] == 2 and rows["WF"]["days"] == 1
