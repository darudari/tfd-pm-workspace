"""비교 루트슈터 수집 + 우리 게임과 '변화율'로 비교 (시험판).

비교 게임 목록: config/rivals.csv (Destiny 2, Warframe, The Division 2, Borderlands 4, Once Human)

사용법:  python scripts/rival.py            (처음엔 1년치 받느라 3~5분, 다음부터는 새 날짜만)
         python scripts/rival.py --offline  (받지 않고 있는 데이터로 계산만)

규모가 다른 게임이라 절대값(동접, 리뷰 수)이 아니라 변화율만 비교한다.
  1) 업데이트 주기: 공지 제목으로 업데이트·핫픽스를 자동 분류해 최근 1년 간격을 잰다
  2) 업데이트 반응: 업데이트마다 직전 14일 -> 직후 7일·14일 비추천 비율 변화(%p), 리뷰 수 변화(배)
     (적용일 당일은 양쪽에서 뺀다. compare_games.py 와 같은 규칙)
  3) 업적: Steam 전체 유저 업적 달성률(키 불필요)을 하루 한 번 저장. 진행·잔존의 대략적인 지표.
     게임마다 업적 설계가 달라 '1등 업적 비율'(게임을 조금이라도 해 본 사람의 근사치)과 중앙값만 비교한다.
  4) 동접: Steam API는 '지금 동접'만 줘서 하루 한 번 쌓는다. 쌓인 날이 적으면 회복일은 계산하지 않는다.

저장 (리뷰 원문은 받지 않는다: 날짜별 추천·비추천 수만)
  data/rivals/<appid>/daily_reviews.csv   날짜(UTC), 추천, 비추천
  data/rivals/<appid>/news_index.csv      공지 날짜·제목·분류 (본문 없음)
  data/rivals/<appid>/daily_summary.csv   날짜, 수집 시각, 동접
  data/rivals/<appid>/achievements.csv    날짜, 업적 id, 전체 유저 달성률(%)
  data/rivals/2074920/news_index.csv      우리 게임 공지도 1년치 같은 방식으로 (주기 비교용)
결과: reports/rivals.json  (make_dashboard.py, stats.py 가 읽음)

업데이트 분류가 틀리면 data/rivals/<appid>/news_index.csv 를 config/rival_updates_<appid>.csv 로
복사해 kind 열(update / hotfix / 빈칸)을 고치면 그 파일을 우선 쓴다.
표준 라이브러리만 사용한다.
"""

import csv
import datetime as dt
import json
import re
import sys
import time
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

OURS = {"appid": "2074920", "name": "퍼스트 디센던트"}
YEAR = 365
DAY = dt.timedelta(days=1)
TODAY = dt.datetime.now(dt.timezone.utc).date()
START = TODAY - dt.timedelta(days=YEAR + 30)  # 1년 + 첫 업데이트 직전 기준선
OFFLINE = "--offline" in sys.argv
# 업데이트와 무관하게 리뷰가 몰린 기간 (compare_games.py 와 같게 유지)
EXCLUDE = [(dt.date(2025, 11, 24), dt.date(2025, 12, 1)), (dt.date(2026, 11, 23), dt.date(2026, 12, 1))]
REVIEWS_API = "https://api.steampowered.com/IUserReviewsService/GetAppReviews/v1/?"
NEWS_API = "https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?"
ACH_API = "https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v0002/?gameid="
PLAYERS_API = "https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid="


def get_json(url):
    from collect import get_json as g  # 재시도 규칙을 collect.py 와 같이 쓴다
    return g(url)


def folder(appid):
    p = ROOT / "data" / "rivals" / appid
    p.mkdir(parents=True, exist_ok=True)
    return p


from common import read_csv  # noqa: E402  (공통 함수)


def write_csv(path, fields, rows):
    with path.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fields)
        w.writeheader()
        w.writerows(rows)


