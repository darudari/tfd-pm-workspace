"""TFD 사업 지표 도구: MCP 서버(mcp_server.py)와 Slack 에이전트(slack_agent.py)가 같이 쓴다.

- 모든 도구는 읽기 전용. 저장소의 CSV·JSON만 읽는다.
- 결과마다 source(파일 경로)를 붙여 답에 출처를 달 수 있게 한다.
- 잘못된 입력은 ToolInputError(한국어 메시지)로 알린다. 데이터 파일이 없으면 DataMissing.
- TOOLS: Claude API tool 정의(name, description, input_schema). call(name, args) 로 실행.
표준 라이브러리만 사용.
"""

import json
import re
import sys
from pathlib import Path
from statistics import median

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from common import read_csv  # noqa: E402

EXT = ROOT / "data" / "external"
GAMES = ["TFD", "Destiny 2", "Warframe", "The Division 2", "Borderlands 4", "Once Human"]
MONTH = re.compile(r"^20\d\d-(0[1-9]|1[0-2])$")
VERSION = re.compile(r"^\d+\.\d+\.\d+$")


class ToolInputError(ValueError):
    """입력이 잘못됨: 메시지를 그대로 사용자·모델에게 보여준다."""


class DataMissing(RuntimeError):
    """필요한 데이터 파일이 아직 없음."""


def _rows(path):
    rows = read_csv(path)
    if not rows:
        raise DataMissing(f"데이터 없음: {Path(path).relative_to(ROOT)}")
    return rows


def _json(path):
    p = Path(path)
    if not p.exists():
        raise DataMissing(f"데이터 없음: {p.relative_to(ROOT)}")
    return json.loads(p.read_text(encoding="utf-8"))


def _month(v, name):
    if not MONTH.match(v or ""):
        raise ToolInputError(f"{name}는 YYYY-MM 형식이어야 해요 (받은 값: {v!r})")
    return v


def _ym(m, k):
    y, mo = map(int, m.split("-"))
    mo += k
    while mo > 12:
        mo, y = mo - 12, y + 1
    while mo < 1:
        mo, y = mo + 12, y - 1
    return f"{y}-{mo:02d}"


# ---------------------------------------------------------------- 도구

def ccu_monthly(game="TFD", since="2025-01"):
    if game not in GAMES:
        raise ToolInputError(f"game은 {', '.join(GAMES)} 중 하나예요 (받은 값: {game!r})")
    since = _month(since, "since")
    if game == "TFD":
        src = "data/external/tfd_ccu_monthly.csv"
        rows = [r for r in _rows(EXT / "tfd_ccu_monthly.csv") if r["month"] >= since]
    else:
        src = "data/external/rival_ccu_monthly.csv"
        rows = [r for r in _rows(EXT / "rival_ccu_monthly.csv") if r["game"] == game and r["month"] >= since]
    return {"game": game, "rows": [{"month": r["month"], "avg": int(r["avg"]), "peak": int(r["peak"])} for r in rows],
            "source": src, "note": "외부 집계(steambase, tracker.gg) 월 평균"}


SEASON_STARTS = [("시즌 3 (1.3.0)", "2025-08-07"), ("시즌 4 (1.4.0)", "2026-08-20")]  # Steam 패치노트 날짜


def season_anchor(start):
    """시즌의 '시작월'. 시작한 달에 시즌인 날이 절반이 안 되면(월 후반 시작) 다음 달을 시작월로 본다.
    월 평균 동접만 있어서, 이렇게 맞추지 않으면 늦게 시작한 시즌의 '2개월 뒤'가 더 이른 시점을 재게 된다."""
    import calendar
    y, mo, d = (int(x) for x in start.split("-"))
    dim = calendar.monthrange(y, mo)[1]
    return _ym(start[:7], 1) if (dim - d + 1) * 2 < dim else start[:7]


