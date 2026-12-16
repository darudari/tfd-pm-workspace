"""통계 구간 (시험판): 이름 붙인 통계를 마일스톤 사이 구간마다 계산한다.

사용법:  python scripts/stats.py        -> reports/stats.json
(make_dashboard.py 가 자동으로 불러 쓰므로 따로 안 돌려도 된다.)

생각한 구조 (Epic Online Services의 Stats·통계 마일스톤을 참고해 우리 데이터에 맞게 줄임)
  1) 통계 (config/stats.csv)
     매일 쌓이는 값에 이름을 붙이고, 구간 안에서 어떻게 모을지(sum, avg, max, ratio) 정한다.
     ratio 는 source 에 "분자/분모" 처럼 다른 통계 id 두 개를 적는다.
  2) 마일스톤 (날짜에 붙인 이름)
     - 업데이트: config/tfd_updates.csv 에서 자동 (id = u1.4.11)
     - 그 밖의 날: config/milestones.csv (스팀 어워드 기간, 수집 시작일 등)
     - now: 마지막 데이터 다음 날
     같은 날짜는 마일스톤 하나만 쓴다 (여러 구간이 재사용).
  3) 구간 (config/stat_windows.csv)
     시작 마일스톤 ~ 끝 마일스톤. 시작일은 포함, 끝일은 뺀다 [start, end).
     auto=update 줄은 "업데이트 사이 구간"을 자동으로 만든다 (u1.4.9 ~ u1.4.11 ...).
  4) 계승자 사용 비율 (리더보드)
     표마다, 구간 안 날짜들의 '상위 파티 중 그 계승자가 들어간 비율'을 평균한다.

데이터가 없는 날은 계산에서 빠지고, 구간마다 실제로 쓴 날짜 수(days)를 함께 적는다.
표준 라이브러리만 사용한다.
"""

import datetime as dt
import json
from collections import defaultdict

from common import CONFIG, DATA, KST, ROOT, daily_picks as picks_by_day, read_csv, read_json


# ---------- 1) 매일 값 (원천 데이터 -> 날짜별 숫자) ----------
def daily_sources():
    src = defaultdict(dict)  # source -> {날짜: 값}
    # 리뷰: 오래된 기록은 compare_games.py 가 만든 일별 표, 최근은 수집한 리뷰 원본으로 채운다
    for r in read_csv(DATA / "competitors" / "daily_2074920.csv"):
        src["steam_reviews_up"][r["date"]] = int(r["up"])
        src["steam_reviews_down"][r["date"]] = int(r["down"])
    raw = defaultdict(lambda: [0, 0])
    for path in sorted((DATA / "steam" / "reviews").glob("*.json")):
        for r in read_json(path, {}).values():
            raw[dt.datetime.fromtimestamp(int(r["created"]), KST).date().isoformat()][0 if r.get("voted_up") else 1] += 1
    for day, (up, down) in raw.items():
        if day not in src["steam_reviews_up"]:
            src["steam_reviews_up"][day] = up
            src["steam_reviews_down"][day] = down
    src["steam_reviews_all"] = {d: v + src["steam_reviews_down"][d] for d, v in src["steam_reviews_up"].items()}
    for r in read_csv(DATA / "steam" / "daily_summary.csv"):
        src["steam_ccu"][r["date"]] = int(r["current_players"])
    for path in (DATA / "steam" / "news").glob("*.json"):
        n = read_json(path, {})
        day = dt.datetime.fromtimestamp(int(n["date"]), KST).date().isoformat()
        src["steam_news"][day] = src["steam_news"].get(day, 0) + 1
    # 비교 게임 (scripts/rival.py 가 모은 날짜별 수)
    for g in read_csv(CONFIG / "rivals.csv"):
        k = g["short"].lower()
        for r in read_csv(DATA / "rivals" / g["appid"] / "daily_reviews.csv"):
            src[f"{k}_reviews_down"][r["date"]] = int(r["down"])
            src[f"{k}_reviews_all"][r["date"]] = int(r["up"]) + int(r["down"])
    return src


def stat_defs():
    """config/stats.csv + 비교 게임마다 '비추천 비율' 통계를 자동으로 붙인다 (규모가 달라 비율만)."""
    defs = read_csv(CONFIG / "stats.csv")
    for g in read_csv(CONFIG / "rivals.csv"):
        k = g["short"].lower()
        if not read_csv(DATA / "rivals" / g["appid"] / "daily_reviews.csv"):
            continue
        defs += [{"id": f"{k}_reviews", "label": f"{g['short']} 리뷰 수", "unit": "건", "source": f"{k}_reviews_all", "agg": "sum", "description": g["name"], "hidden": "1"},
                 {"id": f"{k}_negative", "label": f"{g['short']} 비추천 수", "unit": "건", "source": f"{k}_reviews_down", "agg": "sum", "description": g["name"], "hidden": "1"},
                 {"id": f"{k}_negative_rate", "label": f"{g['name']} 비추천 비율", "unit": "%", "source": f"{k}_negative/{k}_reviews", "agg": "ratio", "description": "규모가 달라 비율로만 비교"}]
    return defs


def daily_picks():
    """표 -> 날짜 -> {계승자: %}, 표 -> 날짜 -> 파티 수 (common.daily_picks 를 구간 계산용 모양으로)"""
    picks, sizes = defaultdict(dict), defaultdict(dict)
    for board, byday in picks_by_day().items():
        for day, v in byday.items():
            picks[board][day], sizes[board][day] = v["pick"], v["n"]
    return picks, sizes


