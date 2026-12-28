"""Steam 주간 최고 판매(매출) 순위에서 TFD와 비교 5종의 순위를 모은다. 매출 대리 지표.

사용법:  python scripts/topsellers.py

Steam 공개 API IStoreTopSellersService/GetWeeklyTopSellers (키 없이 호출).
매출 기준 주간 순위라 부분 유료(F2P) 게임은 게임 안 결제가 반영된다. 금액은 공개되지 않는다.
나라별로 순위가 달라 config 의 COUNTRIES 만 받는다. 100위 밖이면 기록하지 않는다(= 순위권 밖).

저장: data/steam/topsellers.csv  week_start(UTC 날짜), country, appid, game, rank, last_week_rank, consecutive_weeks
같은 주·나라가 이미 있으면 다시 받지 않는다. 표준 라이브러리만 사용한다.
"""

import csv
import datetime as dt
import json
import sys
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from common import read_csv  # noqa: E402

OUT = ROOT / "data" / "steam" / "topsellers.csv"
COUNTRIES = ["US", "KR"]
URL = "https://api.steampowered.com/IStoreTopSellersService/GetWeeklyTopSellers/v1/"
FIELDS = ["week_start", "country", "appid", "game", "rank", "last_week_rank", "consecutive_weeks"]


def games():
    g = {"2074920": "TFD"}
    for r in read_csv(ROOT / "config" / "rivals.csv"):
        g[r["appid"]] = r["name"]
    return g


def fetch(country):
    # country_code는 context 밖에도 있어야 나라별 순위가 온다. context에만 넣으면 전 세계 순위가 온다
    q = {"country_code": country, "context": {"language": "english", "country_code": country}, "page_start": 0, "page_count": 100}
    url = URL + "?" + urllib.parse.urlencode({"input_json": json.dumps(q)})
    req = urllib.request.Request(url, headers={"User-Agent": "tfd-update-tracker"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r).get("response", {})


def main():
    want = games()
    have = {(r["week_start"], r["country"]) for r in read_csv(OUT)}
    new, seen = [], {}
    for c in COUNTRIES:
        try:
            resp = fetch(c)
        except Exception as e:  # 수집 실패가 다른 단계를 막지 않게
            print(f"{c}: 실패 {e}")
            continue
        start = resp.get("start_date")
        week = dt.datetime.fromtimestamp(int(start), dt.timezone.utc).date().isoformat() if start else ""
        ranks = resp.get("ranks") or []
        print(f"{c}: 주 {week or '?'} · 순위 {len(ranks)}개")
        order = tuple(str(x.get("appid") or (x.get("item") or {}).get("id") or "") for x in ranks)
        if order and order in seen:  # 두 나라 순위표가 똑같으면 나라 지정이 안 먹힌 것이라 저장하지 않는다
            print(f"{c}: {seen[order]}와 순위표가 같아 저장하지 않음")
            new = [r for r in new if r["country"] != seen[order]]
            continue
        seen[order] = c
        if not week or (week, c) in have:
            continue
        for x in ranks:
            appid = str(x.get("appid") or (x.get("item") or {}).get("id") or "")
            if appid in want:
                new.append({"week_start": week, "country": c, "appid": appid, "game": want[appid],
                            "rank": x.get("rank"), "last_week_rank": x.get("last_week_rank", ""),
                            "consecutive_weeks": x.get("consecutive_weeks", "")})
        if not any(r["country"] == c and r["appid"] == "2074920" for r in new):  # TFD가 100위 밖이어도 그 주 기록을 남긴다
            new.append({"week_start": week, "country": c, "appid": "2074920", "game": "TFD", "rank": "",
                        "last_week_rank": "", "consecutive_weeks": ""})
    if not new:
        return
    first = not OUT.exists()
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("a", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        if first:
            w.writeheader()
        w.writerows(new)
    print(f"{len(new)}행 추가 -> {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