# ---------- 수집 ----------
def daily_reviews(appid, skip=()):
    """날짜(UTC)별 추천·비추천 수. 있는 날짜는 다시 받지 않고, 30일마다 중간 저장."""
    path = folder(appid) / "daily_reviews.csv"
    rows = {r["date"]: (int(r["up"]), int(r["down"])) for r in read_csv(path)}
    save = lambda: write_csv(path, ["date", "up", "down"], [{"date": d, "up": u, "down": n} for d, (u, n) in sorted(rows.items())])
    day, new = START, 0
    while not OFFLINE and day < TODAY:  # 오늘은 아직 안 끝났으니 받지 않는다
        if day.isoformat() not in rows and day not in skip:
            s = int(dt.datetime(day.year, day.month, day.day, tzinfo=dt.timezone.utc).timestamp())
            inp = {"appid": int(appid), "filter": 1, "languages": ["all"], "review_type": 0, "purchase_type": 1,
                   "num_per_page": 1, "cursor": "*", "filter_offtopic_activity": False,
                   "date_range_start": s, "date_range_end": s + 86399}
            q = get_json(REVIEWS_API + urllib.parse.urlencode({"input_json": json.dumps(inp)}))["response"]["query_summary"]
            rows[day.isoformat()] = (q.get("total_positive", 0), q.get("total_negative", 0))
            new += 1
            if new % 30 == 0:
                save()
                print(f"  {appid} 리뷰 {day} 까지")
            time.sleep(0.3)
        day += DAY
    save()
    print(f"{appid} daily_reviews: 새로 {new}일, 전체 {len(rows)}일")
    return {dt.date.fromisoformat(d): v for d, v in rows.items()}


VERSION = re.compile(r"\b(\d+\.\d+(?:\.\d+){0,2}[a-z]?)\b", re.I)


def rules(appid):
    """config/rivals.csv 의 게임별 제목 규칙(정규식). 없으면 공통 규칙."""
    for g in read_csv(ROOT / "config" / "rivals.csv"):
        if g["appid"] == appid and g.get("update_regex"):
            return re.compile(g["update_regex"], re.I), re.compile(g.get("hotfix_regex") or "hotfix", re.I)
    return None


def classify(title, appid=None):
    t = title.lower()
    rr = rules(appid) if appid else None
    if rr:
        if rr[1].search(title):
            return "hotfix"
        if re.search(r"schedule|preview|notice|known issues|coming|trailer|livestream|sale", t):
            return ""
        return "update" if rr[0].search(title) else ""
    if "hotfix" in t:
        return "hotfix"
    if re.search(r"maintenance|preview|notice|known issues|upcoming|teaser|schedule", t):
        return ""
    if re.search(r"\b(update|patch)\b", t) and VERSION.search(title):
        return "update"
    if re.search(r"patch notes|title update|\bupdate\b.*\bis (now )?live|\bnow live\b.*\bupdate\b", t):
        return "update"
    return ""


def news_index(appid):
    """공식 공지(steam_community_announcements)만, 1년치 제목·날짜·분류."""
    path = folder(appid) / "news_index.csv"
    rows = {r["gid"]: r for r in read_csv(path)}
    if not OFFLINE:
        end = None
        for _ in range(40):  # 안전장치
            q = {"appid": appid, "count": 100, "maxlength": 1, "feeds": "steam_community_announcements"}
            if end:
                q["enddate"] = end
            items = get_json(NEWS_API + urllib.parse.urlencode(q)).get("appnews", {}).get("newsitems", [])
            fresh = [i for i in items if i["gid"] not in rows]
            for i in items:
                day = dt.datetime.fromtimestamp(int(i["date"]), dt.timezone.utc).date()
                rows[i["gid"]] = {"date": day.isoformat(), "gid": i["gid"], "title": i.get("title", ""),
                                  "kind": "", "url": i.get("url", "")}
            if not items or not fresh:
                break
            oldest = min(int(i["date"]) for i in items)
            if dt.datetime.fromtimestamp(oldest, dt.timezone.utc).date() < START:
                break
            end = oldest - 1
            time.sleep(0.5)
    out = sorted(rows.values(), key=lambda r: r["date"])
    for r in out:  # 규칙을 고치면 저장된 공지도 다시 분류된다
        r["kind"] = classify(r["title"], appid)
    write_csv(path, ["date", "gid", "title", "kind", "url"], out)
    print(f"{appid} news_index: {len(out)}건 (업데이트 {sum(r['kind'] == 'update' for r in out)}, 핫픽스 {sum(r['kind'] == 'hotfix' for r in out)})")
    return out


def players(appid):
    path = folder(appid) / "daily_summary.csv"
    rows = {r["date"]: r for r in read_csv(path)}
    if not OFFLINE:
        try:
            n = get_json(PLAYERS_API + appid)["response"].get("player_count")
            kst = dt.datetime.now(dt.timezone(dt.timedelta(hours=9)))
            rows[kst.date().isoformat()] = {"date": kst.date().isoformat(), "collected_at_kst": kst.strftime("%Y-%m-%d %H:%M"), "current_players": n}
        except Exception as e:
            print(f"{appid} 동접 실패: {e}")
    out = sorted(rows.values(), key=lambda r: r["date"])
    write_csv(path, ["date", "collected_at_kst", "current_players"], out)
    return out