# ---------- 2) 마일스톤 ----------
def milestones(last_day):
    out = {}
    season = {u["version"]: bool(u.get("season_start")) for u in (read_json(ROOT / "reports" / "summary.json", {}) or {}).get("updates", [])}
    for u in read_csv(CONFIG / "tfd_updates.csv"):
        out["u" + u["version"]] = {"date": u["date"], "label": u["version"] + (" (시즌 시작)" if season.get(u["version"]) else ""), "kind": "업데이트"}
    for m in read_csv(CONFIG / "milestones.csv"):
        out[m["id"]] = {"date": m["date"], "label": m["label"], "kind": m.get("kind") or "기타", "note": m.get("note") or ""}
    # 비교 게임 업데이트: rival.py 가 공지 제목으로 자동 분류한 것 (id = d2:날짜)
    try:
        import rival
        for g in read_csv(CONFIG / "rivals.csv"):
            news = read_csv(DATA / "rivals" / g["appid"] / "news_index.csv")
            for u in rival.updates_of(g["appid"], news):
                out.setdefault(f"{g['short'].lower()}:{u['date']}", {"date": u["date"], "label": f"{g['short']} {u['title']}"[:80], "kind": "비교 게임 업데이트"})
    except Exception as e:  # 비교 게임 데이터가 없어도 우리 게임 통계는 계산한다
        print(f"비교 게임 마일스톤 건너뜀: {e}")
    out["now"] = {"date": (dt.date.fromisoformat(last_day) + dt.timedelta(days=1)).isoformat(), "label": "오늘(마지막 데이터 다음 날)", "kind": "기타"}
    return dict(sorted(out.items(), key=lambda kv: kv[1]["date"]))


# ---------- 3) 구간 ----------
def windows(ms):
    out = []
    for w in read_csv(CONFIG / "stat_windows.csv"):
        if w.get("auto") == "update":
            ups = [k for k, m in ms.items() if m["kind"] == "업데이트"]
            for a, b in zip(ups, ups[1:] + ["now"]):
                out.append({"id": f"{a}~{b}", "label": f"{ms[a]['label']} 이후", "start": a, "end": b, "group": w["label"]})
        else:
            out.append({"id": w["id"], "label": w["label"], "start": w["start"], "end": w["end"], "group": "직접 정한 구간"})
    return out


def aggregate(values, agg):
    if not values:
        return None
    return {"sum": sum(values), "avg": sum(values) / len(values), "max": max(values)}[agg]


def build():
    src = daily_sources()
    picks, sizes = daily_picks()
    last_day = max(src["steam_reviews_all"])
    ms = milestones(last_day)
    defs = stat_defs()
    result = []
    for w in windows(ms):
        if w["start"] not in ms or w["end"] not in ms:
            continue
        s, e = ms[w["start"]]["date"], ms[w["end"]]["date"]
        vals, days = {}, {}
        for d in defs:
            if d["agg"] == "ratio":
                continue
            # 리뷰처럼 매일 있는 값은 빈 날을 0이 아니라 '데이터 없음'으로 둔다. 공지는 없는 날 = 0건
            series = src.get(d["source"], {})
            xs = [v for day, v in series.items() if s <= day < e]
            if d["source"] == "steam_news" and series and e > min(series):
                xs = xs or [0]  # 공지 수집을 시작한 뒤라면 없는 날 = 0건
            vals[d["id"]] = aggregate(xs, d["agg"])
            days[d["id"]] = len({day for day in series if s <= day < e}) if d["source"] != "steam_news" else None
        for d in defs:
            if d["agg"] == "ratio":
                num, den = d["source"].split("/")
                vals[d["id"]] = vals[num] * 100 / vals[den] if vals.get(num) is not None and vals.get(den) else None
                days[d["id"]] = days.get(den)
        pk = {}
        for board, byday in picks.items():
            ds = [day for day in byday if s <= day < e]
            if not ds:
                continue
            allnames = {k for day in ds for k in byday[day]}
            avg = {k: round(sum(byday[day].get(k, 0) for day in ds) / len(ds), 1) for k in allnames}
            pk[board] = {"days": len(ds), "teams": round(sum(sizes[board][day] for day in ds) / len(ds)),
                         "top": sorted(avg.items(), key=lambda kv: -kv[1])[:15]}
        result.append({**w, "from": s, "to": e, "length": (dt.date.fromisoformat(e) - dt.date.fromisoformat(s)).days,
                       "values": {k: (round(v, 1) if isinstance(v, float) else v) for k, v in vals.items()},
                       "days": days, "picks": pk})
    used = sorted({x for w in result for x in (w["start"], w["end"])}, key=lambda k: ms[k]["date"])
    return {"built_at_kst": dt.datetime.now(KST).strftime("%Y-%m-%d %H:%M"), "last_day": last_day,
            "stats": defs, "milestones": ms, "milestones_used": used,
            "unique_dates": len({ms[k]["date"] for k in used}), "windows": result}


def main():
    out = build()
    path = ROOT / "reports" / "stats.json"
    path.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"reports/stats.json: 통계 {len(out['stats'])}개, 구간 {len(out['windows'])}개, "
          f"마일스톤 {len(out['milestones_used'])}개(고유 날짜 {out['unique_dates']}개)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
