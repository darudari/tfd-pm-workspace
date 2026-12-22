"""매일 보는 운영 대시보드 (시험판).

사용법:  python scripts/make_dashboard.py

data/ 에 쌓인 수집 결과를 읽어 docs/dashboard/ 를 만든다.
  - index.html  : 대시보드 (데이터가 안에 들어 있어 파일만 열어도 보임)
  - summary.json, reviews.json : 오른쪽 챗봇이 읽는 데이터 (VOC 챗봇과 같은 형식)
챗봇은 claude.ai 페이지(아티팩트)로 올렸을 때만 답한다. 파일로 열면 대시보드만 보인다.
  - 오늘 숫자: 동시접속자, Steam 전체 평가, 최근 7일 비추천 비율, 최신 업데이트 경과일, 수집 상태
  - 최근 90일 리뷰 추이 (data/steam/reviews/)
  - 상위 파티 계승자 사용 비율 (data/leaderboard/, 넥슨 오픈 API)
  - 루트슈터 5종과 변화율 비교: reports/rivals.json (scripts/rival.py 가 만듦)
  - 구간 비교: scripts/stats.py (통계·마일스톤·구간 설정은 config/stats.csv, milestones.csv, stat_windows.csv)
  - 최근 비추천 리뷰, 최근 Steam 공지, 수집 기록

리뷰 원문이 들어가므로 만든 파일은 공개 저장소나 "링크 있는 누구나" 공유에 올리지 않는다.
표준 라이브러리만 사용한다.
"""

import datetime as dt
import json
import shutil
from collections import defaultdict

import pipeline_status
import stats as stats_layer
from common import DATA, KST, ROOT, daily_picks, kst_day, read_csv, read_json

DAYS = 90            # 리뷰 추이에 보여줄 날짜 수
RECENT_NEG = 8       # 최근 비추천 리뷰 몇 건
NEWS_N = 8           # 최근 공지 몇 건


def reviews():
    rows = []
    for path in sorted((DATA / "steam" / "reviews").glob("*.json")):
        for rid, r in read_json(path, {}).items():
            rows.append({**r, "id": rid, "day": kst_day(r["created"])})
    return rows


def daily_reviews(rows, today):
    start = today - dt.timedelta(days=DAYS - 1)
    c = defaultdict(lambda: [0, 0])
    for r in rows:
        if start <= r["day"] <= today:
            c[r["day"]][0 if r.get("voted_up") else 1] += 1
    return [[(start + dt.timedelta(days=i)).isoformat(), *c[start + dt.timedelta(days=i)]] for i in range(DAYS)]


def news():
    items = []
    for path in (DATA / "steam" / "news").glob("*.json"):
        n = read_json(path, {})
        items.append({"date": dt.datetime.fromtimestamp(int(n["date"]), KST).strftime("%Y-%m-%d %H:%M"),
                      "title": n.get("title", ""), "label": n.get("feedlabel", ""), "url": n.get("url", "")})
    return sorted(items, key=lambda x: x["date"], reverse=True)[:NEWS_N]


TOPICS = {  # 비추천 리뷰 낱말 묶음 (한국어·영어). 미리 계산하는 답에만 쓰는 간단한 낱말 세기
    "반복 파밍·그라인드": ["grind", "farm", "repetitive", "파밍", "반복", "노가다"],
    "과금·가격": ["p2w", "pay to win", "pay2win", "money", "price", "expensive", "cash", "과금", "비싸", "현질"],
    "버그·서버·최적화": ["bug", "crash", "server", "lag", "stutter", "fps", "버그", "튕", "렉", "최적화"],
    "콘텐츠 부족·지루함": ["content", "boring", "nothing to do", "dead game", "지루", "콘텐츠", "할 게 없"],
    "배틀패스·시즌": ["battle pass", "battlepass", "season", "배틀패스", "시즌"],
    "밸런스·너프": ["balance", "nerf", "op ", "너프", "밸런스"],
}


VETERAN_MIN = 100 * 60


def topic_hits(r):
    t = (r.get("review") or "").lower()
    return [k for k, ws in TOPICS.items() if any(w in t for w in ws)]


