"""주간 동접 비교: 같은 시간대끼리만 비교하는지."""
import datetime as dt
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import weekly_pm_report as W  # noqa: E402

TODAY = dt.date(2026, 12, 28)


def sample(day, hour, players, appid="1"):
    return {"collected_at_kst": f"2026-12-{day:02} {hour:02}:10", "appid": appid, "players": str(players)}


def test_day_and_night_mix_does_not_change_result():
    level = {0: 4000, 6: 2000, 12: 2400, 21: 4200}  # 시간대별 동접이 두 주 모두 같다
    prev = [sample(16, h, v) for h, v in level.items()] + [sample(d, 21, 4200) for d in range(17, 21)]
    now = [sample(23, h, v) for h, v in level.items()] + [sample(d, 6, 2000) for d in range(24, 28)]
    c = W.ccu_window(prev + now + [sample(23, 6, 99999, "2")], "1", TODAY)
    assert c["change_pct"] == 0 and c["avg_now"] == c["avg_prev"] == 3150


def test_no_change_when_hours_do_not_overlap():
    c = W.ccu_window([sample(16, 21, 4000), sample(23, 6, 2000)], "1", TODAY)
    assert "change_pct" not in c and c["avg_now"] == 2000 and c["avg_prev"] is None
    assert W.ccu_window([], "1", TODAY)["avg_now"] is None
