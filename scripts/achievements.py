"""Steam 업적 달성률로 유저가 어디까지 플레이하는지(행동)를 본다. 리뷰(말)와 짝을 이루는 자료다.

사용법:  python scripts/achievements.py [업적 데이터 폴더]
  폴더 기본값: ../steam-achievement-tracker-new/data (공개 저장소가 매일 쌓는 업적 달성률)

1) 퍼스트 디센던트 업적을 달성률 순으로 줄 세운다. 순서대로 읽으면 유저가 어느 단계에서 많이 멈추는지 보인다.
   첫 수집일과 마지막 수집일의 달성률 차이(%p)도 적어, 업데이트 뒤 어떤 업적이 빨리 오르는지 본다.
2) 업적이 있는 모든 수집 게임과 비교한다: 가장 쉬운 업적 달성률(사실상 '시작한 비율')과 중앙값.
   중앙값 / 가장 쉬운 업적 = 시작한 유저 중 업적의 절반 수준까지 가는 정도.
달성률은 Steam이 주는 전체 유저 기준 값이라 개인 정보는 없다.
결과: reports/achievements_tfd.csv, reports/achievements_compare.csv
"""

import csv
import statistics as st
import sys
from pathlib import Path

from review_window import ROOT

APPID = "2074920"
COMPETITORS = {"578080", "230410"}  # PUBG, Warframe (THE FINALS, Apex는 Steam 업적이 없음)


def read(path):
    with path.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def main():
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT.parent / "steam-achievement-tracker-new" / "data"
    info = {(r["app_id"], r["achievement_id"]): r for r in read(src / "achievements.csv") if r["active"] == "1"}
    names = {r["app_id"]: r["name"] for r in read(src / "game_info.csv")}
    snaps = sorted((src / "snapshots").glob("*.csv"))
    pct = {}  # (app, 업적) -> {날짜: 달성률}
    for p in snaps:
        for r in read(p):
            if (r["app_id"], r["achievement_id"]) in info:
                pct.setdefault((r["app_id"], r["achievement_id"]), {})[p.stem] = float(r["percent"])

    tfd = []
    for (app, aid), by_day in pct.items():
        if app != APPID:
            continue
        first, last = min(by_day), max(by_day)
        a = info[(app, aid)]
        tfd.append({"achievement_id": aid, "name": a["display_name"], "description": a["description"].strip(),
                    "percent": by_day[last], "first_date": first, "last_date": last,
                    "change_pp": round(by_day[last] - by_day[first], 1)})
    tfd.sort(key=lambda r: -r["percent"])
    with (ROOT / "reports" / "achievements_tfd.csv").open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, ["rank", *tfd[0]])
        w.writeheader()
        w.writerows({"rank": i, **r} for i, r in enumerate(tfd, 1))

    games = {}
    for (app, _), by_day in pct.items():
        games.setdefault(app, []).append(by_day[max(by_day)])
    rows = []
    for app, vals in games.items():
        top, med = max(vals), st.median(vals)
        rows.append({"app_id": app, "game": names.get(app, app), "achievements": len(vals), "easiest_pct": top,
                     "median_pct": round(med, 1), "median_vs_easiest": round(med / top, 2) if top else "",
                     "group": "우리 게임" if app == APPID else "경쟁작" if app in COMPETITORS else ""})
    rows.sort(key=lambda r: -(r["median_vs_easiest"] or 0))
    for i, r in enumerate(rows, 1):
        r["rank"] = i
    with (ROOT / "reports" / "achievements_compare.csv").open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, ["rank", "app_id", "game", "group", "achievements",
                               "easiest_pct", "median_pct", "median_vs_easiest"])
        w.writeheader()
        w.writerows(rows)

    me = next(r for r in rows if r["app_id"] == APPID)
    print(f"수집일 {snaps[0].stem} ~ {snaps[-1].stem} ({len(snaps)}일), 업적 있는 게임 {len(rows)}개")
    print(f"퍼스트 디센던트: 업적 {me['achievements']}개, 가장 쉬운 업적 {me['easiest_pct']}%, "
          f"중앙값 {me['median_pct']}% -> 비율 {me['median_vs_easiest']} ({len(rows)}개 중 {me['rank']}위)")
    for r in rows:
        if r["group"] == "경쟁작":
            print(f"  {r['game']}: 가장 쉬운 업적 {r['easiest_pct']}%, 중앙값 {r['median_pct']}% "
                  f"-> 비율 {r['median_vs_easiest']} ({r['rank']}위)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
