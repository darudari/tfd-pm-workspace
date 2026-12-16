"""오케스트레이터·가드레일·모니터링 테스트."""
import datetime as dt
import json
import shutil
import subprocess
from pathlib import Path

import pytest

import orchestrator as O
import qa_monitor as M

ROOT = Path(__file__).resolve().parent.parent
D = dt.date(2026, 12, 16)


def test_routing_eval_set_all_correct():
    ev = M.routing_eval(D)
    assert ev["misses"] == [], ev["misses"]


@pytest.mark.parametrize("q,label,start,end", [
    ("어제 동접", "어제", "2026-12-15", "2026-12-15"),
    ("최근 7일 동접", "최근 7일", "2026-12-09", "2026-12-16"),
    ("지난달 패스 효과", "지난달", "2026-11-01", "2026-11-30"),
    ("이번 주 동접", "이번 주", "2026-12-14", "2026-12-16"),
    ("11월 동접", "2026-11", "2026-11-01", "2026-11-30"),
    ("2025년 3월 동접", "2025-03", "2025-03-01", "2025-03-31"),
])
def test_relative_dates(q, label, start, end):
    r = O.parse_dates(q, D)
    assert (r["label"], r["start"], r["end"]) == (label, start, end)


def test_range_is_clamped():
    r = O.parse_dates("최근 60개월 동접", D)
    assert r["clamped"] and r["start"] == "2024-12-01"


def test_every_agent_tool_exists_and_dataset_defined():
    import pm_tools as T
    S = O.semantic()
    ids = {d["id"] for d in S["datasets"]}
    for a in S["agents"]:
        assert set(a["tools"]) <= set(T.BY_NAME), a["id"]
        assert set(a["datasets"]) <= ids, a["id"]
    for d in S["datasets"]:
        assert d["caveats"] and d["keywords"] and d["measured"], d["id"]


def test_system_prompt_has_persona_format_and_caveats():
    p = O.route("이번 패치 위험해?", D)
    s = O.system_prompt(p)
    assert "10년차" in s and "추가 분석 제안" in s and "leave-one-out" in s


def test_monitor_flags_and_logs(tmp_path):
    e = M.log_qa({"channel": "test", "question": "q", "agent": "kpi", "tools_used": [], "answer": "숫자 4321",
                  "unverified": ["4321"]})
    assert set(e["flags"]) >= {"unverified_numbers", "format_missing", "no_tool_used"}
    assert len(M.read_logs()) == 1 and "user" not in json.dumps(e)


@pytest.mark.skipif(not shutil.which("node"), reason="node 없음")
def test_dashboard_router_matches_python():
    """대시보드(router.js)와 파이썬 오케스트레이터가 평가 세트에서 같은 에이전트로 보내는지."""
    cases = json.loads((ROOT / "config" / "eval_questions.json").read_text(encoding="utf-8"))["cases"]
    js = f"""
const R=require({json.dumps(str(ROOT / 'docs/pm-dashboard/router.js'))});
const S=require({json.dumps(str(ROOT / 'config/semantic.json'))});
const qs={json.dumps([c['q'] for c in cases], ensure_ascii=False)};
console.log(JSON.stringify(qs.map(q=>{{const p=R.route(q,S,new Date('2026-12-16T12:00:00+09:00'));return p.refuse?'refuse':p.agent.id}})));"""
    out = json.loads(subprocess.run(["node", "-e", js], capture_output=True, text=True, check=True).stdout)
    py = ["refuse" if (p := O.route(c["q"], D))["refuse"] else p["agent"]["id"] for c in cases]
    assert out == py


def test_planning_effect_and_qa():
    import planning as PL
    e = PL.expected_effect("설 연휴 복귀 유저 패스")
    assert e["basis"] == "같은 형식" and e["ccu_change_pct"]["n"] >= 3
    assert e["ccu_change_pct"]["low"] <= e["ccu_change_pct"]["mid"] <= e["ccu_change_pct"]["high"]
    bt = e["backtest"]
    assert bt["n"] >= 15 and 0 <= bt["in_range_pct"] <= 100
    r = PL.expected_effect("성장 재료 부스트 번들 보상 하향")
    assert {a["signal"] for a in r["risk_adds"]} == {"유료 성능 상품", "보상 하향"}
    qa = PL.qa_checklist("설 연휴 복귀 유저 패스 9,900원 2/4부터 7일, 목표 복귀 유저 동접 +10%")
    areas = {i["area"] for i in qa["items"]}
    assert {"대상", "결제", "기간", "보상"} <= areas and qa["items"][0]["priority"] == "높음"
    assert any("기획 확인" == i["area"] for i in PL.qa_checklist("번들 하나 팔자")["items"])  # 빠진 정보는 맨 위
    v = PL.monetization_voice()
    assert v["rows"] and all(0 <= r["neg_pay_pct"] <= 100 for r in v["rows"] if r["neg_pay_pct"] is not None)


@pytest.mark.skipif(not shutil.which("node"), reason="node 없음")
def test_dashboard_planner_matches_python():
    """대시보드(plan.js)와 파이썬(planning.py)의 예상 효과 범위·QA 항목 수가 같은지."""
    import planning as PL
    import re as _re
    html = (ROOT / "docs" / "pm-dashboard" / "index.html").read_text(encoding="utf-8")
    data = _re.search(r'id="biz-data" type="application/json">(.*?)</script>', html, _re.S).group(1).replace("<\\/", "</")
    (ROOT / "tests" / ".bizdata.json").write_text(data, encoding="utf-8")
    briefs = ["설 연휴 복귀 유저 패스", "성장 재료 부스트 번들 보상 하향", "니어 콜라보 상품", "시즌 5 시작 배틀패스"]
    js = f"""const P=require({json.dumps(str(ROOT / 'docs/pm-dashboard/plan.js'))});const D=require({json.dumps(str(ROOT / 'tests/.bizdata.json'))});
console.log(JSON.stringify({json.dumps(briefs, ensure_ascii=False)}.map(b=>{{const e=P.expectedEffect(b,D);return [e.ccu_change_pct,e.neg7_pp,e.risk_adds.length]}})));"""
    try:
        out = json.loads(subprocess.run(["node", "-e", js], capture_output=True, text=True, check=True).stdout)
    finally:
        (ROOT / "tests" / ".bizdata.json").unlink(missing_ok=True)
    for b, (c, n, k) in zip(briefs, out):
        e = PL.expected_effect(b)
        strip = lambda r: r and {x: r[x] for x in ("low", "mid", "high", "n")}
        assert strip(e["ccu_change_pct"]) == c and strip(e["neg7_pp"]) == n and len(e["risk_adds"]) == k, b


def test_revenue_estimate_is_a_labeled_range():
    import planning as PL
    r = PL.revenue_estimate()
    L = r["latest"]
    assert L["low"]["revenue"] < L["mid_revenue"] < L["high"]["revenue"]
    assert all(a["source"].startswith("https://") for a in r["assumptions"])
    assert "실제 매출 아님" in r["note"] and "Steam" in r["note"]
    # 계산식 확인: 낮게 = 최고 동접 ÷ 0.31 ÷ 0.33 × 2% × $20
    assert abs(L["low"]["revenue"] - L["peak_ccu"] / 0.31 / 0.33 * 0.02 * 20) <= 2
