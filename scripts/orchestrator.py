"""질문 오케스트레이터: 질문 의도를 읽어 알맞은 전문 에이전트로 보내고, 답하기 전에 분석 계획을 세운다.

  질문 -> (가드레일) 범위 밖이면 정중히 거절
       -> (날짜 해석) "어제", "최근 7일", "지난달", "11월" -> 기간, 최대 24개월로 제한
       -> (라우팅) 시맨틱 사전(config/semantic.json)의 키워드로 KPI / 패치 리스크 / 경쟁작·시점 / 작전방 사례 에이전트 선택
       -> (분석 계획) 쓸 도구·참고할 데이터 정의·기간·답 형식
       -> (프롬프트) 페르소나 + 규칙 + 해당 데이터의 뜻·주의점 + 3단 답 형식
Slack 봇(slack_agent.py)·MCP 서버(plan_question 도구)·대시보드 질문 창이 같은 규칙을 쓴다.
규칙 기반이라 비용 0. 표준 라이브러리만.
"""

import datetime as dt
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SEM_PATH = ROOT / "config" / "semantic.json"
KST = dt.timezone(dt.timedelta(hours=9))
_SEM = None


def semantic():
    global _SEM
    if _SEM is None:
        _SEM = json.loads(SEM_PATH.read_text(encoding="utf-8"))
    return _SEM


def use_semantic(sem=None):
    """다른 게임 사전으로 바꿔 끼운다 (None이면 기본 TFD 사전으로 되돌림). 검증·다른 게임 적용 실험용."""
    global _SEM
    _SEM = sem


def today_kst():
    return dt.datetime.now(KST).date()


# ---------------------------------------------------------------- 날짜 해석 (가드레일)

def _month_end(y, m):
    return (dt.date(y + (m == 12), m % 12 + 1, 1) - dt.timedelta(days=1))


def _shift_month(d, k):
    y, m = d.year, d.month + k
    while m < 1:
        y, m = y - 1, m + 12
    while m > 12:
        y, m = y + 1, m - 12
    return dt.date(y, m, 1)


def parse_dates(q, today=None):
    """자연어 기간 -> {"start","end","label","clamped"} 또는 None (기간 언급 없음)."""
    t = today or today_kst()
    q = q.replace(" ", "")
    r = None
    if "어제" in q:
        d = t - dt.timedelta(days=1)
        r = (d, d, "어제")
    elif "오늘" in q or "지금" in q or "현재" in q:
        r = (t, t, "오늘")
    elif m := re.search(r"최근(\d+)(일|주|개월|달)", q):
        n, u = int(m.group(1)), m.group(2)
        start = t - dt.timedelta(days=n) if u == "일" else t - dt.timedelta(weeks=n) if u == "주" else _shift_month(t, -n)
        r = (start, t, f"최근 {n}{u}")
    elif "이번주" in q:
        s = t - dt.timedelta(days=t.weekday())
        r = (s, t, "이번 주")
    elif "지난주" in q:
        s = t - dt.timedelta(days=t.weekday() + 7)
        r = (s, s + dt.timedelta(days=6), "지난주")
    elif "이번달" in q:
        r = (t.replace(day=1), t, "이번 달")
    elif "지난달" in q:
        s = _shift_month(t, -1)
        r = (s, _month_end(s.year, s.month), "지난달")
    elif "올해" in q:
        r = (dt.date(t.year, 1, 1), t, "올해")
    elif "작년" in q:
        r = (dt.date(t.year - 1, 1, 1), dt.date(t.year - 1, 12, 31), "작년")
    elif m := re.search(r"(20\d\d)[-.년]?(\d{1,2})월?", q):
        y, mo = int(m.group(1)), int(m.group(2))
        if 1 <= mo <= 12:
            r = (dt.date(y, mo, 1), _month_end(y, mo), f"{y}-{mo:02d}")
    elif m := re.search(r"(?<!\d)(\d{1,2})월", q):
        mo = int(m.group(1))
        if 1 <= mo <= 12:
            y = t.year if mo <= t.month else t.year - 1
            r = (dt.date(y, mo, 1), _month_end(y, mo), f"{y}-{mo:02d}")
    if not r:
        return None
    start, end, label = r
    clamped = False
    lim = _shift_month(end, -semantic()["guardrails"]["max_range_months"])
    if start < lim:
        start, clamped = lim, True
    return {"start": start.isoformat(), "end": end.isoformat(), "label": label, "clamped": clamped}


