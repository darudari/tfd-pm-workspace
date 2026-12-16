"""수집 파이프라인 상태 (어디가 끊겼는지 한눈에).

사용법:  python scripts/pipeline_status.py   -> data/pipeline_status.json
매일 수집 뒤(GitHub Actions)와 make_dashboard.py 실행 때 자동으로 돈다.

각 단계(노드)마다 마지막으로 데이터가 생긴 날짜와 건수를 파일에서 직접 읽어 상태를 정한다.
  ok      : 기대한 주기 안에 새 데이터가 있음
  stale   : 조금 늦음 (하루 이틀 밀림)
  failed  : 오래 안 들어왔거나 마지막 실행에 오류
  off     : 아직 켜지 않음 (API 키 없음 등)
표준 라이브러리만 사용한다.
"""

import datetime as dt
import json

from common import CONFIG, DATA, KST, ROOT, read_csv, read_json


def age_status(last, ok_days=1, stale_days=3, today=None):
    if not last:
        return "failed", None
    age = (today - dt.date.fromisoformat(last[:10])).days
    return ("ok" if age <= ok_days else "stale" if age <= stale_days else "failed"), age


def latest_stem(folder, pattern="*.json"):
    files = sorted(p.stem for p in folder.glob(pattern)) if folder.exists() else []
    return (files[-1][:10] if files else None), len(files)