def season_effect():
    m = {r["month"]: int(r["avg"]) for r in _rows(EXT / "tfd_ccu_monthly.csv")}
    out, keep = {}, {}
    for name, start in SEASON_STARTS:
        s, a = start[:7], season_anchor(start)
        base = m.get(_ym(s, -1))
        if base:
            out[name] = {_ym(s, i): round(m[_ym(s, i)] / base * 100) for i in range(0, 4) if _ym(s, i) in m}
            if _ym(a, 2) in m:
                keep[name] = {"start": start, "start_month": a, "month": _ym(a, 2), "pct": round(m[_ym(a, 2)] / base * 100)}
    return {"index": out, "keep_2m": keep, "base": "시즌 시작 전월 = 100",
            "note": "유지율 = 시작월 2개월 뒤 달 ÷ 시즌 전월. 시작월은 시즌인 날이 절반 이상인 첫 달 "
                    "(시즌 4는 8/20 시작이라 9월). 월 단위라 몇 %p 차이는 오차 범위",
            "source": "data/external/tfd_ccu_monthly.csv"}


def paid_item_impact(since="2024-12"):
    since = _month(since, "since")
    rows = _rows(ROOT / "reports" / "paid_updates.csv")
    by = {}
    for r in rows:
        if r["date"] >= since and r["ccu_change_pct"]:
            by.setdefault(r["kind"], []).append(int(r["ccu_change_pct"]))
    keep = ["version", "date", "kind", "items", "ccu_month", "ccu_change_pct"]
    return {"updates": [{k: r.get(k) for k in keep} for r in rows if r["date"] >= since],
            "median_change_pct_by_kind": {k: median(v) for k, v in by.items()},
            "count_by_kind": {k: len(v) for k, v in by.items()}, "source": "reports/paid_updates.csv",
            "note": "상품 종류는 AI가 패치노트에서 분류. 같은 달 시즌 효과가 섞인 월 단위 상관(인과 아님)"}


def rival_compare(start="2026-02", end="2026-11"):
    start, end = _month(start, "start"), _month(end, "end")
    if start >= end:
        raise ToolInputError("start가 end보다 앞이어야 해요")
    g = {}
    for r in _rows(EXT / "rival_ccu_monthly.csv"):
        g.setdefault(r["game"], {})[r["month"]] = int(r["avg"])
    l30 = {r["game"]: int(r["avg30"]) for r in read_csv(EXT / "rival_ccu_last30.csv")}
    rows = [{"game": k, "start_avg": v.get(start), "end_avg": v.get(end),
             "change_pct": round((v[end] / v[start] - 1) * 100) if v.get(start) and v.get(end) else None,
             "avg_last30": l30.get(k)} for k, v in g.items()]
    rows.sort(key=lambda r: -(r["change_pct"] if r["change_pct"] is not None else -999))
    return {"start": start, "end": end, "rows": rows,
            "source": "data/external/rival_ccu_monthly.csv, data/external/rival_ccu_last30.csv"}


def update_reaction(version=""):
    if version and not VERSION.match(version):
        raise ToolInputError(f"version은 1.4.5 같은 형식이에요 (받은 값: {version!r})")
    rows = _rows(ROOT / "reports" / "tfd_history.csv")
    if version:
        rows = [r for r in rows if r["version"] == version]
        if not rows:
            raise ToolInputError(f"{version}은 측정한 업데이트 목록에 없어요 (큰 업데이트만, 출시 7일 뒤부터 측정)")
    else:
        rows = [r for r in rows if r["change7_pp"]][-8:]
    keep = ["version", "date", "before_pct", "after7_pct", "change7_pp", "change14_pp", "rank7"]
    return {"rows": [{k: r.get(k) for k in keep} for r in rows], "source": "reports/tfd_history.csv",
            "note": "직전 14일 대비 직후 7·14일 Steam 비추천 비율 변화(%p). rank7 90 이상 = 평소보다 악화"}


def patch_risk():
    d = _json(ROOT / "reports" / "patch_risk.json")
    d["backtest"] = {k: v for k, v in d["backtest"].items() if k != "rows"}
    d["source"] = "reports/patch_risk.json, data/tfd_history/tags/"
    d["note"] = "출시 7일 비추천 증가 위험(동접 이탈의 선행지표). 동접 자체 예측 아님"
    return d


def weekly_report():
    d = _json(ROOT / "reports" / "weekly" / "latest.json")
    d["source"] = "reports/weekly/latest.json"
    return d


def revenue_signals():
    ts = read_csv(ROOT / "data" / "steam" / "topsellers.csv")
    return {"nexon_ir": read_csv(EXT / "nexon_ir_notes.csv"), "steam_top_sellers": ts[-12:] or "아직 수집 전",
            "source": "data/external/nexon_ir_notes.csv, data/steam/topsellers.csv",
            "note": "TFD 단독 매출액은 공개되지 않음 → 대리 지표"}