# ---------------------------------------------------------------- 라우팅

def _hits(q, words):
    ql = q.lower()
    return [w for w in words if w.lower() in ql]


def route(question, today=None, force=None):
    """질문 -> 분석 계획(dict). force=에이전트 id면 키워드 점수 대신 그 에이전트로 (AI 라우팅 결과 적용). 가드레일은 그대로."""
    S = semantic()
    q = question.strip()
    ds = {d["id"]: d for d in S["datasets"]}
    oos = [w for w in S["guardrails"]["out_of_scope"] if re.search(rf"(?<![가-힣A-Za-z]){re.escape(w)}", q, re.I)]
    scores = []
    for a in S["agents"]:
        hits = sorted({h for d in a["datasets"] for h in _hits(q, ds[d]["keywords"])})
        scores.append((sum(len(h) for h in hits), a, hits))  # 긴 표현(구체적 의도)일수록 가중
    scores.sort(key=lambda x: -x[0])
    plan = {"question": q, "today": (today or today_kst()).isoformat(), "date_range": parse_dates(q, today),
            "refuse": None, "flags": []}
    if oos:
        plan.update(agent=None, tools=[], datasets=[], hits=oos,
                    refuse=f"'{', '.join(oos)}'은(는) {S['guardrails']['out_of_scope_reply']}")
        plan["steps"] = ["범위 밖 질문 → 답하지 않음 (가드레일)"]
        return plan
    best_n, best, hits = scores[0]
    if force:
        fa = next((x for x in scores if x[1]["id"] == force), None)
        if fa:
            best_n, best, hits = max(fa[0], 1), fa[1], fa[2]
            scores = [fa]  # 보조 에이전트 없이
    if best_n == 0:
        if not _hits(q, S["guardrails"]["general_words"]):
            plan.update(agent=None, tools=[], datasets=[], hits=[], refuse=S["guardrails"]["off_topic_reply"],
                        steps=["게임 데이터와 무관한 질문 → 답하지 않음 (가드레일)"])
            return plan
        best = next(a for a in S["agents"] if a["id"] == "kpi")
        plan["flags"].append("의도 불명확 → KPI로 해석")
    agents = [best]
    if len(scores) > 1 and scores[1][0] >= 4 and scores[1][0] >= best_n * 0.7:
        agents.append(scores[1][1])  # 두 영역에 걸친 질문은 보조 에이전트를 함께 부른다
    tools = [t for a in agents for t in a["tools"]]
    used_ds = [d for a in agents for d in a["datasets"]]
    dr = plan["date_range"]
    if dr:
        first = min(S["guardrails"]["data_start"].get(d, "2024-07-01") for d in used_ds)
        if dr["end"] < first:
            plan.update(agent=None, tools=[], datasets=[], hits=hits,
                        refuse=f"{dr['label']}은(는) 데이터 수집 전이에요. 이 질문의 데이터는 {first[:7]}부터 있어요.",
                        steps=["데이터 없는 기간 → 답하지 않음 (가드레일)"])
            return plan
    if plan["date_range"] and plan["date_range"]["clamped"]:
        plan["flags"].append(f"기간을 최근 {S['guardrails']['max_range_months']}개월로 제한")
    plan.update(agent={"id": best["id"], "name": best["name"], "role": best["role"]},
                helpers=[{"id": a["id"], "name": a["name"]} for a in agents[1:]],
                tools=list(dict.fromkeys(tools)), hits=hits,
                datasets=[{"id": d, "name": ds[d]["name"], "caveats": ds[d]["caveats"]} for d in dict.fromkeys(used_ds)])
    dr = plan["date_range"]
    plan["steps"] = [
        f"의도: {best['role']}" + (f" + {agents[1]['role']}" if len(agents) > 1 else "") + (f" (키워드: {', '.join(hits)})" if hits else ""),
        "기간: " + (f"{dr['label']} ({dr['start']}~{dr['end']})" if dr else "가장 최근 데이터"),
        "조회: " + " → ".join(plan["tools"]),
        "주의: " + " / ".join(c for d in plan["datasets"][:3] for c in d["caveats"][:1]),
        "답: " + " → ".join(S["answer_format"]),
    ]
    return plan