def achievements(appid):
    path = folder(appid) / "achievements.csv"
    rows = read_csv(path)
    today = dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).date().isoformat()
    if not OFFLINE and not any(r["date"] == today for r in rows):
        try:
            got = get_json(ACH_API + appid).get("achievementpercentages", {}).get("achievements", [])
            rows += [{"date": today, "name": a["name"], "percent": round(float(a["percent"]), 2)} for a in got]
        except Exception as e:  # 업적이 없는 게임은 403/빈 값
            print(f"{appid} 업적 없음/실패: {e}")
    write_csv(path, ["date", "name", "percent"], rows)
    if not rows:
        return {}
    last = max(r["date"] for r in rows)
    first = min(r["date"] for r in rows)
    cur = {r["name"]: float(r["percent"]) for r in rows if r["date"] == last}
    old = {r["name"]: float(r["percent"]) for r in rows if r["date"] == first}
    ps = sorted(cur.values(), reverse=True)
    top = ps[0] if ps else None
    return {"ach_date": last, "ach_count": len(ps), "ach_top_pct": round(top, 1) if top is not None else None,
            "ach_median_pct": median(ps), "ach_days": len({r["date"] for r in rows}),
            # 같은 업적들의 달성률 평균이 첫 날 대비 얼마나 올랐나 (%p). 쌓인 날이 적으면 0 근처
            "ach_change_pp": round(sum(cur[k] - old[k] for k in cur if k in old) / max(1, len([k for k in cur if k in old])), 2) if first != last else None}


# ---------- 계산 ----------
def share(rows, start, n):
    days = [start + i * DAY for i in range(n)]
    if any(d not in rows or any(a <= d <= b for a, b in EXCLUDE) for d in days):
        return None
    up, down = sum(rows[d][0] for d in days), sum(rows[d][1] for d in days)
    return (100 * down / (up + down), up + down) if up + down else None


def chart_share(rows, start, n):
    """차트용 14일 이동 비추천 비율. 스팀 어워드 기간(EXCLUDE)은 빼고 남은 날로 계산해 선이 끊기지 않게 한다.
    남은 날이 3분의 1(4일) 미만이거나 빠진 날이 있으면 None."""
    days = [start + i * DAY for i in range(n) if not any(a <= start + i * DAY <= b for a, b in EXCLUDE)]
    if len(days) < n // 3 or any(d not in rows for d in days):
        return None
    up, down = sum(rows[d][0] for d in days), sum(rows[d][1] for d in days)
    return (100 * down / (up + down), up + down) if up + down else None


def reactions(rows, updates):
    out = []
    for u in updates:
        day = dt.date.fromisoformat(u["date"])
        b = share(rows, day - 14 * DAY, 14)
        r = {"date": u["date"], "title": u["title"], "before_pct": round(b[0], 1) if b else None}
        for n in (7, 14):
            a = share(rows, day + DAY, n)
            r[f"after{n}_pct"] = round(a[0], 1) if a else None
            r[f"change{n}_pp"] = round(a[0] - b[0], 1) if a and b else None
            r[f"volume{n}_x"] = round((a[1] / n) / (b[1] / 14), 2) if a and b and b[1] else None
        # 앞뒤 14일이 비교하지 않는 기간과 겹쳐 결과가 없는 업데이트는 기다려도 나오지 않는다
        if r["change7_pp"] is None and any(s <= day + 14 * DAY and e >= day - 14 * DAY for s, e in EXCLUDE):
            r["excluded"] = True
        out.append(r)
    return out


def updates_of(appid, news, curated=None):
    """업데이트 목록. curated(우리 게임 config/tfd_updates.csv)가 있으면 그것, 없으면 공지 자동 분류.
    7일 안에 업데이트가 또 나오면 반응 기간이 겹치므로 첫 번째만 쓴다."""
    override = read_csv(ROOT / "config" / f"rival_updates_{appid}.csv")
    src = curated or [r for r in (override or news) if r.get("kind") == "update"]
    out, last = [], None
    for r in sorted(src, key=lambda r: r["date"]):
        d = dt.date.fromisoformat(r["date"])
        if d < TODAY - dt.timedelta(days=YEAR):
            continue
        if last and (d - last).days < 7:
            continue
        out.append({"date": r["date"], "title": r.get("title") or r.get("version", "")})
        last = d
    return out