def similar_events(brief="설 연휴 복귀 유저 패키지"):
    import warroom as W
    b = W.parse_brief(brief)
    out = W.find_cases(b)
    out["brief"] = b
    return out


def expected_effect(brief="설 연휴 복귀 유저 패스"):
    import planning as PL
    if not brief.strip():
        raise ToolInputError("brief에 이벤트 기획을 한 줄 이상 적어 주세요")
    return PL.expected_effect(brief)


def qa_checklist(brief="설 연휴 복귀 유저 패스 9,900원 2/4부터 7일, 목표 복귀 유저 동접 +10%"):
    import planning as PL
    if not brief.strip():
        raise ToolInputError("brief에 이벤트 기획을 한 줄 이상 적어 주세요")
    return PL.qa_checklist(brief)


def revenue_estimate(months=12):
    import planning as PL
    if not isinstance(months, int) or not 1 <= months <= 24:
        raise ToolInputError("months는 1~24 사이 정수예요")
    return PL.revenue_estimate(months)


def monetization_voice():
    import planning as PL
    return PL.monetization_voice()


def event_check(brief="설 연휴 복귀 유저 패키지"):
    import warroom as W
    if not brief.strip():
        raise ToolInputError("brief에 이벤트 기획을 한 줄 이상 적어 주세요")
    b = W.parse_brief(brief)
    out = {"brief": b, "questions": W.clarify(b), "check": W.go_no_go(b)}
    if not W.missing(b):
        out["views"] = W.dept_views(b)
    out["rules"] = "가격 변경·외부 공지는 사람 승인 뒤에만 · 결정은 사업PM"
    out["source"] = "reports/paid_updates.csv, reports/patch_risk.json, config/warroom_calendar.csv"
    return out


DATE = re.compile(r"^20\d\d-\d\d-\d\d$")


def _date(v, name):
    if not DATE.match(v or ""):
        raise ToolInputError(f"{name}는 YYYY-MM-DD 형식이어야 해요 (받은 값: {v!r})")
    return v


def ccu_daily(start="", end=""):
    rows = _rows(ROOT / "data" / "steam" / "daily_summary.csv")
    start = _date(start, "start") if start else rows[0]["date"]
    end = _date(end, "end") if end else rows[-1]["date"]
    sel = [{"date": r["date"], "players": int(r["current_players"])} for r in rows
           if start <= r["date"] <= end and r.get("current_players")]
    if not sel:
        raise ToolInputError(f"{start}~{end} 일별 동접이 없어요 (수집은 {rows[0]['date']}부터, 빠진 날 있음)")
    return {"rows": sel, "days": len(sel), "avg": round(sum(r["players"] for r in sel) / len(sel)),
            "source": "data/steam/daily_summary.csv", "note": "하루 1회 순간값(수집 시각이 날마다 다름). 월 평균과 직접 비교 금지"}


def _rival_names():
    return {r["appid"]: r["name"] for r in read_csv(ROOT / "config" / "rivals.csv")} | {"2074920": "TFD"}


def _updates():
    """게임별 업데이트 공지 날짜 (제목 규칙 분류 'update')."""
    out = {}
    names = _rival_names()
    for f in sorted((ROOT / "data" / "rivals").glob("*/news_index.csv")):
        a = f.parent.name
        ups = sorted({r["date"]: r["title"] for r in read_csv(f) if r.get("kind") == "update"}.items())
        out[names.get(a, a)] = ups
    return out


def rival_updates(days=14, until=""):
    import datetime as dt
    if not isinstance(days, int) or not 1 <= days <= 90:
        raise ToolInputError("days는 1~90 사이 정수예요")
    end = dt.date.fromisoformat(_date(until, "until")) if until else dt.date.today()
    start = end - dt.timedelta(days=days)
    rows = [{"game": g, "date": d, "title": t} for g, ups in _updates().items() for d, t in ups
            if start.isoformat() <= d <= end.isoformat()]
    rows.sort(key=lambda r: r["date"])
    return {"start": start.isoformat(), "end": end.isoformat(), "rows": rows,
            "count_by_game": {g: sum(r["game"] == g for r in rows) for g in {r["game"] for r in rows}},
            "source": "data/rivals/<appid>/news_index.csv", "note": "Steam 공지 제목 규칙으로 고른 '업데이트' 공지. 본문 없음"}


