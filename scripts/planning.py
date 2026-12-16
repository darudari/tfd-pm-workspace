"""기획 도우미: 이벤트·상품 기획 한 줄 -> 예상 효과 범위 · QA 체크리스트 · 과금 반응(매출 대리 지표).

- expected_effect(brief): 과거 비슷한 업데이트(같은 형식, 시즌 시작 여부 같음)의 출시 달 동접 변화와 7일 비추천 변화로
  예상 범위(10~90% 구간)를 낸다. 위험 신호(성능 상품·보상 하향)가 있으면 과거 영향(%p)을 덧붙인다.
- effect_backtest(): 같은 규칙을 과거 사례마다 "그 사례를 빼고" 다시 계산해 실제 값이 범위·방향에 맞았는지 센다 (정직한 적중률).
- qa_checklist(brief): 기획 필드(형식·대상·가격·기간·위험 신호)와 과거 교훈으로 출시 전 QA 체크리스트를 만든다.
- monetization_voice(): Steam 리뷰 중 과금 언급 비율(월별, 비추천/추천) = 매출 위험의 대리 지표.
모두 규칙·통계라 비용 0. 숫자는 저장소 파일에서만. 월 단위 상관이지 인과가 아니다.
"""

import json
import re
import sys
from pathlib import Path
from statistics import median

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import warroom as W  # noqa: E402


def _q(vals, p):
    """선형 보간 분위수 (표본이 작아 numpy 없이)."""
    v = sorted(vals)
    if not v:
        return None
    k = (len(v) - 1) * p
    lo, hi = int(k), min(int(k) + 1, len(v) - 1)
    return round(v[lo] + (v[hi] - v[lo]) * (k - lo), 1)


def _pool(cases, kind, season, exclude=None):
    """비슷한 과거 사례: 같은 형식 + 시즌 시작 여부 같음. 3건 미만이면 형식 무시(시즌 여부만 같게)."""
    base = [c for c in cases if c.get("origin") == "auto" and c.get("id") != exclude
            and ("시즌 시작" in c.get("features", [])) == bool(season)]
    same = [c for c in base if c.get("kind") == kind]
    return (same, "같은 형식") if len([c for c in same if c.get("ccu_change_pct") is not None]) >= 3 else (base, "형식 무관 (같은 형식 사례 3건 미만)")


def _range(pool, key):
    vals = [c[key] for c in pool if c.get(key) is not None]
    if not vals:
        return None
    return {"low": _q(vals, .1), "mid": _q(vals, .5), "high": _q(vals, .9), "min": min(vals), "max": max(vals), "n": len(vals)}


def expected_effect(brief="설 연휴 복귀 유저 패스"):
    b = W.parse_brief(brief) if isinstance(brief, str) else brief
    cases = W.build_cases()
    pool, basis = _pool(cases, b.get("kind"), b.get("season_start"))
    ccu, neg = _range(pool, "ccu_change_pct"), _range(pool, "neg7_pp")
    eff = W._risk_effects()
    adds = []
    for flag, name in (("power", "유료 성능 상품"), ("reward_cut", "보상 하향")):
        if b.get(flag) and name in eff:
            e = eff[name]
            adds.append({"signal": name, "neg7_add_pp": round(e["with_pp"] - e["without_pp"], 1), "n": e["n"]})
    bt = effect_backtest(cases)
    line = ""
    if ccu:
        line = f"출시 달 동접 {ccu['low']:+g}% ~ {ccu['high']:+g}% (중앙 {ccu['mid']:+g}%, {ccu['n']}건)"
        if neg:
            line += f" · 7일 비추천 {neg['low']:+g} ~ {neg['high']:+g}%p"
        if adds:
            line += " · 위험 신호 " + ", ".join(f"{a['signal']} +{a['neg7_add_pp']}%p" for a in adds)
    return {"brief": {k: b.get(k) for k in ("title", "kind", "target", "price", "start", "days", "season_start", "power", "reward_cut")},
            "basis": basis, "ccu_change_pct": ccu, "neg7_pp": neg, "risk_adds": adds, "line": line or "비슷한 과거 사례가 없어 범위를 낼 수 없음",
            "cases": [{"id": c["id"], "date": c["date"], "kind": c["kind"], "ccu_change_pct": c.get("ccu_change_pct"),
                       "neg7_pp": c.get("neg7_pp")} for c in pool if c.get("ccu_change_pct") is not None][-6:],
            "backtest": bt["summary"],
            "note": "10~90% 구간. 과거 검증에서 실제 값이 이 범위에 든 비율은 backtest.in_range_pct (월 단위 동접은 잡음이 커서 낮음). 같은 달 다른 업데이트 효과가 섞이고 매출 금액이 아님. 일별 동접(12/11~)이 쌓이면 7일 단위로 좁힐 수 있음.",
            "source": "reports/paid_updates.csv, reports/tfd_history.csv, reports/patch_risk.json"}