def update_compare(rows, updates, today):
    """업데이트마다 직전 14일 vs 직후 14일 (적용일 당일은 뺌, 한국 날짜). 리뷰 원문이 있는 업데이트만."""
    first = min((r["day"] for r in rows), default=today)
    out = []
    for ver, date, season in updates:
        d = dt.date.fromisoformat(date)
        if d - dt.timedelta(days=14) < first or d >= today:
            continue
        b = [r for r in rows if d - dt.timedelta(days=14) <= r["day"] < d]
        a = [r for r in rows if d < r["day"] <= d + dt.timedelta(days=14)]
        after_days = (min(today, d + dt.timedelta(days=15)) - d).days - 1
        side = {}
        for name, xs, days in (("before", b, 14), ("after", a, max(1, after_days))):
            neg = [r for r in xs if not r.get("voted_up")]
            tc = {k: 0 for k in TOPICS}
            for r in neg:
                for k in topic_hits(r):
                    tc[k] += 1
            side[name] = {"n": len(xs), "neg": len(neg), "neg_pct": round(len(neg) * 100 / len(xs), 1) if xs else None,
                          "per_day": round(len(xs) / days, 1), "veteran_pct": round(sum((r.get("playtime_at_review_min") or 0) >= VETERAN_MIN for r in neg) * 100 / len(neg), 1) if neg else None,
                          "topics": {k: round(v * 100 / len(neg), 1) if neg else 0 for k, v in tc.items()}, "topic_n": tc}
        rise = sorted(TOPICS, key=lambda k: side["after"]["topics"][k] - side["before"]["topics"][k], reverse=True)
        quotes = []
        for k in rise[:2]:
            cand = [r for r in a if not r.get("voted_up") and k in topic_hits(r) and 40 <= len(r.get("review") or "") <= 1200]
            for r in [c for c in sorted(cand, key=lambda r: -(r.get("votes_up") or 0)) if c["id"] not in {q["id"] for q in quotes}][:2]:
                quotes.append({"topic": k, "id": r["id"], "date": r["day"].isoformat(), "lang": r.get("language"),
                               "text": " ".join((r.get("review") or "").split())[:200]})
        out.append({"version": ver, "date": date, "season": season, "after_days": after_days, **side, "rise": rise[:3], "quotes": quotes})
    return out



STREAM_KEEP = 20  # 유튜브 반응 화면에 남길 방송 수


def stream_reactions():
    """game-reaction-analyzer 리포트를 최신순으로 모아 대시보드용으로 줄인다. 없으면 None.
    데모 방송은 빼고, 같은 방송을 여러 번 봤으면 최신 기록만 남긴다."""
    files = sorted((ROOT / "game-reaction-analyzer" / "reports").glob("*/data.json"))
    if not files:
        return None
    d = read_json(files[-1])
    out, seen = [], set()
    for day, st in ((f.parent.name[:8], st) for f in reversed(files) for st in read_json(f).get("streams", [])):
        s = st["summary"]
        if s["video_id"] in seen or s["title"].startswith("[데모]"):
            continue
        if len(out) >= STREAM_KEEP:
            break
        seen.add(s["video_id"])
        out.append({
            "date": f"{day[:4]}-{day[4:6]}-{day[6:]}",
            "video_id": s["video_id"], "title": s["title"], "channel": s["channel"],
            "minutes": s["minutes_observed"], "chats": s["total_chats"], "chatters": s["unique_chatters"],
            "avg_viewers": s["avg_viewers"], "peak_viewers": s["peak_viewers"],
            "pos": s["pos_ratio"], "neg": s["neg_ratio"], "hype": s["hype_ratio"], "question": s["question_ratio"],
            "categories": s["categories"], "words": s["top_words"][:12],
            "timeline": [[r["minute"], r["chats"], r["viewers"], r["neg_ratio"]] for r in st["timeline"]],
            "moments": [{"label": m["label"], "kind": m["kind"], "detail": m["detail"], "start": m["start"],
                         "keywords": m["keywords"][:5], "samples": m["samples"][:3]} for m in st["moments"]],
        })
    return {"generated": d.get("generated"), "engine": d.get("summary_engine"), "summary": d.get("summary", ""),
            "demo": False,
            "source": str(files[-1].relative_to(ROOT)).replace("\\", "/"), "streams": out}