def median(xs):
    xs = sorted(x for x in xs if x is not None)
    if not xs:
        return None
    m = len(xs) // 2
    return round(xs[m] if len(xs) % 2 else (xs[m - 1] + xs[m]) / 2, 1)


def summarize(name, rows, news, updates, ccu):
    gaps = [(dt.date.fromisoformat(b["date"]) - dt.date.fromisoformat(a["date"])).days for a, b in zip(updates, updates[1:])]
    since = TODAY - dt.timedelta(days=YEAR)
    hot = [r for r in news if r["kind"] == "hotfix" and r["date"] >= since.isoformat()]
    covered = min((r["date"] for r in news), default=None)
    rx = reactions(rows, updates)
    ch14 = [r["change14_pp"] for r in rx]
    # 14일 이동 비추천 비율 (차트용)
    series, d = [], START + 13 * DAY
    while d < TODAY:
        s = chart_share(rows, d - 13 * DAY, 14)
        series.append([d.isoformat(), round(s[0], 1) if s else None])
        d += DAY
    ccu_vals = [int(r["current_players"]) for r in ccu if str(r.get("current_players") or "").isdigit()]
    return {
        "name": name, "updates": len(updates), "median_gap_days": median(gaps),
        "hotfixes_year": len(hot), "news_from": covered,
        "median_change7_pp": median([r["change7_pp"] for r in rx]), "median_change14_pp": median(ch14),
        "worse14": sum(1 for c in ch14 if c is not None and c > 0), "measured14": sum(1 for c in ch14 if c is not None),
        "median_volume7_x": median([r["volume7_x"] for r in rx]),
        "ccu_days": len(ccu_vals), "ccu_last": ccu_vals[-1] if ccu_vals else None,
        "ccu_change_pct": round((ccu_vals[-1] / ccu_vals[0] - 1) * 100, 1) if len(ccu_vals) > 1 and ccu_vals[0] else None,
        "reactions": rx, "series": series,
    }


def ours_daily():
    """우리 게임 날짜(UTC)별 수: compare_games.py 의 표 + 그 뒤 날짜는 이 스크립트로 채운다."""
    rows = {}
    for r in read_csv(ROOT / "data" / "competitors" / "daily_2074920.csv"):
        rows[dt.date.fromisoformat(r["date"])] = (int(r["up"]), int(r["down"]))
    extra = daily_reviews(OURS["appid"], skip=set(rows))
    for d, v in extra.items():
        rows.setdefault(d, v)
    return rows


def rivals():
    return read_csv(ROOT / "config" / "rivals.csv")


def main():
    o_rows, o_news = ours_daily(), news_index(OURS["appid"])
    o_ccu = read_csv(ROOT / "data" / "steam" / "daily_summary.csv")
    curated = [{"date": u["date"], "title": "TFD " + u["version"]} for u in read_csv(ROOT / "config" / "tfd_updates.csv")]
    games = [{"appid": OURS["appid"], "short": "TFD", **summarize(OURS["name"], o_rows, o_news, updates_of(OURS["appid"], o_news, curated), o_ccu),
              **achievements(OURS["appid"])}]
    for g in rivals():
        a = g["appid"]
        try:
            rows, news, ccu = daily_reviews(a), news_index(a), players(a)
            games.append({"appid": a, "short": g["short"], **summarize(g["name"], rows, news, updates_of(a, news), ccu), **achievements(a)})
        except Exception as e:  # 한 게임이 실패해도 나머지는 계산한다
            print(f"{g['name']} 실패: {e}")
    out = {
        "built_at_utc": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M"), "today_utc": TODAY.isoformat(),
        "how_to_read": "규모가 달라 변화율만 비교. change = 업데이트 직후 비추천 비율 - 직전 14일 비추천 비율(%p). volume = 직후 하루 평균 리뷰 수 / 직전 하루 평균. 스팀 어워드 기간이 끼면 계산하지 않음.",
        "games": games,
    }
    path = ROOT / "reports" / "rivals.json"
    path.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    for s in games:
        print(f"{s['name']}: 업데이트 {s['updates']}건, 간격 중앙값 {s['median_gap_days']}일, 핫픽스 {s['hotfixes_year']}건, "
              f"14일 비추천 변화 중앙값 {s['median_change14_pp']}%p, 나빠짐 {s['worse14']}/{s['measured14']}")
    print(f"-> {path.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