def effect_backtest(cases=None):
    """한 건씩 빼고 나머지로 범위를 만들어, 빼 둔 실제 값이 범위 안·같은 방향인지."""
    cases = cases if cases is not None else W.build_cases()
    rows = []
    for c in cases:
        if c.get("origin") != "auto" or c.get("ccu_change_pct") is None:
            continue
        pool, _ = _pool(cases, c["kind"], "시즌 시작" in c.get("features", []), exclude=c["id"])
        r = _range(pool, "ccu_change_pct")
        if not r or r["n"] < 3:
            continue
        a = c["ccu_change_pct"]
        rows.append({"id": c["id"], "kind": c["kind"], "actual": a, "low": r["low"], "high": r["high"], "mid": r["mid"],
                     "in_range": r["low"] <= a <= r["high"], "same_sign": (a >= 0) == (r["mid"] >= 0)})
    n = len(rows)
    s = {"n": n, "in_range": sum(r["in_range"] for r in rows), "same_sign": sum(r["same_sign"] for r in rows)}
    s["in_range_pct"] = round(s["in_range"] / n * 100) if n else None
    s["same_sign_pct"] = round(s["same_sign"] / n * 100) if n else None
    base = sum((r["actual"] >= 0) == (median([x["actual"] for x in rows]) >= 0) for r in rows)
    s["naive_sign_pct"] = round(base / n * 100) if n else None  # 비교용: 형식 무시하고 전체 중앙값 방향만 쓸 때
    return {"summary": s, "rows": rows}


# ---------------------------------------------------------------- QA 체크리스트

KIND_QA = {
    "패스": [("보상", "단계별 보상 지급 · 최종 단계 도달 가능 경험치 (기간 안에 완주 가능한지)"),
             ("결제", "프리미엄 구매 후 지난 단계 보상 소급 지급"),
             ("기간", "종료 시각 이후 미수령 보상 처리 (자동 지급/소멸)")],
    "번들": [("결제", "번들 구성품 전부 지급 · 이미 가진 아이템 중복 처리(환급/대체)"),
             ("표기", "번들 할인율·구성 표기가 실제 구성과 같은지")],
    "콜라보": [("표기", "IP 표기·저작권 문구 · 국가별 노출 제한"),
               ("결제", "콜라보 아이템 판매 종료 후 재판매 여부 안내")],
    "기타": [("결제", "쿠폰·할인 적용 조건과 중복 사용 차단")],
}
TARGET_QA = {
    "복귀": "복귀 판정 조건(예: 30일 미접속) 경계값: 29일·30일·31일 계정",
    "신규": "신규 판정 조건(가입일·레벨) 경계값 · 부계정 악용 차단",
    "기존": "대상 조건(레벨·진행도) 경계값",
    "전체": "전 계정 노출 · 플랫폼(Steam/콘솔) 간 동일 적용",
}


def qa_checklist(brief="설 연휴 복귀 유저 패스 9,900원 2/4부터 7일, 목표 복귀 유저 동접 +10%"):
    b = W.parse_brief(brief) if isinstance(brief, str) else brief
    items = []

    def add(area, check, why="", priority="보통", src=""):
        items.append({"area": area, "check": check, "why": why, "priority": priority, "source": src})

    for k in W.missing(b):
        add("기획 확인", f"{W.LABEL[k]} 확정 (없으면 테스트 케이스를 못 씀)", "기획 필드 누락", "높음")
    for area, chk in KIND_QA.get(b.get("kind"), []):
        add(area, chk, f"{b.get('kind')} 형식 기본 항목")
    if b.get("target"):
        add("대상", TARGET_QA.get(b["target"], "대상 조건 경계값"), "대상 조건은 경계값에서 자주 틀림", "높음")
    if b.get("price"):
        p = f"{b['price']:,}{b.get('currency', '')}"
        add("결제", f"가격 {p} · 국가별 통화 환산·세금 표기 · 결제 실패/취소/환불 흐름", "가격이 있는 상품", "높음")
        add("표기", f"상점·공지·배너의 가격 {p}가 모두 같은지 (가격 변경 시 전부 교체)", "가격 변경은 승인 대상")
    if b.get("start"):
        d = b.get("days") or 7
        add("기간", f"시작 {b['start']} 00:00 / 종료 {d}일 뒤 · 서버 시간대(KST/UTC) 경계에서 노출·구매 확인", "시간대 경계 오류 예방", "높음")
        hits = [c for c in W.calendar() if c["kind"] == "patch" and b["start"] <= c["date"]]
        if hits:
            add("일정", f"가까운 패치 {hits[0]['date']} {hits[0]['name']} 배포 후 회귀 테스트", "패치와 같은 주면 함께 확인", src="config/warroom_calendar.csv")
    if b.get("power"):
        add("밸런스", "성능 아이템 수치가 기획서와 같은지 · 무과금 경로와 격차", "성능 상품은 7일 비추천 악화 신호", "높음", "reports/patch_risk.json")
    if b.get("reward_cut"):
        add("보상", "기존 보상 하향 전후 지급량 비교 · 대체 보상 지급", "보상 하향은 7일 비추천 악화 신호", "높음", "reports/patch_risk.json")
    if b.get("season_start"):
        add("부하", "시즌 시작 첫날 동접 급증 대비 로그인·상점 부하", "시즌 시작 달 동접 +50% 내외")
    seen = set()
    same = sorted((c for c in W.build_cases() if b.get("kind") and c.get("kind") == b["kind"] and c.get("ccu_change_pct") is not None),
                  key=lambda c: c["date"], reverse=True)[:3]  # 같은 형식 최근 3건의 교훈 (대시보드 plan.js와 같은 규칙)
    for c in same:
        for l in c.get("lessons", []):
            if "→" in l and l not in seen:
                seen.add(l)
                add("과거 교훈", l.split("→")[-1].strip() + f" ({c['id']})", l.split("→")[0].strip(), src="사례 도서관")
    add("공지", "CS 안내문·FAQ 준비 (구성·가격·기간·환불)", "출시 후 문의 대비")
    add("모니터링", "출시 후 7일 비추천 변화·동접 확인 (+10%p 넘으면 보상 조정 검토)", "이탈 선행지표")
    order = {"높음": 0, "보통": 1}
    items.sort(key=lambda x: order.get(x["priority"], 1))
    return {"brief": {k: b.get(k) for k in ("title", "kind", "target", "price", "start", "days", "goal")},
            "n": len(items), "high": sum(i["priority"] == "높음" for i in items), "items": items,
            "note": "규칙으로 만든 초안. QA 담당자가 기획서 원문과 대조해 확정.",
            "source": "기획 문장 · reports/patch_risk.json · 사례 도서관 · config/warroom_calendar.csv"}