def build():
    now = dt.datetime.now(KST)
    today = now.date()
    last_run = read_json(DATA / "last_run.json", {}) or {}
    runs = read_csv(DATA / "run_log.csv")
    nodes = []

    def node(id, label, col, last, count, unit, src=(), ok_days=1, stale_days=3, status=None, note="", fix=""):
        st, age = age_status(last, ok_days, stale_days, today)
        nodes.append({"id": id, "label": label, "col": col, "status": status or st, "last": last, "age_days": age,
                      "count": count, "unit": unit, "from": list(src), "note": note, "fix": fix})

    # 1) 수집원
    rv = {}
    for p in sorted((DATA / "steam" / "reviews").glob("*.json")):
        rv.update(read_json(p, {}))
    seen = max((r.get("first_seen", "") for r in rv.values()), default=None)
    node("steam_reviews", "Steam 리뷰", 0, seen, len(rv), "건", fix="collect.py collect_reviews. Steam API 주소가 바뀌었는지 확인")
    news_last, news_n = latest_stem(DATA / "steam" / "news")
    node("steam_news", "Steam 공지", 0, (runs[-1]["run_at_kst"][:10] if runs and runs[-1].get("status") == "success" else news_last), news_n, "건",
         note=f"마지막 새 공지 {news_last}", fix="공지는 매일 나오지 않아서 수집 실행 날짜로 판단")
    ds = read_csv(DATA / "steam" / "daily_summary.csv")
    node("steam_ccu", "Steam 동접", 0, ds[-1]["date"] if ds else None, len(ds), "일",
         status="failed" if ds and not (ds[-1].get("current_players") or "").isdigit() else None, fix="빈 값이면 GetNumberOfCurrentPlayers 실패")
    ach = read_csv(DATA / "rivals" / "2074920" / "achievements.csv")
    node("steam_ach", "Steam 업적", 0, max((r["date"] for r in ach), default=None), len({r["name"] for r in ach}), "개 업적", fix="rival.py achievements")
    meta_n = len(list((DATA / "meta").rglob("*.json"))) if (DATA / "meta").exists() else 0
    node("nexon_meta", "넥슨 메타", 0, last_run.get("run_at_kst"), meta_n, "파일",
         status="failed" if last_run.get("metadata_invalid") else None, note=f"오늘 바뀐 파일 {last_run.get('metadata_changed', 0)}개")
    lb_last, lb_n = latest_stem(DATA / "leaderboard")
    node("nexon_lb", "넥슨 리더보드", 0, lb_last, last_run.get("leaderboard_files_today", 0), "개 표/일", note=f"쌓인 날 {lb_n}일",
         fix="NEXON_API_KEY 시크릿 확인 (만료·한도)")
    rivals = read_csv(CONFIG / "rivals.csv")
    rlast = []
    for g in rivals:
        rows = read_csv(DATA / "rivals" / g["appid"] / "daily_reviews.csv")
        rlast.append((g["short"], rows[-1]["date"] if rows else None))
    worst = min((d for _, d in rlast if d), default=None)
    missing = [s for s, d in rlast if not d]
    # 일별 리뷰 수는 '어제까지'만 받으므로 하루 늦은 것이 정상
    node("rivals", "루트슈터 5종", 0, worst, len(rivals) - len(missing), f"/{len(rivals)}개 게임",
         ok_days=2, stale_days=4, status="failed" if missing and len(missing) == len(rivals) else None,
         note=("아직 없음: " + ", ".join(missing)) if missing else "가장 늦은 게임 기준", fix="python scripts/rival.py")
    bg_last, bg_n = latest_stem(DATA / "rivals" / "1085660" / "bungie", "20*.json")
    node("bungie", "Bungie API", 0, bg_last, bg_n, "일", status=None if bg_last else "off",
         note="" if bg_last else "BUNGIE_API_KEY 등록 전", fix="BUNGIE_API_KEY 환경 변수·시크릿 등록 후 python scripts/bungie.py")

    # 2) 실행·검사
    lr_time = last_run.get("run_at_kst")
    node("actions", "GitHub Actions 매일 수집", 1, lr_time, len(runs), "번 실행",
         src=["steam_reviews", "steam_news", "steam_ccu", "steam_ach", "nexon_meta", "nexon_lb", "rivals", "bungie"],
         status="failed" if last_run.get("status") not in (None, "success") else None, note="매일 09:17 KST", fix="저장소 Actions 탭에서 실패 로그 확인")
    errs = len(last_run.get("errors") or []) + int(last_run.get("missing_fields") or 0)
    node("validate", "검증 (빠진 값·오류)", 1, lr_time, errs, "건 문제", src=["actions"],
         status="failed" if errs else None, note="validate.py", fix="data/last_run.json 의 errors 확인")

    # 3) 결과 파일
    def built(path, key):
        j = read_json(path, {}) or {}
        return (j.get(key) or "")[:10] or None
    node("summary", "업데이트 분석 요약", 2, built(ROOT / "reports" / "summary.json", "built_at_kst"), None, "", src=["validate"],
         ok_days=7, stale_days=30, fix="python scripts/build_summary.py (업데이트 분석 후)")
    node("stats", "구간 통계", 2, now.date().isoformat(), None, "", src=["validate"], note="대시보드 만들 때 계산")
    node("rival_rep", "루트슈터 비교", 2, built(ROOT / "reports" / "rivals.json", "built_at_utc"), None, "", src=["rivals", "steam_ach", "bungie"],
         fix="python scripts/rival.py")

    # 4) 화면
    node("dashboard", "대시보드", 3, now.date().isoformat(), None, "", src=["summary", "stats", "rival_rep"], note="make_dashboard.py")
    node("chatbot", "AI 챗봇", 3, now.date().isoformat(), len(rv), "건 리뷰 검색", src=["dashboard", "steam_reviews"])

    # 위에서 끊기면 아래도 영향 표시
    byid = {n["id"]: n for n in nodes}
    for n in nodes:
        bad = [byid[f]["label"] for f in n["from"] if byid[f]["status"] in ("failed", "stale")]
        n["upstream_issue"] = bad
    return {"checked_at_kst": now.strftime("%Y-%m-%d %H:%M"), "columns": ["수집원", "실행·검사", "결과 파일", "화면"], "nodes": nodes}


def main():
    out = build()
    (DATA / "pipeline_status.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    bad = [n["label"] + ":" + n["status"] for n in out["nodes"] if n["status"] != "ok"]
    print("pipeline:", "모두 정상" if not bad else ", ".join(bad))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