def faq(payload, rows, summary, rivals):
    """고정 질문의 답을 미리 계산한다. 출처(리뷰 id)는 실제 데이터에서 고른 것만 쓴다."""
    out = []
    t = payload["tiles"]
    out.append({"q": "오늘 한눈에 요약해 줘", "a": t["summary"], "src": "대시보드 숫자"})
    m = payload["measured"]
    if m:
        out.append({"q": f"가장 최근에 잰 업데이트({m['version']}) 반응은?",
                    "a": f"{m['version']}({m['date']}) 직전 14일 비추천 {m['before_pct']}% → 직후 7일 {m['after7_pct']}%({float(m['change7_pp']):+.1f}%p), "
                         f"14일 {m['after14_pct']}%. 같은 게임의 다른 날짜와 비교한 '평소 대비 순위'는 7일 {m['rank7']} / 14일 {m['rank14']}입니다"
                         f"{' (둘 다 90 이상이라 평소보다 나빠진 것으로 봅니다)' if int(m['rank7'] or 0) >= 90 and int(m['rank14'] or 0) >= 90 else ''}.",
                    "src": f"요약: 업데이트 {m['version']}"})
    since = (dt.date.fromisoformat(payload["today"]) - dt.timedelta(days=30)).isoformat()
    neg = [r for r in rows if not r.get("voted_up") and r["day"].isoformat() >= since]
    counts, used = [], set()
    hits = {t: [r for r in neg if t in topic_hits(r)] for t in TOPICS}
    for topic in sorted(hits, key=lambda t: -len(hits[t])):
        ex = [r for r in sorted(hits[topic], key=lambda r: -(r.get("votes_up") or 0)) if r["id"] not in used]
        if ex:
            used.add(ex[0]["id"])
            counts.append((topic, len(hits[topic]), ex[0]["id"]))
    if neg:
        out.append({"q": "최근 30일 비추천 리뷰는 주로 무슨 얘기야?",
                    "a": f"최근 30일 비추천 {len(neg)}건 중 낱말 검색 기준으로 " + ", ".join(f"{k} {n}건(예: 리뷰#{i})" for k, n, i in counts[:4])
                         + ". 한 리뷰가 여러 묶음에 들어갈 수 있고, 낱말 검색이라 대략적인 숫자입니다.",
                    "src": "리뷰 원문 낱말 검색", "ids": [i for _, _, i in counts[:4]]})
    lb = payload["picks"]
    board = next((b for b in lb if "요격전 4" in b), None)
    if board:
        days = sorted(lb[board]); last, first = lb[board][days[-1]], lb[board][days[0]]
        top = sorted(last["pick"].items(), key=lambda kv: -kv[1])[:3]
        out.append({"q": "상위 파티 메타는 얼마나 쏠려 있어?",
                    "a": f"{board} 상위 {last['n']}팀 중 " + ", ".join(f"{k} {v:.0f}%" for k, v in top)
                         + f"가 들어 있습니다({days[-1]}). {days[0]}보다 1위는 {top[0][1] - first['pick'].get(top[0][0], 0):+.0f}%p. 모은 날이 {len(days)}일이라 아직 추세는 아닙니다.",
                    "src": "넥슨 오픈 API 리더보드"})
    if rivals and len(rivals.get("games", [])) > 1:
        g = rivals["games"]
        ok = [x for x in g[1:] if x.get("median_change14_pp") is not None]
        out.append({"q": "다른 루트슈터와 비교하면 업데이트 반응은 어때?",
                    "a": f"최근 1년 업데이트 뒤 14일 비추천 변화(중앙값): TFD {g[0]['median_change14_pp']:+}%p" if g[0].get("median_change14_pp") is not None else "TFD 값 없음",
                    "src": "Steam 일별 리뷰 수"})
        out[-1]["a"] += ", " + ", ".join(f"{x['name']} {x['median_change14_pp']:+}%p" for x in ok) + ". 규모가 달라 변화율만 비교합니다." if ok else ". 비교 게임 값은 아직 없습니다."
    return out


