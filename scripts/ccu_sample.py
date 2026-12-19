"""Steam API로 동접을 하루 8번(3시간 칸마다 1번) 쌓아 월 평균을 직접 계산한다.

GitHub 예약 실행은 서버가 바쁘면 몇 시간씩 늦거나 건너뛴다(12/17~19 실제로 하루 3~4번만 쌓임).
그래서 Actions는 매시간 부르고, 이 스크립트가 KST 3시간 칸(0~2시, 3~5시, …)마다 처음 한 번만 기록한다.
월 평균은 칸별 평균을 다시 평균한다. 저녁 표본이 많은 달이 높게 나오는 시간대 쏠림을 막기 위해서다.

Steambase·tracker.gg 월 평균(data/external)은 한 번 받아둔 값이라 자동으로 안 바뀐다.
2026-12-17부터는 이 파일들이 쌓여서 월 평균을 Steam API 값으로 낼 수 있다.
  data/steam/ccu_samples.csv      - 3시간마다 지금 동접 (TFD + 경쟁작 5종)
  data/steam/most_played.csv      - 하루 1번 Steam 동접 순위(상위 100) · 최고 동접
  data/steam/ccu_monthly_api.csv  - 위 표본으로 계산한 월 평균·최고 (매번 다시 계산)
키가 필요 없는 공개 API만 쓴다. 비용 0원.
"""
import csv
import datetime as dt
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from collect import get_json  # noqa: E402  (재시도 규칙 공유)
from common import read_csv  # noqa: E402

KST = dt.timezone(dt.timedelta(hours=9))
OURS = ("2074920", "TFD")
PLAYERS = "https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid="
CHARTS = "https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/"
OUT = ROOT / "data" / "steam"
SAMPLES = OUT / "ccu_samples.csv"
RANKS = OUT / "most_played.csv"
MONTHLY = OUT / "ccu_monthly_api.csv"


def games():
    gs = [OURS]
    for r in read_csv(ROOT / "config" / "rivals.csv"):
        gs.append((r["appid"], r["short"]))
    return gs


def append(path, fields, rows):
    new = not path.exists()
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        if new:
            w.writeheader()
        w.writerows(rows)


SLOT_HOURS = 3  # 하루 8칸


def slot(ts):
    """'YYYY-MM-DD HH:MM' -> (날짜, 칸 번호 0~7)"""
    return ts[:10], int(ts[11:13]) // SLOT_HOURS


def sample(now, fetch=get_json):
    key = slot(now.strftime("%Y-%m-%d %H:%M"))
    if SAMPLES.exists() and any(slot(r["collected_at_kst"]) == key for r in read_csv(SAMPLES)):
        print(f"{key[0]} {key[1] * SLOT_HOURS}시 칸은 이미 기록 -> 건너뜀")
        return []
    rows = []
    for appid, short in games():
        try:
            n = fetch(PLAYERS + appid)["response"].get("player_count")
        except Exception as e:  # 한 게임 실패가 나머지를 막지 않게
            print(f"{short}: 실패 {e}")
            continue
        if isinstance(n, int):
            rows.append({"collected_at_kst": now.strftime("%Y-%m-%d %H:%M"), "appid": appid, "short": short, "players": n})
    append(SAMPLES, ["collected_at_kst", "appid", "short", "players"], rows)
    return rows


def ranks(now, fetch=get_json):
    day = now.date().isoformat()
    if RANKS.exists() and any(r["date"] == day for r in read_csv(RANKS)):
        return []
    try:
        lst = fetch(CHARTS)["response"].get("ranks") or []
    except Exception as e:
        print(f"순위 실패 {e}")
        return []
    want = dict(games())
    rows = [{"date": day, "appid": str(r["appid"]), "short": want[str(r["appid"])], "rank": r.get("rank"),
             "last_week_rank": r.get("last_week_rank"), "peak_in_game": r.get("peak_in_game")}
            for r in lst if str(r.get("appid")) in want]
    hit = {r["appid"] for r in rows}
    rows += [{"date": day, "appid": a, "short": s, "rank": "", "last_week_rank": "", "peak_in_game": ""}
             for a, s in want.items() if a not in hit]  # 100위 밖도 기록
    append(RANKS, ["date", "appid", "short", "rank", "last_week_rank", "peak_in_game"], rows)
    return rows


def monthly():
    """월 평균 = 시간대 칸(0~7)별 평균의 평균. slots = 표본이 있는 칸 수(8이 정상).
    sample_max 는 하루 몇 번 찍은 값 중 최대라 실제 '월 최고 동접'보다 낮다. 외부 집계 최고값과 비교 금지."""
    agg, days = {}, {}
    for r in read_csv(SAMPLES) if SAMPLES.exists() else []:
        ts = r["collected_at_kst"]
        k = (ts[:7], r["appid"], r["short"])
        agg.setdefault(k, {}).setdefault(slot(ts)[1], []).append(int(r["players"]))
        days.setdefault(k, set()).add(ts[:10])
    rows = []
    for (m, a, s), by in sorted(agg.items()):
        means = [sum(v) / len(v) for v in by.values()]
        allv = [x for v in by.values() for x in v]
        rows.append({"month": m, "appid": a, "short": s, "samples": len(allv), "days": len(days[(m, a, s)]),
                     "slots": len(by), "avg": round(sum(means) / len(means)), "sample_max": max(allv)})
    with MONTHLY.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["month", "appid", "short", "samples", "days", "slots", "avg", "sample_max"])
        w.writeheader()
        w.writerows(rows)
    return rows


def main():
    now = dt.datetime.now(KST)
    s = sample(now)
    r = ranks(now)
    m = monthly()
    print(f"동접 {len(s)}건 · 순위 {len(r)}건 · 월 {len(m)}행")


if __name__ == "__main__":
    main()