def classify_prompt(question):
    """AI 라우팅용 지시: 전문 에이전트 중 하나를 JSON으로 고르게 한다 (규칙 라우팅과 다르면 AI 쪽을 쓴다)."""
    S = semantic()
    lines = ["게임 '퍼스트 디센던트(TFD)' 사업PM 질문을 맡을 전문 에이전트 하나를 고르세요.", ""]
    for a in S["agents"]:
        lines.append(f"- {a['id']}: {a['name']} · {a['role']} · 도구 {', '.join(a['tools'])}")
    lines += [f"- refuse: 데이터에 없는 지표({', '.join(S['guardrails']['out_of_scope'][:8])} 등)나 게임과 무관한 질문", "",
              "JSON 한 줄로만 답: {\"agent\": \"kpi|patch|market|warroom|refuse\", \"reason\": \"10자 이내\"}", "", f"질문: {question}"]
    return "\n".join(lines)


def parse_choice(text):
    m = re.search(r'"agent"\s*:\s*"(kpi|patch|market|warroom|refuse)"', text or "")
    return m.group(1) if m else None


def system_prompt(plan):
    """에이전트에게 줄 지시: 페르소나 + 규칙 + 이번 질문에 쓰는 데이터의 뜻·주의점 + 답 형식."""
    S = semantic()
    ds = {d["id"]: d for d in S["datasets"]}
    lines = [f"당신은 {S['persona']}입니다. 사업PM의 질문에 데이터로만 답합니다.", "", "규칙:"]
    lines += [f"- {r}" for r in S["rules"]]
    lines += ["", f"오늘: {plan['today']}"]
    if plan.get("date_range"):
        dr = plan["date_range"]
        lines.append(f"질문 기간: {dr['label']} = {dr['start']}~{dr['end']}" + (" (최대 기간으로 잘림)" if dr["clamped"] else ""))
    lines += ["", "이번 질문에 쓰는 데이터 (시맨틱 사전):"]
    for d in plan.get("datasets", []):
        x = ds[d["id"]]
        cols = "; ".join(f"{k}={v}" for k, v in x["columns"].items())
        lines.append(f"- {x['name']}: {cols}. 측정: {x['measured']}. 주의: {' / '.join(x['caveats'])}")
    lines += ["", "답 형식 (Slack용, 한국어, 전체 10줄 이내):",
              "*분석 결과*: 한 줄 결론 + 근거 숫자 2~3개 글머리",
              "*핵심 인사이트*: 사업PM이 할 판단 1~2줄",
              "*추가 분석 제안*: 다음에 볼 것 1~2개",
              "데이터에 답이 없으면 형식 대신 '데이터로 답할 수 없음'과 대신 볼 수 있는 것을 쓴다."]
    return "\n".join(lines)


FORMAT_OK = re.compile(r"분석 결과[\s\S]*핵심 인사이트[\s\S]*추가 분석 제안")


def format_ok(text):
    return bool(FORMAT_OK.search(text or "")) or "답할 수 없" in (text or "")


if __name__ == "__main__":
    import sys
    p = route(" ".join(sys.argv[1:]) or "이번 패치 위험해?")
    print(json.dumps(p, ensure_ascii=False, indent=1))
