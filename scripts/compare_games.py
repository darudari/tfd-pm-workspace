"""여러 게임의 BM 업데이트 전후 비추천 비율 변화를 같은 방법으로 비교한다.

사용법:  python scripts/compare_games.py

config/competitor_events.csv 의 업데이트마다 (리뷰를 보기 전에 공지만 보고 고른 목록)
  - date 는 적용일(업데이트가 실제로 열린 날, UTC). 적용일 당일은 전후 리뷰가 섞이므로 양쪽에서 뺀다.
  - 비추천 비율: 직전 14일(적용일 전날까지) -> 직후 7일과 직후 14일(적용일 다음 날부터), 변화(%p)
  - 평소 흔들림 순위: 같은 게임의 다른 날짜들(FIRST~LAST)에 같은 계산을 했을 때, 이번 변화가 얼마나 드문지.
    95면 평소의 95%보다 크게 나빠졌다는 뜻이고 50 안팎이면 평소 수준이다.
    이번 업데이트와 기간이 겹치는 날짜(앞뒤 14+n일)는 같은 리뷰 급증을 공유하므로 '평소'에서 뺀다.
날짜별 리뷰 수는 data/competitors/daily_<appid>.csv 에 저장하고, 있는 날짜는 다시 받지 않는다.
날짜는 UTC 기준. 결과: reports/competitors.csv
"""

import csv
import datetime as dt
import json
import time
import urllib.parse

from collect import get_json
from review_window import ROOT

FIRST, LAST = dt.date(2026, 6, 1), dt.date(2026, 12, 11)
DAY = dt.timedelta(days=1)
# 업데이트와 무관하게 리뷰가 폭증한 기간. 이 날짜가 끼면 비교하지 않는다. (appid "*" = 모든 게임)
EXCLUDE = [
    ("*", dt.date(2024, 11, 27), dt.date(2024, 12, 4)),    # 2024 스팀 어워드 후보 추천 (가을 할인과 같은 기간)
    ("*", dt.date(2025, 11, 24), dt.date(2025, 12, 1)),    # 2025 스팀 어워드 후보 추천 (블랙 프라이데이 기간)
    ("*", dt.date(2026, 11, 23), dt.date(2026, 12, 1)),    # 스팀 어워드 후보 추천: 리뷰를 쓰면 배지를 줌
    ("578080", dt.date(2026, 9, 18), dt.date(2026, 10, 13)),  # PUBG 대회 공정성 논란과 회복기(평소 +5%p 이상)
]
API = "https://api.steampowered.com/IUserReviewsService/GetAppReviews/v1/?"


def daily(appid):
    path = ROOT / "data" / "competitors" / f"daily_{appid}.csv"
    rows = {}
    if path.exists():
        with path.open(encoding="utf-8", newline="") as f:
            rows = {dt.date.fromisoformat(r["date"]): (int(r["up"]), int(r["down"])) for r in csv.DictReader(f)}

    def save():
        path.parent.mkdir(exist_ok=True)
        with path.open("w", encoding="utf-8", newline="") as f:
            w = csv.writer(f)
            w.writerow(["date", "up", "down"])
            w.writerows([d, *rows[d]] for d in sorted(rows))

    day, new = FIRST, 0
    while day <= LAST:
        if day not in rows:
            start = int(dt.datetime(day.year, day.month, day.day, tzinfo=dt.timezone.utc).timestamp())
            inp = {"appid": int(appid), "filter": 1, "languages": ["all"], "review_type": 0, "purchase_type": 1,
                   "num_per_page": 1, "cursor": "*", "filter_offtopic_activity": False,
                   "date_range_start": start, "date_range_end": start + 86399}
            s = get_json(API + urllib.parse.urlencode({"input_json": json.dumps(inp)}))["response"]["query_summary"]
            rows[day] = s.get("total_positive", 0), s.get("total_negative", 0)
            new += 1
            if new % 30 == 0:  # 30일마다 중간 저장: 수백 일을 받다 끊겨도 다음 실행은 그 지점부터 이어받는다
                save()
            time.sleep(0.3)
        day += DAY
    save()
    return rows


def share(rows, start, n):
    """start부터 n일 동안의 (비추천 비율 %, 리뷰 수). 기간이 모자라거나 제외 기간이 끼면 None."""
    dates = [start + i * DAY for i in range(n)]
    days = [rows.get(d) for d in dates]
    if None in days:
        return None
    up, down = sum(d[0] for d in days), sum(d[1] for d in days)
    return (100 * down / (up + down), up + down) if up + down else None


def change(rows, day, n):
    """day = 적용일. 직전 14일(day-14 ~ day-1) -> 직후 n일(day+1 ~ day+n) 비추천 비율 변화(%p)."""
    before, after = share(rows, day - 14 * DAY, 14), share(rows, day + DAY, n)
    return after[0] - before[0] if before and after else None


def rank(rows, day, diff, n, near=None):
    """'평소' 대비 순위(0~100). 평소 = FIRST~LAST 안의 다른 날짜 중 이번 기간과 겹치지 않는 날짜.
    near 를 주면 day 앞뒤 그 기간 안의 날짜만 쓴다."""
    usual = [c for d in rows
             if FIRST <= d <= LAST and abs(d - day) > (14 + n) * DAY and (near is None or abs(d - day) <= near)
             for c in [change(rows, d, n)] if c is not None]
    return round(100 * sum(c < diff for c in usual) / len(usual))


def main():
    with (ROOT / "config" / "competitor_events.csv").open(encoding="utf-8", newline="") as f:
        events = list(csv.DictReader(f))
    data = {}
    for appid in dict.fromkeys(e["appid"] for e in events):
        data[appid] = {d: v for d, v in daily(appid).items()
                       if not any(a in ("*", appid) and s <= d <= end for a, s, end in EXCLUDE)}
    out = []
    for e in events:
        rows, day = data[e["appid"]], dt.date.fromisoformat(e["date"])
        row = dict(e)
        before = share(rows, day - 14 * DAY, 14)
        row["before_n"], row["before_pct"] = (before[1], round(before[0], 1)) if before else ("", "")
        for n in (7, 14):
            after, diff = share(rows, day + DAY, n), change(rows, day, n)
            ok = diff is not None
            row[f"after{n}_n"] = after[1] if ok else ""
            row[f"after{n}_pct"] = round(after[0], 1) if ok else ""
            row[f"change{n}_pp"] = round(diff, 1) if ok else ""
            row[f"rank{n}"] = rank(rows, day, diff, n) if ok else ""
        out.append(row)
        print(e["game"], day, e["event"], *(f"{k}={row[k]}" for k in list(row)[6:]))
    with (ROOT / "reports" / "competitors.csv").open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, out[0].keys())
        w.writeheader()
        w.writerows(out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