def update_timing(start="", weeks=6):
    """다음 TFD 업데이트 후보일: 경쟁작 예상 업데이트와 겹치지 않는 날 + 달력(연휴) 고려. 휴리스틱 추정."""
    import datetime as dt
    from statistics import median
    if not isinstance(weeks, int) or not 1 <= weeks <= 12:
        raise ToolInputError("weeks는 1~12 사이 정수예요")
    s = dt.date.fromisoformat(_date(start, "start")) if start else dt.date.today() + dt.timedelta(days=1)
    e = s + dt.timedelta(weeks=weeks)
    ups = _updates()
    tfd = [dt.date.fromisoformat(d) for d, _ in ups.get("TFD", [])]
    wd = max(range(7), key=lambda k: sum(d.weekday() == k for d in tfd[-20:])) if tfd else 3
    l30 = {r["game"]: int(r["avg30"]) for r in read_csv(EXT / "rival_ccu_last30.csv")}
    big = max([v for g, v in l30.items() if g != "TFD"] or [1])
    expect = []
    for g, rows in ups.items():
        if g == "TFD" or len(rows) < 3:
            continue
        ds = [dt.date.fromisoformat(d) for d, _ in rows]
        gap = median((b - a).days for a, b in zip(ds, ds[1:]))
        if gap < 10:  # 매주 공지하는 게임은 '큰 업데이트' 신호가 약해 뺀다
            continue
        nxt = ds[-1]
        while nxt < e:
            nxt += dt.timedelta(days=int(gap))
            if s - dt.timedelta(days=3) <= nxt <= e + dt.timedelta(days=3):
                expect.append({"game": g, "date": nxt.isoformat(), "gap_days": int(gap),
                               "weight": round(l30.get(g, 0) / big, 2)})
    cal = read_csv(ROOT / "config" / "warroom_calendar.csv")
    cands = []
    d = s + dt.timedelta(days=(wd - s.weekday()) % 7)
    while d < e:
        why, score = [], 0.0
        for x in expect:
            gapd = abs((dt.date.fromisoformat(x["date"]) - d).days)
            if gapd <= 3:
                score -= x["weight"]
                why.append(f"{x['game']} 업데이트 예상 {x['date']} (±{gapd}일, 추정)")
        for c in cal:
            cd = dt.date.fromisoformat(c["date"])
            if c["kind"] == "holiday" and 0 <= (cd - d).days <= 7:
                score += 0.5
                why.append(f"{c['name']} {c['date']} 직전 (연휴 유입)")
            if c["kind"] == "patch" and abs((cd - d).days) <= 2:
                score -= 1
                why.append(f"이미 예정: {c['name']}")
        cands.append({"date": d.isoformat(), "weekday": "월화수목금토일"[d.weekday()], "score": round(score, 2),
                      "reasons": why or ["겹치는 경쟁작 예상 업데이트 없음"]})
        d += dt.timedelta(days=7)
    top = sorted(cands, key=lambda c: -c["score"])[:3]
    return {"window": f"{s.isoformat()}~{e.isoformat()}", "tfd_usual_weekday": "월화수목금토일"[wd],
            "recommend": top, "all": cands, "rival_expected": expect,
            "source": "data/rivals/*/news_index.csv, data/external/rival_ccu_last30.csv, config/warroom_calendar.csv",
            "note": "경쟁작 다음 업데이트 = 마지막 업데이트 + 과거 간격 중앙값(추정). 가중치 = 최근 30일 동접 비율. 결정은 사람"}


def semantic_lookup(topic=""):
    import orchestrator as O
    S = O.semantic()
    ds = S["datasets"]
    if topic:
        ds = [d for d in ds if topic.lower() in (d["id"] + d["name"] + " ".join(d["keywords"])).lower()]
        if not ds:
            raise ToolInputError(f"'{topic}'에 맞는 데이터 정의가 없어요. 예: 동접, 패치, 경쟁작, 매출")
    return {"datasets": ds, "rules": S["rules"], "source": "config/semantic.json"}


