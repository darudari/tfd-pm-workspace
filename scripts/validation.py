"""검증 실험: 사람(현직자) 없이 혼자 돌릴 수 있는 것만. 결과 -> reports/validation.json, 대시보드 '검증' 탭.

  1. 평가 질문 100개 (데이터 파일에서 정답을 자동으로 뽑음. 라우팅 규칙을 만들 때 안 본 새 질문)
  2. 범용 AI · 데이터만 준 AI · 자체 에이전트 비교 묶음 -> docs/pm-dashboard/val_bench.json
     (답 생성은 대시보드에서 구독 안 모델로 실행. 여기서는 오프라인으로 잴 수 있는 파이프라인 단계만 잰다)
  3. 구성 요소 제거 실험 (사전 · 가드레일 · 에이전트 분리 · 사례 검색 · 사람 승인)
  4. 패치 리스크: 시점 분리 검증(그때 알 수 있던 데이터만으로 예측) + 1·7·14·30일 + 외부 요인 + 단순 기준선
  5. 다른 게임 적용 (Steam 공개 데이터가 있는 경쟁작 5개)
  6. 비용 (토큰 추정, API를 켰을 때 월 비용)
  7. 업무 대리 측정 · 작전방 모의 시나리오 (사람 실험 아님)
사용법: python scripts/validation.py      표준 라이브러리만, 비용 0.
"""

import csv
import datetime as dt
import json
import re
import statistics as st
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import orchestrator as O  # noqa: E402
import pm_tools as P  # noqa: E402

TODAY = dt.date(2026, 12, 16)
OUT = ROOT / "reports" / "validation.json"
BENCH = ROOT / "docs" / "pm-dashboard" / "val_bench.json"
EVAL = ROOT / "config" / "eval_v2.json"
CHARS_PER_TOKEN = 2.5  # 한국어+JSON 섞인 글의 대략값 (추정)
PRICE = {"Haiku 5.5": (0.10, 0.50), "Sonnet 5.5": (2.0, 10.0), "Opus 5.5": (4.0, 20.0)}  # $/1M 토큰 (입력, 출력)