def main():
    now = dt.datetime.now(KST)
    last_run = read_json(DATA / "last_run.json", {})
    run_log = read_csv(DATA / "run_log.csv")[-10:][::-1]
    steam = read_csv(DATA / "steam" / "daily_summary.csv")
    summary = read_json(ROOT / "reports" / "summary.json", {})
    updates = [[u["version"], u["date"], bool(u.get("season_start"))] for u in summary.get("updates", [])]
    if not updates:
        updates = [[u["version"], u["date"], False] for u in read_csv(ROOT / "config" / "tfd_updates.csv")]

    rows = reviews()
    today = max((r["day"] for r in rows), default=now.date())
    daily = daily_reviews(rows, today)
    neg = sorted((r for r in rows if not r.get("voted_up")), key=lambda r: int(r["created"]), reverse=True)[:RECENT_NEG]
    neg = [{"id": r["id"], "date": dt.datetime.fromtimestamp(int(r["created"]), KST).strftime("%m-%d %H:%M"),
            "lang": r.get("language", ""), "hours": round((r.get("playtime_at_review_min") or 0) / 60),
            "text": " ".join((r.get("review") or "").split())[:240]} for r in neg]

    summary_all = read_json(ROOT / "reports" / "summary.json", {}) or {}
    rivals = read_json(ROOT / "reports" / "rivals.json")
    # 게임별 이미지: docs/dashboard/img/<appid>.jpg|png|webp 를 넣으면 카드에 뜸 (없으면 빈 자리)
    for g in (rivals or {}).get("games", []):
        for ext in ("jpg", "png", "webp"):
            if (ROOT / "docs" / "dashboard" / "img" / f"{g['appid']}.{ext}").exists():
                g["image"] = f"img/{g['appid']}.{ext}"
                break
    measured = next((u for u in reversed(summary_all.get("updates", [])) if u.get("rank7")), None)
    daily_hist = read_csv(DATA / "competitors" / "daily_2074920.csv")
    run_days = sorted({r["run_at_kst"][:10] for r in read_csv(DATA / "run_log.csv")})
    payload = {
        "built": now.strftime("%Y-%m-%d %H:%M"), "today": today.isoformat(), "last_run": last_run,
        "run_log": run_log, "steam": steam, "updates": updates, "daily": daily,
        "picks": daily_picks(), "neg": neg, "news": news(), "stats": stats_layer.build(),
        "rival": rivals, "measured": measured,
        "totals": {"games": 1 + len(read_csv(ROOT / "config" / "rivals.csv")),
                   "reviews_counted": sum(int(r["up"]) + int(r["down"]) for r in daily_hist),
                   "reviews_text": len(rows), "days_counted": len(daily_hist),
                   "updates": len(read_csv(ROOT / "config" / "tfd_updates.csv")),
                   "run_days": len(run_days), "first_run": run_days[0] if run_days else None},
        "stream": stream_reactions(),
        "live": read_json(DATA / "youtube_live.json"),
        "bungie": read_json(max((DATA / "rivals" / "1085660" / "bungie").glob("20*.json"), default=ROOT / "none")),
    }
    steam = payload["steam"]
    s1 = steam[-1] if steam else {}
    week = [d for d in daily[-8:-1]]
    up, down = sum(d[1] for d in week), sum(d[2] for d in week)
    payload["tiles"] = {"summary": (f"마지막 수집 {last_run.get('run_at_kst', '')[:16].replace('T', ' ')} {'정상' if last_run.get('status') == 'success' else '확인 필요'}. "
                                    f"동접 {int(s1.get('current_players') or 0):,}명(수집 순간), 어제까지 7일 비추천 {down * 100 / max(1, up + down):.1f}%({up + down}건). "
                                    f"최신 업데이트 {updates[-1][0] if updates else '-'}({updates[-1][1] if updates else '-'}).")}
    payload["compare"] = update_compare(rows, updates, today)
    # 주별 추천·비추천 (최근 52주, 일별 집계 표 + 그 뒤는 원문으로 채움)
    byday = {r["date"]: (int(r["up"]), int(r["down"])) for r in daily_hist}
    for dd, u, n in daily:
        byday.setdefault(dd, (u, n))
    weeks = {}
    for dd, (u, n) in byday.items():
        y, w, _ = dt.date.fromisoformat(dd).isocalendar()
        k = dt.date.fromisocalendar(y, w, 1).isoformat()
        weeks.setdefault(k, [0, 0]); weeks[k][0] += u; weeks[k][1] += n
    payload["weekly"] = [[k, *v] for k, v in sorted(weeks.items())][-53:-1]  # 이번 주는 덜 찼으니 뺀다
    payload["pipeline"] = pipeline_status.build()
    (DATA / "pipeline_status.json").write_text(json.dumps(payload["pipeline"], ensure_ascii=False, indent=1), encoding="utf-8")
    payload["faq"] = faq(payload, rows, summary_all, rivals)
    dump = json.dumps(payload, ensure_ascii=False).replace("<", "\\u003c")
    ui = ROOT / "scripts" / "dashboard_ui"
    out = ROOT / "docs" / "dashboard"
    out.mkdir(parents=True, exist_ok=True)
    # 화면(UI)과 데이터를 나눈다: dashboard.json 은 다른 앱도 그대로 읽을 수 있는 데이터, index.html 은 파일로 열어도 보이게 같은 데이터를 품는다
    (out / "dashboard.json").write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    (out / "index.html").write_text((ui / "index.html").read_text(encoding="utf-8").replace("__DATA__", dump), encoding="utf-8")
    for name in ("app.js", "style.css"):
        shutil.copy(ui / name, out / name)
    if (ROOT / "reports" / "summary.json").exists():
        shutil.copy(ROOT / "reports" / "summary.json", out / "summary.json")
    lines = [json.dumps({"id": r["id"], "d": r["day"].isoformat(), "up": bool(r.get("voted_up")),
                         "lang": r.get("language"), "h": (r.get("playtime_at_review_min") or 0) // 60,
                         "t": r.get("review") or ""}, ensure_ascii=False) for r in sorted(rows, key=lambda r: r["day"])]
    (out / "reviews.json").write_text("[\n" + ",\n".join(lines) + "\n]\n", encoding="utf-8")
    print(f"docs/dashboard/: 리뷰 {len(rows)}건, 리더보드 표 {len(payload['picks'])}개, 공지 {len(payload['news'])}건")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