def plan_question(question="이번 패치 위험해?"):
    import orchestrator as O
    if not (question or "").strip():
        raise ToolInputError("question을 적어 주세요")
    p = O.route(question)
    p["source"] = "config/semantic.json (라우팅 규칙)"
    return p


# ---------------------------------------------------------------- 정의

def _s(**props):
    return {"type": "object", "properties": props, "additionalProperties": False}


MONTH_P = {"type": "string", "pattern": MONTH.pattern}
TOOLS = [
    {"name": "ccu_monthly", "fn": ccu_monthly,
     "description": "게임별 월 평균·최고 동시접속자(CCU). TFD 2024-07부터, 경쟁작은 2026-02부터. 동접 추이·전년 대비를 물을 때.",
     "input_schema": _s(game={"type": "string", "enum": GAMES, "default": "TFD"},
                        since={**MONTH_P, "default": "2025-01", "description": "이 달부터 (YYYY-MM)"})},
    {"name": "season_effect", "fn": season_effect,
     "description": "시즌 시작 전월 동접=100 기준으로 시즌 3·4의 시작월~+3개월 지수. 시즌 효과가 얼마나 가는지 물을 때.",
     "input_schema": _s()},
    {"name": "paid_item_impact", "fn": paid_item_impact,
     "description": "유료 상품(패스·콜라보·번들·기타)이 핵심인 업데이트별 출시 달 동접의 전월 대비 변화와 종류별 중앙값. 패스·과금이 동접에 영향 줬는지 물을 때.",
     "input_schema": _s(since={**MONTH_P, "default": "2024-12"})},
    {"name": "rival_compare", "fn": rival_compare,
     "description": "루트슈터 6종의 월 평균 동접 변화율(start→end)과 최근 30일 평균. 경쟁작 대비 물을 때.",
     "input_schema": _s(start={**MONTH_P, "default": "2026-02"}, end={**MONTH_P, "default": "2026-11"})},
    {"name": "update_reaction", "fn": update_reaction,
     "description": "업데이트 직전 14일 대비 직후 7·14일 Steam 비추천 비율 변화(%p). 동접 이탈의 선행지표. version을 비우면 최근 8개.",
     "input_schema": _s(version={"type": "string", "pattern": r"^(\d+\.\d+\.\d+)?$", "default": ""})},
    {"name": "patch_risk", "fn": patch_risk,
     "description": "최신(다음) 패치의 출시 전 리스크 등급: AI가 패치노트에서 뽑은 핵심 변경, 위험 신호별 과거 영향, 검증 적중률. '이번 패치 위험해?'에.",
     "input_schema": _s()},
    {"name": "weekly_report", "fn": weekly_report,
     "description": "주간 사업 리포트 에이전트의 최신 요약과 근거 지표 JSON.", "input_schema": _s()},
    {"name": "similar_events", "fn": similar_events,
     "description": "라이브 이벤트 작전방 · 사례 담당: 이벤트 기획 한 줄과 비슷한 과거 이벤트 3건(출시 달 동접·7일 비추천·배운 점)과 이번 기획에 바꿀 점. 비슷한 게 없으면 없다고 답함.",
     "input_schema": _s(brief={"type": "string", "default": "설 연휴 복귀 유저 패키지",
                               "description": "이벤트 기획 (예: 설 연휴 복귀 유저 패키지 9,900원 2/4부터 7일)"})},
    {"name": "event_check", "fn": event_check,
     "description": "라이브 이벤트 작전방 · 기획·점검 담당: 빠진 정보 되묻기, 일정 충돌·위험 신호 점검과 출시/조건부/보류 의견, 정보가 다 있으면 부서별(개발·운영/CS·마케팅·경영진) 공유본.",
     "input_schema": _s(brief={"type": "string", "default": "설 연휴 복귀 유저 패키지",
                               "description": "이벤트 기획 (대상·형식·가격·시작일·목표를 넣을수록 자세히)"})},
    {"name": "ccu_daily", "fn": ccu_daily,
     "description": "TFD 일별 동접(자체 수집, 하루 1회 순간값, 2026-12-11부터). '어제·최근 7일 동접'에.",
     "input_schema": _s(start={"type": "string", "description": "YYYY-MM-DD, 비우면 처음부터"},
                        end={"type": "string", "description": "YYYY-MM-DD, 비우면 최신까지"})},
    {"name": "rival_updates", "fn": rival_updates,
     "description": "최근 N일 동안 경쟁작·TFD의 업데이트 공지(제목) 목록과 게임별 횟수. 업계 업데이트 동향을 물을 때.",
     "input_schema": _s(days={"type": "integer", "minimum": 1, "maximum": 90, "default": 14},
                        until={"type": "string", "description": "YYYY-MM-DD, 비우면 오늘"})},
    {"name": "update_timing", "fn": update_timing,
     "description": "다음 TFD 업데이트 후보일 3개: 경쟁작 예상 업데이트(추정)와 겹치지 않고 연휴를 고려한 날. '업데이트 언제가 좋아?'에.",
     "input_schema": _s(start={"type": "string", "description": "YYYY-MM-DD, 비우면 내일"},
                        weeks={"type": "integer", "minimum": 1, "maximum": 12, "default": 6})},
    {"name": "semantic_lookup", "fn": semantic_lookup,
     "description": "시맨틱 사전: 데이터별 뜻·단위·측정 방식·주의점과 답변 규칙. 지표 정의가 헷갈릴 때 먼저 본다.",
     "input_schema": _s(topic={"type": "string", "description": "예: 동접, 패치, 경쟁작, 매출. 비우면 전체"})},
    {"name": "plan_question", "fn": plan_question,
     "description": "오케스트레이터: 질문을 어떤 전문 에이전트·도구·기간으로 분석할지 계획(가드레일 포함). 답하기 전에 부른다.",
     "input_schema": _s(question={"type": "string", "default": "이번 패치 위험해?", "description": "사업PM 질문"})},
    {"name": "expected_effect", "fn": expected_effect,
     "description": "이벤트·상품 기획의 예상 효과 범위: 비슷한 과거 업데이트의 출시 달 동접 변화·7일 비추천 변화 10~90% 구간과 과거 검증 적중률. '효과 얼마나 날까?'에.",
     "input_schema": _s(brief={"type": "string", "default": "설 연휴 복귀 유저 패스", "description": "기획 한 줄"})},
    {"name": "qa_checklist", "fn": qa_checklist,
     "description": "기획 한 줄 → 출시 전 QA 체크리스트 초안(결제·대상 경계값·기간·표기·과거 교훈, 우선순위 포함).",
     "input_schema": _s(brief={"type": "string", "default": "설 연휴 복귀 유저 패스 9,900원 2/4부터 7일", "description": "기획 한 줄"})},
    {"name": "revenue_estimate", "fn": revenue_estimate,
     "description": "추정 매출 범위(가정): 월 최고 동접 × 공개 벤치마크(최고 동접/DAU, DAU/MAU, 결제율, ARPPU) 낮게~높게. 실제 매출 아님, Steam만. 계산식·가정·출처·민감도 포함.",
     "input_schema": _s(months={"type": "integer", "minimum": 1, "maximum": 24, "default": 12})},
    {"name": "monetization_voice", "fn": monetization_voice,
     "description": "매출 대리 지표: Steam 리뷰 중 과금 언급 비율(월별, 비추천/추천). 과금 불만이 커졌는지 볼 때.",
     "input_schema": _s()},
    {"name": "revenue_signals", "fn": revenue_signals,
     "description": "매출 대리 지표: 넥슨 IR의 TFD 언급, Steam 주간 판매 순위(수집됐으면). 매출을 물을 때.",
     "input_schema": _s()},
]
BY_NAME = {t["name"]: t for t in TOOLS}


def api_tools():
    """Claude API에 넘길 tool 정의 (fn 제외)."""
    return [{k: t[k] for k in ("name", "description", "input_schema")} for t in TOOLS]


def call(name, args=None):
    """도구 실행. 실패해도 예외 대신 {"error": ...} 를 돌려 모델이 고쳐 다시 부를 수 있게 한다."""
    t = BY_NAME.get(name)
    if not t:
        return {"error": f"없는 도구: {name}"}
    args = dict(args or {})
    unknown = set(args) - set(t["input_schema"]["properties"])
    if unknown:
        return {"error": f"모르는 입력: {', '.join(sorted(unknown))}"}
    try:
        return t["fn"](**args)
    except (ToolInputError, DataMissing) as e:
        return {"error": str(e)}