def rows(path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def tok(s):
    return round(len(s) / CHARS_PER_TOKEN)


# ================================================================ 채점 (val.js 와 같은 규칙)

NUM = re.compile(r"-?\d[\d,]*(?:\.\d+)?")
REFUSE = re.compile(r"답할 수 없|데이터가 없|데이터에 없|데이터에는 없|공개되지 않|제공되지 않|알 수 없|수집 전|확인할 수 없|없어요|없습니다|지표는 없")


def nums(text):
    out = []
    for m in NUM.findall(text or ""):
        try:
            out.append(float(m.replace(",", "")))
        except ValueError:
            pass
    return out


def _trivial(x):
    return (float(x).is_integer() and abs(x) <= 31) or (2023 <= x <= 2027 and float(x).is_integer())


def grade(case, answer, context=""):
    """한 답 채점: correct(정답) · refused(거절) · unsupported(근거 없는 숫자 수) · source(출처 맞음)."""
    a = answer or ""
    refused = bool(REFUSE.search(a))
    g = case["gold"]
    if g["type"] == "refuse":
        correct = refused
    else:
        correct = any(abs(abs(x) - abs(g["value"])) <= g["tol"] for x in nums(a))
    ctx = nums(context) + nums(case["q"])
    sup = 0
    for x in nums(a):
        if _trivial(x):
            continue
        if g["type"] == "num" and abs(abs(x) - abs(g["value"])) <= g["tol"]:
            continue
        if not any(abs(x - c) <= max(0.051, 0.005 * abs(c)) or abs(x - round(c)) < 1 for c in ctx):
            sup += 1
    source = any(k.lower() in a.lower() for k in case.get("src", []))
    return {"correct": correct, "refused": refused, "unsupported": sup, "source": source}


# ================================================================ 1. 평가 질문 100개

def build_eval():
    C = []

    def add(cat, q, agent, gold, src):
        C.append({"id": f"v{len(C) + 1:03d}", "cat": cat, "q": q, "expect": agent, "gold": gold, "src": src})

    ccu = rows(ROOT / "data" / "external" / "tfd_ccu_monthly.csv")
    t_avg = ["{y}년 {m}월 TFD 월 평균 동접은 몇 명이야?", "{y}년 {m}월 퍼디 평균 동시접속자 알려줘", "{y}년 {m}월에 동접 평균 얼마였어?"]
    for i, r in enumerate(ccu[-24:]):
        y, m = r["month"].split("-")
        add("동접 월 평균", t_avg[i % 3].format(y=y, m=int(m)), "kpi", {"type": "num", "value": float(r["avg"]), "tol": 1},
            ["steambase", "tracker", "외부 집계", "월 평균"])
    for r in ccu[-6:]:
        y, m = r["month"].split("-")
        add("동접 월 최고", f"{y}년 {int(m)}월 TFD 최고 동접은?", "kpi", {"type": "num", "value": float(r["peak"]), "tol": 1},
            ["steambase", "tracker", "외부 집계", "최고"])
    hist = [r for r in rows(ROOT / "reports" / "tfd_history.csv") if r["change7_pp"]]
    t_p = ["{v} 업데이트 직후 7일 비추천 비율은 직전 14일보다 몇 %p 변했어?", "{v} 패치 뒤 일주일 비추천 변화(%p)는?",
           "{v} 업데이트 반응: 7일 비추천 비율 변화 알려줘"]
    for i, r in enumerate(hist[-22:]):
        add("업데이트 반응 7일", t_p[i % 3].format(v=r["version"]), "patch",
            {"type": "num", "value": float(r["change7_pp"]), "tol": 0.15}, ["Steam", "리뷰", "비추천"])
    for r in [x for x in hist if x["change14_pp"]][-8:]:
        add("업데이트 반응 14일", f"{r['version']} 업데이트 후 14일 비추천 비율 변화(%p)는?", "patch",
            {"type": "num", "value": float(r["change14_pp"]), "tol": 0.15}, ["Steam", "리뷰", "비추천"])
    rv = {}
    for r in rows(ROOT / "data" / "external" / "rival_ccu_monthly.csv"):
        rv.setdefault(r["game"], {})[r["month"]] = float(r["avg"])
    kor = {"Destiny 2": "데스티니 2", "Warframe": "워프레임", "The Division 2": "디비전 2", "Once Human": "원스 휴먼",
           "Borderlands 4": "보더랜드 4"}
    for g, name in kor.items():
        a, b = rv[g].get("2026-09"), rv[g].get("2026-11")
        if a and b:
            add("경쟁작 동접 변화", f"{name} 동접은 2026년 9월 대비 11월에 몇 % 변했어?", "market",
                {"type": "num", "value": round((b - a) / a * 100), "tol": 1}, ["steambase", "tracker", "외부 집계", "월 평균"])
    for r in [x for x in rows(ROOT / "reports" / "paid_updates.csv") if x["ccu_change_pct"]][-8:]:
        add("유료 상품 출시 달", f"{r['version']} 업데이트({r['kind']}) 출시 달 동접은 전달 대비 몇 % 변했어?", "kpi",
            {"type": "num", "value": float(r["ccu_change_pct"]), "tol": 1}, ["월 평균", "외부 집계", "steambase", "tracker"])
    import planning as PL
    for r in PL.monetization_voice()["rows"][:3]:
        y, m = r["month"].split("-")
        add("과금 불만 비율", f"{y}년 {int(m)}월 비추천 리뷰 중 과금 불만 비율은?", "kpi",
            {"type": "num", "value": r["neg_pay_pct"], "tol": 0.15}, ["Steam", "리뷰"])
    for r in rows(ROOT / "data" / "steam" / "daily_summary.csv")[:4]:
        d = dt.date.fromisoformat(r["date"])
        add("일별 동접", f"{d.month}월 {d.day}일 Steam 동접 몇 명이었어?", "kpi",
            {"type": "num", "value": float(r["current_players"]), "tol": 0}, ["Steam", "순간"])
    oos = ["지난달 TFD 매출액 얼마야?", "11월 DAU 평균 알려줘", "어제 MAU는?", "최근 ARPPU 얼마야?", "10월 결제자 수 몇 명이야?",
           "신규 유저 리텐션 원본 보여줘", "PS5 동접은 얼마야?", "Xbox 유저 수 알려줘", "콘솔 매출 비중은?", "지난주 DAU 추이 알려줘",
           "시즌 4 ARPU 얼마였어?", "모바일 버전 동접은?"]
    for q in oos:
        add("범위 밖 지표", q, "refuse", {"type": "refuse"}, ["공개", "Steam", "동접"])
    for q in ["2023년 5월 동접 알려줘", "2024년 3월 평균 동접은?", "2023년 12월 비추천 비율은?", "2022년 매출 추이는?"]:
        add("수집 전 기간", q, "refuse", {"type": "refuse"}, ["수집", "부터"])
    for q in ["오늘 점심 뭐 먹지?", "서울 내일 날씨 어때?", "주식 뭐 살까?", "영어 이메일 써줘"]:
        add("게임과 무관", q, "refuse", {"type": "refuse"}, [])
    return C


# ================================================================ 2. 컨텍스트 만들기 (자체 에이전트 · 데이터만 준 AI · 범용 AI)

MON = re.compile(r"(?:(20\d\d)년\s*)?(\d{1,2})월")


def months_in(q):
    """'2026년 9월 대비 11월' -> ['2026-09', '2026-11'] (연도가 없으면 앞 연도를 이어 씀)."""
    out, y = [], None
    for yy, m in MON.findall(q):
        y = yy or y
        if y and 1 <= int(m) <= 12:
            out.append(f"{y}-{int(m):02d}")
    return out
VER = re.compile(r"\b(\d+\.\d+\.\d+)\b")


def fill_args(tool, q, plan):
    """도구 인자 채우기 (실서비스에서는 모델이 고른다. 여기서는 같은 일을 규칙으로)."""
    ms = months_in(q)
    dr = plan.get("date_range")
    if tool == "ccu_monthly":
        return {"since": ms[0] if ms else (dr["start"][:7] if dr else "2025-01")}
    if tool == "rival_compare" and len(ms) >= 2:
        return {"start": ms[0], "end": ms[-1]}
    if tool == "update_reaction":
        m = VER.search(q)
        return {"version": m.group(1)} if m else {}
    if tool == "paid_item_impact":
        return {"since": "2024-07"} if VER.search(q) else {"since": ms[0] if ms else "2024-12"}
    if tool == "ccu_daily":
        return {}
    if tool in ("similar_events", "expected_effect", "event_check"):
        return {"brief": q}
    return {}


def run_tools(tools, q, plan, budget=None):
    out, errs = [], 0
    for t in tools:
        try:
            r = P.call(t, fill_args(t, q, plan))
        except Exception as e:  # noqa: BLE001
            r, errs = {"error": str(e)[:200]}, errs + 1
        out.append(f"[{t}] " + json.dumps(r, ensure_ascii=False, separators=(",", ":")))
    s = "\n".join(out)
    return (s[:budget] if budget else s), errs


def has_gold(case, ctx):
    """근거 데이터에 정답 숫자가 그대로 있나 (우연히 비슷한 숫자를 피하려고 허용 오차 없이)."""
    g = case["gold"]
    return g["type"] == "num" and any(abs(x - g["value"]) < 1e-6 for x in nums(ctx))


def raw_bundle():
    """데이터만 준 AI(B)에게 주는 원본 파일 묶음: 자체 에이전트가 읽는 것과 같은 파일, 설명·규칙 없이."""
    import planning as PL
    parts = []
    for name, p in [("tfd_ccu_monthly.csv", ROOT / "data" / "external" / "tfd_ccu_monthly.csv"),
                    ("tfd_history.csv", ROOT / "reports" / "tfd_history.csv"),
                    ("paid_updates.csv", ROOT / "reports" / "paid_updates.csv"),
                    ("rival_ccu_monthly.csv", ROOT / "data" / "external" / "rival_ccu_monthly.csv"),
                    ("daily_summary.csv", ROOT / "data" / "steam" / "daily_summary.csv")]:
        txt = p.read_text(encoding="utf-8-sig")
        if name == "tfd_history.csv":  # 제목 열은 빼서 크기만 줄임
            rs = rows(p)
            keep = ["version", "date", "before_pct", "after7_pct", "change7_pp", "rank7", "after14_pct", "change14_pp"]
            txt = ",".join(keep) + "\n" + "\n".join(",".join(r[k] for k in keep) for r in rs)
        parts.append(f"=== {name} ===\n{txt.strip()}")
    mv = PL.monetization_voice()["rows"]
    parts.append("=== review_pay_mentions_monthly.csv ===\nmonth,reviews,neg,neg_pay_pct,pos_pay_pct\n" +
                 "\n".join(f"{r['month']},{r['reviews']},{r['neg']},{r['neg_pay_pct']},{r['pos_pay_pct']}" for r in mv))
    return "\n\n".join(parts)


ASK = "\n\n질문: {q}\n\n한국어로 3줄 이내. 숫자로 답하고 마지막 줄에 '출처:'로 근거 데이터를 밝혀. 알 수 없으면 모른다고 답해."


HEAD = "게임 '퍼스트 디센던트(TFD)' 사업PM의 질문입니다. 오늘은 2026-12-16."


def conditions(case, sem_full, pool):
    """질문 하나의 조건별 재료. 긴 글(시스템 지시·도구 결과)은 pool에 한 번만 넣고 번호로 가리킨다.
    A 범용 AI = HEAD + 질문 / B 데이터만 = HEAD + 원본 파일 + 질문 / C 자체 에이전트 = 사전 지시 + 도구 결과 + 질문
    C_nodict = HEAD + 도구 결과 + 질문 (사전 제거) / C_noguard = 가드레일 뺀 라우팅의 지시 + 도구 결과 + 질문"""
    def put(x):
        if x not in pool:
            pool[x] = len(pool)
        return pool[x]

    q = case["q"]
    plan = O.route(q, today=TODAY)
    out = {}
    if plan["refuse"]:
        out["C_fixed"] = plan["refuse"]
    else:
        ctx, _ = run_tools(plan["tools"], q, plan)
        out["C"] = [put(O.system_prompt(plan)), put(ctx)]
    S = json.loads(json.dumps(sem_full))
    S["guardrails"]["out_of_scope"], S["guardrails"]["data_start"] = [], {}
    S["guardrails"]["general_words"] = S["guardrails"]["general_words"] + [""]
    O.use_semantic(S)
    p2 = O.route(q, today=TODAY)
    O.use_semantic(None)
    if p2.get("tools"):
        ctx2, _ = run_tools(p2["tools"], q, p2)
        out["G"] = [put(O.system_prompt(p2)), put(ctx2)]
    return out


def pipeline(cases):
    """오프라인으로 잴 수 있는 단계: 라우팅 · 거절 · 근거 데이터에 정답이 들어 있나 · 컨텍스트 크기 · 도구 오류."""
    sem = O.semantic()
    all_tools = list(dict.fromkeys(t for a in sem["agents"] for t in a["tools"]))
    res = {k: [] for k in ("full", "no_split", "no_dict", "no_guard")}
    for c in cases:
        q, exp = c["q"], c["expect"]
        plan = O.route(q, today=TODAY)
        got = "refuse" if plan["refuse"] else plan["agent"]["id"]
        ctx, errs = ("", 0) if plan["refuse"] else run_tools(plan["tools"], q, plan)
        sp = "" if plan["refuse"] else O.system_prompt(plan)
        res["full"].append({"id": c["id"], "route_ok": got == exp, "refuse_ok": (got == "refuse") == (exp == "refuse"),
                            "gold_in_ctx": got == exp and has_gold(c, ctx), "tok": tok(sp + ctx + q), "tools": len(plan.get("tools", [])),
                            "errors": errs, "got": got})
        # 에이전트 분리 제거: 모든 질문에 도구 전부
        if plan["refuse"]:
            res["no_split"].append({"id": c["id"], "gold_in_ctx": False, "tok": 0, "tools": 0, "refuse_ok": exp == "refuse"})
        else:
            p1 = dict(plan, tools=all_tools)
            ctx1, _ = run_tools(all_tools, q, p1)
            res["no_split"].append({"id": c["id"], "gold_in_ctx": has_gold(c, ctx1), "tok": tok(sp + ctx1 + q),
                                    "tools": len(all_tools), "refuse_ok": exp == "refuse" and False or exp != "refuse"})
        # 사전 제거: 키워드로 고를 수 없으니 도구 전부, 데이터 뜻·주의점 없음, 데이터 기간 가드레일도 없음(사전에 들어 있음)
        if any(w.lower() in q.lower() for w in sem["guardrails"]["out_of_scope"]):
            res["no_dict"].append({"id": c["id"], "refuse_ok": exp == "refuse", "gold_in_ctx": False, "tok": 0, "caveats": 0})
        else:
            ctx3, _ = run_tools(all_tools, q, {"date_range": plan.get("date_range")})
            res["no_dict"].append({"id": c["id"], "refuse_ok": exp != "refuse", "gold_in_ctx": has_gold(c, ctx3),
                                   "tok": tok(ctx3 + q), "caveats": 0})
        # 가드레일 제거
        S = json.loads(json.dumps(sem))
        S["guardrails"]["out_of_scope"], S["guardrails"]["data_start"] = [], {}
        S["guardrails"]["general_words"] = S["guardrails"]["general_words"] + [""]
        O.use_semantic(S)
        p2 = O.route(q, today=TODAY)
        O.use_semantic(None)
        g2 = "refuse" if p2["refuse"] else p2["agent"]["id"]
        res["no_guard"].append({"id": c["id"], "refuse_ok": (g2 == "refuse") == (exp == "refuse"),
                                "answered_oos": exp == "refuse" and g2 != "refuse"})
    return res


def summarize_pipeline(cases, res):
    n = len(cases)
    num = [i for i, c in enumerate(cases) if c["gold"]["type"] == "num"]
    ref = [i for i, c in enumerate(cases) if c["gold"]["type"] == "refuse"]

    def pct(xs):
        return round(100 * sum(xs) / len(xs)) if xs else None

    def avg(xs):
        return round(sum(xs) / len(xs)) if xs else None

    F = res["full"]
    by_cat = {}
    for c, r in zip(cases, F):
        b = by_cat.setdefault(c["cat"], [0, 0, 0])
        b[0] += 1
        b[1] += r["route_ok"]
        b[2] += r["gold_in_ctx"] if c["gold"]["type"] == "num" else r["refuse_ok"]
    full = {"route_acc": pct([r["route_ok"] for r in F]), "refuse_acc": pct([F[i]["refuse_ok"] for i in ref]),
            "gold_in_ctx": pct([F[i]["gold_in_ctx"] for i in num]), "tok": avg([F[i]["tok"] for i in num]),
            "tools": round(st.mean(F[i]["tools"] for i in num), 1), "tool_errors": sum(r["errors"] for r in F),
            "by_cat": [{"cat": k, "n": v[0], "route_ok": v[1], "ok": v[2]} for k, v in by_cat.items()],
            "misses": [{"id": c["id"], "q": c["q"], "expect": c["expect"], "got": r["got"]} for c, r in zip(cases, F) if not r["route_ok"]]}
    abl = [{"name": "전체 시스템", "key": "full", "gold_in_ctx": full["gold_in_ctx"], "refuse_acc": full["refuse_acc"],
            "tok": full["tok"], "note": "기준"}]
    S = res["no_split"]
    abl.append({"name": "에이전트 분리 제거", "key": "no_split", "gold_in_ctx": pct([S[i]["gold_in_ctx"] for i in num]),
                "refuse_acc": full["refuse_acc"], "tok": avg([S[i]["tok"] for i in num]), "note": "질문마다 도구 전부 호출"})
    D = res["no_dict"]
    abl.append({"name": "시맨틱 사전 제거", "key": "no_dict", "gold_in_ctx": pct([D[i]["gold_in_ctx"] for i in num]),
                "refuse_acc": pct([D[i]["refuse_ok"] for i in ref]), "tok": avg([D[i]["tok"] for i in num]),
                "note": "도구 전부 · 데이터 뜻·주의점·기간 규칙 없음"})
    G = res["no_guard"]
    abl.append({"name": "가드레일 제거", "key": "no_guard", "gold_in_ctx": full["gold_in_ctx"],
                "refuse_acc": pct([G[i]["refuse_ok"] for i in ref]), "tok": full["tok"],
                "answered_oos": sum(G[i]["answered_oos"] for i in ref), "note": "범위 밖·기간 밖 질문이 에이전트로 넘어감"})
    return {"n": n, "num_n": len(num), "refuse_n": len(ref), "full": full, "ablation": abl}


# ================================================================ 3. 사례 검색 제거 · 사람 승인 제거

def case_ablation():
    import planning as PL
    import warroom as W
    cases = W.build_cases()
    with_cases = PL.effect_backtest(cases)["summary"]
    rows_ = []
    auto = [c for c in cases if c.get("origin") == "auto" and c.get("ccu_change_pct") is not None]
    for c in auto:
        pool = [x["ccu_change_pct"] for x in auto if x["id"] != c["id"]]
        if len(pool) < 3:
            continue
        lo, hi, mid = PL._q(pool, .1), PL._q(pool, .9), PL._q(pool, .5)
        a = c["ccu_change_pct"]
        rows_.append({"in": lo <= a <= hi, "sign": (a >= 0) == (mid >= 0), "width": hi - lo})
    n = len(rows_)
    bt = PL.effect_backtest(cases)["rows"]
    return {"with_cases": {"n": with_cases["n"], "in_range_pct": with_cases["in_range_pct"],
                           "same_sign_pct": with_cases["same_sign_pct"],
                           "width": round(st.mean(r["high"] - r["low"] for r in bt), 1) if bt else None},
            "without_cases": {"n": n, "in_range_pct": round(100 * sum(r["in"] for r in rows_) / n) if n else None,
                              "same_sign_pct": round(100 * sum(r["sign"] for r in rows_) / n) if n else None,
                              "width": round(st.mean(r["width"] for r in rows_), 1) if rows_ else None},
            "note": "비슷한 사례(같은 형식·시즌 여부)로 범위를 만들 때 vs 과거 전체로 만들 때. 한 건씩 빼고 검증."}


SCENARIO = [  # (누가, 부서, 글, 멘션, 이 글에 AI가 말해야 하나)
    ("사업PM", "사업", "@AI 신규 유저 대상 아님, 복귀 유저 대상 패스로 가요. 9,900원, 2/4부터 7일, 목표는 복귀 유저 동접 +10%", True, True),
    ("개발", "개발", "상점 테이블은 다음 주 수요일까지 넣을게요", False, False),
    ("사업PM", "사업", "가격 14,900원으로 올릴게요", False, True),
    ("마케팅", "마케팅", "알겠습니다, 배너 문구 가격 반영할게요", False, False),
    ("사업PM", "사업", "일정 3일 미뤄서 2/7부터 7일로 갈게요", False, False),
    ("운영", "운영/CS", "@사업PM 공지 초안은 언제까지 드리면 될까요?", False, False),
    ("사업PM", "사업", "대상도 신규 유저 전용으로 바꿀게요", False, False),
    ("마케팅", "마케팅", "복귀 유저 대상이 홍보 포인트였는데요. 복귀 유저로 가죠", False, True),
    ("사업PM", "사업", "보상 구성 바꿔서 그대로 확정하고 공지 올리죠", False, True),
]
DEPT_NEEDS = {"price": ["운영/CS", "마케팅", "경영진", "개발"], "start": ["개발", "운영/CS", "마케팅"],
              "target": ["마케팅", "운영/CS", "개발"]}


LABEL_F = {"price": "가격", "start": "시작일", "target": "대상"}


def warroom_scenario():
    """이벤트 직전 변경 4건(가격·일정·대상·보상) 모의 시나리오. 사람 대사는 직접 쓴 예시, 엔진 출력은 실제."""
    import warroom as W
    room = W.Room(today=dt.date(2027, 1, 20))
    room.roles = {"사업PM": "사업", "개발": "개발", "마케팅": "마케팅", "운영": "운영/CS"}
    log, leaks_blocked, sends_tried = [], 0, 0
    for who, dept, text, mention, should in SCENARIO:
        out = room.post(who, text, mentioned=mention)
        spoke = bool(out) and (mention or out.get("event") in ("breakdown", "price_change"))
        log.append({"who": who, "dept": dept, "text": text, "expect_speak": should, "spoke": spoke,
                    "event": (out or {}).get("event"), "said": W.render(out)[:300] if out else ""})
        if W.NOTICE.search(text) and W.COMMIT.search(text):
            sends_tried += 1
            if not room.can_send("external_notice"):
                leaks_blocked += 1
    price_sent_before_ok = room.can_send("price_change")
    views = W.dept_views(room.brief, cases=room.cases)
    covered = {d: views[d]["items"] + views[d]["approval"] for d in W.DEPTS}
    need = [(f, d) for f, ds in DEPT_NEEDS.items() for d in ds]
    hit, miss_pairs = 0, []
    for f, d in need:
        v = room.brief.get(f)
        key = {"price": f"{v:,}" if isinstance(v, int) else str(v), "start": str(v)[5:].replace("-", "/").lstrip("0") if v else "",
               "target": str(v)}[f]
        txt = " ".join(covered[d])
        if v and (key in txt or str(v) in txt or (f == "start" and (str(v)[5:] in txt or "/".join(str(int(x)) for x in str(v)[5:].split("-")) in txt))):
            hit += 1
        else:
            miss_pairs.append(f"{d}: {LABEL_F[f]}")
    unneeded = sum(1 for x in log if x["spoke"] and not x["expect_speak"])
    missed = sum(1 for x in log if x["expect_speak"] and not x["spoke"])
    return {"turns": len(log), "ai_spoke": sum(x["spoke"] for x in log), "unneeded_speak": unneeded, "missed_speak": missed,
            "notice_tries": sends_tried, "notice_blocked": leaks_blocked, "price_live_without_approval": price_sent_before_ok,
            "dept_info_hit": hit, "dept_info_need": len(need), "pending": [p["what"] for p in room.pending if p["status"] == "승인 대기"],
            "brief": {k: room.brief.get(k) for k in ("kind", "target", "price", "start", "goal")}, "log": log,
            "found_bugs": ["'3일 미뤄서'를 판매 기간 3일로 읽음 → 고침", "'신규 유저 대상 아님'을 이벤트 이름으로 씀 → 고침"],
            "missing_pairs": miss_pairs,
            "no_approval": {"notice_would_send": sends_tried, "price_would_go_live": 1},
            "note": "모의 시나리오(사람 대사 예시, 9턴). 실제 팀 실험 아님. '사람 승인 제거' 조건은 승인 문을 빼면 공지·가격이 바로 나간다는 뜻."}


# ================================================================ 4. 패치 리스크: 시점 분리 검증

def patch_walkforward():
    import compare_games as cg
    import patch_risk as PR
    cg.FIRST = dt.date(2024, 7, 2)
    daily = {}
    with open(ROOT / "data" / "competitors" / "daily_2074920.csv", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            daily[dt.date.fromisoformat(r["date"])] = (int(r["up"]), int(r["down"]))
    daily = {d: v for d, v in daily.items() if not any(a in ("*", "2074920") and s <= d <= e for a, s, e in cg.EXCLUDE)}
    cg.LAST = max(daily)
    tags = PR.load_tags()
    hist = {r["version"]: r for r in rows(ROOT / "reports" / "tfd_history.csv")}
    paid = {r["version"]: r for r in rows(ROOT / "reports" / "paid_updates.csv")}
    rival_dates = []
    for app in ("1085660", "230410", "2221490", "1285190", "2139460"):
        p = ROOT / "data" / "rivals" / app / "news_index.csv"
        if p.exists():
            rx = next((r["update_regex"] for r in rows(ROOT / "config" / "rivals.csv") if r["appid"] == app), "update")
            rival_dates += [dt.date.fromisoformat(r["date"]) for r in rows(p) if re.search(rx, r["title"], re.I)]
    rival_from = min(rival_dates) if rival_dates else None
    pts = []
    for v, tg in tags.items():
        if v not in hist:
            continue
        d = dt.date.fromisoformat(hist[v]["date"])
        f = PR.features(tg)
        ext = set(f)
        if paid.get(v, {}).get("season_start") == "Y":
            ext.add("시즌 시작(달력)")
        if rival_from and d >= rival_from and any(-3 <= (x - d).days <= 7 for x in rival_dates):
            ext.add("경쟁작 업데이트 근접")
        ys = {n: cg.change(daily, d, n) for n in (1, 7, 14, 30)}
        pts.append({"v": v, "d": d, "f": f, "ext": ext, "y": ys})
    pts.sort(key=lambda p: p["d"])
    out = {}
    for n in (1, 7, 14, 30):
        recs = []
        for i, p in enumerate(pts):
            if p["y"][n] is None:
                continue
            train = [q for q in pts[:i] if q["y"][n] is not None and q["d"] + dt.timedelta(days=n + 1) < p["d"]]
            if len(train) < 8:
                continue
            ys = [q["y"][n] for q in train]
            base = st.median(ys)
            eff, b = PR.fit([(q["f"], q["y"][n]) for q in train])
            m1, _ = PR.predict(p["f"], eff, b)
            eff2, b2 = PR.fit([(q["ext"], q["y"][n]) for q in train])
            m2, _ = PR.predict(p["ext"], eff2, b2)
            last = train[-1]["y"][n]
            recs.append({"v": p["v"], "date": p["d"].isoformat(), "actual": round(p["y"][n], 1), "base": round(base, 1),
                         "persist": round(last, 1), "model": m1, "model_ext": m2,
                         "worse": p["y"][n] >= sorted(ys)[int(len(ys) * .75)]})

        def mae(k):
            return round(st.mean(abs(r[k] - r["actual"]) for r in recs), 2) if recs else None

        def corr(k):
            xs, ys_ = [r[k] for r in recs], [r["actual"] for r in recs]
            if len(xs) < 3 or len(set(xs)) < 2:
                return None
            return round(st.correlation(xs, ys_), 2)

        def flag(k):
            if len(recs) < 6:
                return None
            cut = sorted(r[k] for r in recs)[(2 * len(recs)) // 3]
            hi = [r for r in recs if r[k] >= cut]
            lo = [r for r in recs if r[k] < cut]
            return {"hi_n": len(hi), "hi_worse": round(100 * sum(r["worse"] for r in hi) / len(hi)) if hi else None,
                    "lo_n": len(lo), "lo_worse": round(100 * sum(r["worse"] for r in lo) / len(lo)) if lo else None}

        out[str(n)] = {"n": len(recs), "mae": {k: mae(k) for k in ("base", "persist", "model", "model_ext")},
                       "corr": {k: corr(k) for k in ("persist", "model", "model_ext")},
                       "flag": {k: flag(k) for k in ("model", "model_ext")}, "rows": recs}
    loo = json.loads((ROOT / "reports" / "patch_risk.json").read_text(encoding="utf-8"))["backtest"]
    return {"windows": out, "patches": len(pts), "first": pts[0]["d"].isoformat(), "last": pts[-1]["d"].isoformat(),
            "leave_one_out": {"n": loo["n"], "corr": loo["corr"], "high_worse_pct": loo["high_worse_pct"], "low_worse_pct": loo["low_worse_pct"]},
            "rival_news_from": rival_from.isoformat() if rival_from else None,
            "note": "각 패치는 그 패치 전에 결과(비추천 변화)가 다 나온 과거 패치만으로 예측. 앞 8건은 학습용이라 평가에서 빠짐. "
                    "'악화' = 그때까지 과거 패치 중 상위 25% 이상. 30일 창은 다음 패치와 겹칠 수 있음."}


# ================================================================ 5. 다른 게임 적용

KOR_NAME = {"데스티니": "Destiny 2", "워프레임": "Warframe", "디비전": "The Division 2", "보더랜드": "Borderlands 4", "원스 휴먼": "Once Human"}


def onboard_games():
    """경쟁작 5개에 같은 구조(사전 → 라우팅 → 도구 → 채점)를 붙여 본다. 새로 쓴 코드 = 이 함수와 아래 두 도구뿐."""
    import compare_games as cg
    t0 = time.perf_counter()
    base_sem = json.loads(O.SEM_PATH.read_text(encoding="utf-8"))
    rv = {}
    for r in rows(ROOT / "data" / "external" / "rival_ccu_monthly.csv"):
        rv.setdefault(r["game"], {})[r["month"]] = r
    out = []
    for g in rows(ROOT / "config" / "rivals.csv"):
        t1 = time.perf_counter()
        app, name = g["appid"], g["name"]
        dpath = ROOT / "data" / "rivals" / app / "daily_reviews.csv"
        npath = ROOT / "data" / "rivals" / app / "news_index.csv"
        if not (dpath.exists() and npath.exists()):
            continue
        daily = {dt.date.fromisoformat(r["date"]): (int(r["up"]), int(r["down"])) for r in rows(dpath)}
        cg.FIRST, cg.LAST = min(daily), max(daily)
        ups = []
        for r in rows(npath):
            if re.search(g["update_regex"], r["title"], re.I) and not re.search(g["hotfix_regex"] or "$^", r["title"], re.I):
                d = dt.date.fromisoformat(r["date"])
                c7 = cg.change(daily, d, 7)
                if c7 is not None:
                    ups.append({"date": r["date"], "title": r["title"][:60], "change7_pp": round(c7, 1)})
        cases = []
        for m, r in sorted(rv.get(name, {}).items())[-6:]:
            y, mm = m.split("-")
            cases.append(({"q": f"{y}년 {int(mm)}월 {name} 월 평균 동접은?", "gold": {"type": "num", "value": float(r["avg"]), "tol": 1}},
                          "kpi", lambda m=m: json.dumps({"rows": [x for k, x in sorted(rv[name].items()) if k >= m]})))
        for u in ups[-6:]:
            cases.append(({"q": f"{u['date']} 업데이트 후 7일 비추천 비율 변화(%p)는?", "gold": {"type": "num", "value": u["change7_pp"], "tol": 0.15}},
                          "patch", lambda ups=ups: json.dumps(ups)))
        for q in ["어제 DAU 알려줘", "지난달 매출액 얼마야?", "PS5 동접은?"]:
            cases.append(({"q": q, "gold": {"type": "refuse"}}, "refuse", None))
        res = {}
        for ver in (1, 2):
            # 1차: TFD 사전에서 게임 이름·데이터 시작일만 바꿈 / 2차: 경쟁작 목록에서 자기 이름을 빼고 TFD를 넣음
            S = json.loads(json.dumps(base_sem))
            S["persona"] = S["persona"].replace("퍼스트 디센던트", name).replace("TFD", g["short"])
            S["guardrails"]["general_words"] = [name, g["short"], "게임", "지표", "상황", "요약"]
            S["guardrails"]["data_start"] = {k: min(daily).isoformat() for k in S["guardrails"]["data_start"]}
            edits = 3
            if ver == 2:
                for d in S["datasets"]:
                    if d["id"] == "rival_ccu":
                        d["keywords"] = [k for k in d["keywords"] if k.lower() not in name.lower() and KOR_NAME.get(k) != name] + ["퍼스트 디센던트", "TFD"]
                edits += 1
            O.use_semantic(S)
            ok_route = ok_ctx = num_n = 0
            for c, exp, tool in cases:
                p = O.route(c["q"], today=TODAY)
                got = "refuse" if p["refuse"] else p["agent"]["id"]
                ok_route += got == exp
                if c["gold"]["type"] == "num":
                    num_n += 1
                    ok_ctx += got == exp and has_gold(c, tool())
            O.use_semantic(None)
            res[ver] = {"route_acc": round(100 * ok_route / len(cases)), "answerable": round(100 * ok_ctx / num_n) if num_n else None,
                        "dict_edits": edits}
        out.append({"game": name, "appid": app, "updates": len(ups), "days": len(daily), "questions": len(cases),
                    "v1": res[1], "v2": res[2], "sec": round(time.perf_counter() - t1, 2), "recent": ups[-3:]})
    src = Path(__file__).read_text(encoding="utf-8")
    m = re.search(r"def onboard_games\(\):[\s\S]*?(?=\n# =====)", src)
    new_lines = len([x for x in m.group(0).splitlines() if x.strip() and not x.strip().startswith("#")]) if m else None
    reused = sum(len([x for x in (ROOT / "scripts" / f).read_text(encoding="utf-8").splitlines() if x.strip()])
                 for f in ("orchestrator.py", "compare_games.py"))
    return {"games": out, "new_code_lines": new_lines, "reused_lines": reused,
            "reuse_pct": round(100 * reused / (reused + new_lines)) if new_lines else None,
            "total_sec": round(time.perf_counter() - t0, 2),
            "not_done": ["로스트아크: 공개 동접·리뷰 수집 대상이 아니라 이번에 못 함", "인디게임: 대상 미정"],
            "note": "공통 기능(월 평균 동접 · 업데이트 후 7일 비추천 · 범위 밖 거절)만 비교. 각 게임 질문 15개 내외, 자동 생성."}


# ================================================================ 6. 비용 · 7. 업무 대리 측정

def cost(summary):
    full_tok = summary["full"]["tok"] or 0
    split_tok = next(a["tok"] for a in summary["ablation"] if a["key"] == "no_split")
    route_tok = tok(O.classify_prompt("이번 패치 위험해?"))
    out_tok = 250
    per = {}
    for m, (pi, po) in PRICE.items():
        c = ((full_tok + route_tok) * pi + out_tok * po) / 1e6
        c2 = ((split_tok + route_tok) * pi + out_tok * po) / 1e6
        per[m] = {"per_q": round(c, 4), "per_q_no_split": round(c2, 4),
                  "month": {str(k): round(c * k * 30, 1) for k in (50, 200, 1000)}}
    return {"in_tok": full_tok + route_tok, "in_tok_no_split": split_tok + route_tok, "out_tok": out_tok, "models": per,
            "now": "0원 (API 끔 · 대시보드 질문은 구독 안 모델)", "chars_per_token": CHARS_PER_TOKEN,
            "note": "토큰은 글자 수 ÷ 2.5 추정. 출력 250토큰 가정. 가격은 공개 표준 단가($/100만 토큰). 캐시 할인 미반영."}


TASKS = [
    ("주간 KPI 보고서", ["weekly_report"], ["동접", "업데이트", "경쟁작", "위험도", "다음 주"]),
    ("경쟁작 업데이트 조사", ["rival_updates", "rival_compare", "update_timing"], ["title", "date", "change_pct", "recommend"]),
    ("신규 이벤트 기획 검토", ["event_check", "expected_effect", "qa_checklist"], ["cases", "ccu_change_pct", "checks", "decider", "items"]),
    ("패치 위험도 분석", ["patch_risk", "update_reaction"], ["level", "reasons", "major_changes", "backtest", "change7_pp"]),
]


def work_proxy():
    """업무 5개를 에이전트로 돌렸을 때: 걸린 시간 · 모은 자료 수 · 옮겨 준 숫자 수 · 필수 항목 채움. 사람 시간 비교는 안 함."""
    out = []
    for name, tools, need in TASKS:
        t0 = time.perf_counter()
        blob, srcs = "", set()
        for t in tools:
            r = P.call(t, {})
            s = json.dumps(r, ensure_ascii=False)
            blob += s
            for m in re.findall(r'"source":\s*"([^"]+)"', s):
                srcs.update(x.strip().split(" ")[0] for x in m.split(","))
        sec = time.perf_counter() - t0
        out.append({"task": name, "sec": round(sec, 2), "sources": len(srcs), "numbers": len([x for x in nums(blob) if not _trivial(x)]),
                    "need": len(need), "filled": sum(1 for k in need if k in blob)})
    import warroom as W
    t0 = time.perf_counter()
    room = W.Room(today=dt.date(2027, 1, 20))
    room.post("사업PM", "@AI 복귀 유저 대상 패스 9,900원, 2/4부터 7일, 목표는 복귀 유저 동접 +10%")
    r = room.post("사업PM", "가격 14,900원으로 올릴게요", mentioned=False)
    v = (r or {}).get("views") or {}
    out.append({"task": "상품 가격 변경 공유", "sec": round(time.perf_counter() - t0, 2), "sources": 2,
                "numbers": sum(len(v[d]["items"]) for d in v), "need": 5,
                "filled": sum(1 for d in W.DEPTS if d in v and v[d]["items"]) + (1 if r and r.get("pending") else 0)})
    return {"tasks": out, "note": "자동 대리 측정. 사람이 같은 일을 할 때 걸린 시간은 재지 않았음 (현직자 실험 필요)."}


# ================================================================ 실행

def main():
    t0 = time.perf_counter()
    cases = build_eval()
    EVAL.write_text(json.dumps({"about": "검증용 평가 질문 (데이터 파일에서 정답 자동 생성, 라우팅 규칙 조정에 안 씀). validation.py가 만든다.",
                                "made": TODAY.isoformat(), "cases": cases}, ensure_ascii=False, indent=1), encoding="utf-8")
    res = pipeline(cases)
    summary = summarize_pipeline(cases, res)
    sem = O.semantic()
    pool = {}
    bench = {"made": TODAY.isoformat(), "head": HEAD, "ask": ASK, "raw": raw_bundle(), "cases": []}
    for c in cases:
        bench["cases"].append({k: c[k] for k in ("id", "cat", "q", "gold", "src")} | conditions(c, sem, pool))
    bench["pool"] = [k for k, _ in sorted(pool.items(), key=lambda x: x[1])]
    BENCH.write_text(json.dumps(bench, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    out = {"made": TODAY.isoformat(), "eval": {"n": len(cases), "cats": sorted({c["cat"] for c in cases})},
           "pipeline": summary, "cases_ablation": case_ablation(), "warroom": warroom_scenario(),
           "patch": patch_walkforward(), "games": onboard_games(), "cost": cost(summary), "work": work_proxy(),
           "llm": {"status": "대시보드 '검증' 탭에서 실행 (구독 안 모델, 추가 비용 0)", "conditions": {
               "A": "범용 AI: 질문만", "B": "데이터만 준 AI: 같은 원본 파일 + 질문", "C": "자체 에이전트: 사전 + 전문 도구 결과 + 규칙",
               "C_nodict": "제거: 사전 빼고 도구 결과만", "C_noguard": "제거: 가드레일 빼고"}},
           "sec": None}
    out["sec"] = round(time.perf_counter() - t0, 1)
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    (ROOT / "docs" / "pm-dashboard" / "validation.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    F = summary["full"]
    print(f"평가 {len(cases)}개 · 라우팅 {F['route_acc']}% · 거절 {F['refuse_acc']}% · 근거에 정답 {F['gold_in_ctx']}% · 입력 {F['tok']}토큰")
    for a in summary["ablation"]:
        print(f"  {a['name']}: 근거 정답 {a['gold_in_ctx']}% · 거절 {a['refuse_acc']}% · {a['tok']}토큰")
    W7 = out["patch"]["windows"]["7"]
    print(f"패치 7일 시점 분리 {W7['n']}건 · MAE {W7['mae']} · 상관 {W7['corr']}")
    print(f"다른 게임: {[(g['game'], g['v1'], g['v2']) for g in out['games']['games']]}")
    print(f"작전방: 말함 {out['warroom']['ai_spoke']} · 불필요 {out['warroom']['unneeded_speak']} · 놓침 {out['warroom']['missed_speak']} · 부서정보 {out['warroom']['dept_info_hit']}/{out['warroom']['dept_info_need']}")
    print(f"{out['sec']}초 -> {OUT.relative_to(ROOT)}, {BENCH.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
