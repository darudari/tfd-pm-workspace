"""퍼스트 디센던트 출시 이후 큰 업데이트마다 리뷰 반응을 같은 방법으로 잰다.

사용법:  python scripts/tfd_history.py            (공지를 다시 받아 목록부터 새로 만든다)
        python scripts/tfd_history.py --keep     (매일 자동 실행용: config/tfd_updates.csv 를 그대로 쓰고 숫자만 갱신.
                                                  새 업데이트는 patch_calendar.py 가 목록에 덧붙인다)

1) Steam 공지에서 제목에 "Update x.y.z"가 붙은 글을 모두 고른다 (리뷰 숫자를 보기 전에 정한 규칙).
   적용일은 공지를 올린 날(UTC). 패치노트는 점검이 끝나 서버가 열릴 때 올라온다.
   적용일 당일은 전후 리뷰가 섞이므로 직전·직후 어느 쪽에도 넣지 않는다 (compare_games.change).
   목록: config/tfd_updates.csv, 패치노트 원문: data/tfd_history/notes/<버전>.json
2) 출시일부터 날짜별 추천·비추천 수를 받는다 (data/competitors/daily_2074920.csv, 있는 날짜는 다시 받지 않음).
3) 업데이트마다 직전 14일 -> 직후 7일·14일 비추천 비율과, 평소 대비 순위를 계산한다.
   출시 초기와 지금은 리뷰 양이 크게 달라서, '평소'는 그 업데이트 앞뒤 182일 안의 날짜만 쓴다.
   이번 업데이트와 기간이 겹치는 날짜는 '평소'에서 뺀다 (compare_games.rank).
결과: reports/tfd_history.csv
"""

import csv
import datetime as dt
import re

import compare_games as cg
from collect import get_json, write_json
from review_window import ROOT

APPID = "2074920"
LAUNCH = dt.date(2024, 7, 2)
WINDOW = dt.timedelta(days=182)
NOTES = ROOT / "data" / "tfd_history" / "notes"
NEWS = ("https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/"
        f"?appid={APPID}&count=1000&maxlength=0&feeds=steam_community_announcements")


def updates():
    items = get_json(NEWS)["appnews"]["newsitems"]
    found = {}
    for it in sorted(items, key=lambda x: x["date"]):
        m = re.search(r"\bUpdate (\d+\.\d+\.\d+)\b", it["title"])
        if not m or re.search(r"schedule|maintenance|notice|preview", it["title"], re.I):
            continue
        ver = m.group(1)
        if ver in found:  # 같은 버전의 글이 여러 개면 처음 올린 글을 쓴다
            continue
        posted = dt.datetime.fromtimestamp(it["date"], dt.timezone.utc).date()
        found[ver] = {"version": ver, "posted_utc": posted.isoformat(),
                      "date": posted.isoformat(), "title": it["title"], "gid": it["gid"]}
        write_json(NOTES / f"{ver}.json", it)
    return list(found.values())


def main(argv=None):
    import sys
    argv = sys.argv[1:] if argv is None else argv
    if "--keep" in argv:
        with (ROOT / "config" / "tfd_updates.csv").open(encoding="utf-8", newline="") as f:
            evs = list(csv.DictReader(f))
    else:
        evs = updates()
        with (ROOT / "config" / "tfd_updates.csv").open("w", encoding="utf-8", newline="") as f:
            w = csv.DictWriter(f, ["version", "posted_utc", "date", "title", "gid"], lineterminator="\n")
            w.writeheader()
            w.writerows(evs)
    cg.FIRST = LAUNCH
    # 그저께(UTC)까지 받는다: 한 번 받은 날짜는 다시 받지 않으니 막 끝난 날은 하루 묵혀 숫자가 다 찬 뒤 받는다.
    # 고정된 끝 날짜를 쓰면 새 업데이트의 직후 7·14일 변화가 영영 계산되지 않는다
    cg.LAST = dt.datetime.now(dt.timezone.utc).date() - 2 * cg.DAY
    rows = {d: v for d, v in cg.daily(APPID).items()
            if not any(a in ("*", APPID) and s <= d <= e for a, s, e in cg.EXCLUDE)}
    out = []
    for e in evs:
        day = dt.date.fromisoformat(e["date"])
        row = {"version": e["version"], "date": e["date"], "title": e["title"]}
        before = cg.share(rows, day - 14 * cg.DAY, 14)
        row["before_n"], row["before_pct"] = (before[1], round(before[0], 1)) if before else ("", "")
        for n in (7, 14):
            after, diff = cg.share(rows, day + cg.DAY, n), cg.change(rows, day, n)
            ok = diff is not None
            row[f"after{n}_n"] = after[1] if ok else ""
            row[f"after{n}_pct"] = round(after[0], 1) if ok else ""
            row[f"change{n}_pp"] = round(diff, 1) if ok else ""
            row[f"rank{n}"] = cg.rank(rows, day, diff, n, near=WINDOW) if ok else ""
        out.append(row)
    with (ROOT / "reports" / "tfd_history.csv").open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, out[0].keys())
        w.writeheader()
        w.writerows(out)
    print(f"업데이트 {len(out)}건, 날짜 {len(rows)}일 -> reports/tfd_history.csv")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