# ---------------------------------------------------------------- 과금 반응 (매출 대리 지표)

PAY = re.compile(r"pay\s*2\s*win|p2w|pay to win|cash ?grab|microtrans|monetiz|overpric|expensive|price|paywall|wallet|"
                 r"\$\d|money|과금|현질|유료|가격|비싸|課金|氪|价格|太贵|收费|贵", re.I)


def monetization_voice():
    rows = []
    for p in sorted((ROOT / "data" / "steam" / "reviews").glob("20*.json")):
        d = json.loads(p.read_text(encoding="utf-8"))
        rv = list(d.values()) if isinstance(d, dict) else d
        neg = [r for r in rv if not r.get("voted_up")]
        pos = [r for r in rv if r.get("voted_up")]
        hit = lambda xs: sum(bool(PAY.search(r.get("review") or "")) for r in xs)
        rows.append({"month": p.stem, "reviews": len(rv), "neg": len(neg),
                     "neg_pay_pct": round(hit(neg) / len(neg) * 100, 1) if neg else None,
                     "pos_pay_pct": round(hit(pos) / len(pos) * 100, 1) if pos else None})
    return {"rows": rows, "source": "data/steam/reviews/",
            "note": "Steam 리뷰 중 과금 관련 단어(여러 언어) 언급 비율. 매출 금액이 아니라 과금 불만의 크기. 2026-09부터 수집, 달마다 리뷰 수 다름."}


if __name__ == "__main__":
    print(json.dumps({"effect": expected_effect(), "qa": qa_checklist(), "voice": monetization_voice()}, ensure_ascii=False, indent=1)[:4000])
    print(json.dumps(effect_backtest()["summary"], ensure_ascii=False))


# ---------------------------------------------------------------- 추정 매출 범위 (공개 자료 + 가정)

def revenue_estimate(months=12):
    """월 최고 동접 × 공개 벤치마크 가정 범위 → Steam 월 매출 추정 범위 (USD). 실제 매출 아님."""
    import csv
    A = json.loads((ROOT / "config" / "revenue_assumptions.json").read_text(encoding="utf-8"))
    a = {x["id"]: x for x in A["assumptions"]}
    with open(ROOT / "data" / "external" / "tfd_ccu_monthly.csv", encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))[-months:]

    def calc(peak, side):
        dau = peak / a["peak_ccu_to_dau"][side]
        mau = dau / a["dau_mau"][side]
        return {"dau": round(dau), "mau": round(mau), "payers": round(mau * a["payer_rate"][side]),
                "revenue": round(mau * a["payer_rate"][side] * a["arppu"][side])}

    out = []
    for r in rows:
        p = int(r["peak"])
        lo, hi = calc(p, "low"), calc(p, "high")
        mid = round((lo["revenue"] * hi["revenue"]) ** .5)  # 기하 평균 (범위가 배수로 넓어서)
        out.append({"month": r["month"], "peak_ccu": p, "low": lo, "high": hi, "mid_revenue": mid})
    # 민감도: 한 가정만 낮게↔높게 바꿨을 때 최근 달 매출이 몇 배 변하나
    sens = [{"id": k, "name": v["name"], "factor": round(
        (v["high"] / v["low"]) if k in ("payer_rate", "arppu") else (v["low"] / v["high"]), 2)} for k, v in a.items()]
    sens.sort(key=lambda s: -s["factor"])
    return {"formula": A["formula"], "currency": A["currency"], "assumptions": A["assumptions"], "caveats": A["caveats"],
            "rows": out, "latest": out[-1] if out else None, "sensitivity": sens,
            "source": "data/external/tfd_ccu_monthly.csv, config/revenue_assumptions.json",
            "note": "추정 범위(가정). 실제 매출 아님. Steam만."}
