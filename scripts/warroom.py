"""라이브 이벤트 작전방: 사업PM이 이벤트 기획을 한 줄로 올리면 AI 팀원 하나가 이렇게 돕는다.

  1) 되묻기     대상·상품 형식·가격·시작일·목표 지표 중 빠진 것을 묻는다 (최대 3개, 중요한 순서)
  2) 사례 찾기  비슷한 과거 이벤트 3건을 출처·자료 기준일과 함께 보여준다. 없으면 "비슷한 사례 없음"
  3) 점검       일정 충돌·위험 신호를 보고 출시 / 조건부 출시 / 보류 의견을 낸다 (결정은 사람)
  4) 부서별 공유본  개발·운영/CS·마케팅·경영진이 각자 할 일만 받는다. 가격이 바뀌면 바뀐 부분만 다시 보낸다
  5) 사례 등록  이벤트가 끝나면 결과와 배운 점을 등록해 다음 기획에 쓴다

규칙 (논문 근거는 docs/warroom/README.md)
  - AI는 부르거나(멘션) 정해진 때(가격 변경, 마감 전날)에만 말한다          -> should_speak()
    단, 부르지 않아도 협업이 어긋난 순간(근거가 대화에 있을 때)에는 짧게 한마디 한다
    (ProACT 축소 구현: 충돌·반복·잊힌 기준·빈 계획·위험한 확정·빠진 부서)   -> Room.diagnose()
  - 가격 변경과 외부 공지는 사람이 승인해야 나간다                          -> Room.approve()
  - 비공개 방의 내용은 다른 방으로 옮기지 않는다                            -> can_share()
  - 모든 행동은 기록한다 (누가·언제·무엇을, 되돌리기·추적용)                 -> Room.log

엔진은 규칙 기반이라 비용이 들지 않는다 (표준 라이브러리만 사용).
USE_CLAUDE=1 이고 ANTHROPIC_API_KEY 가 있으면 polish()가 CS 안내문 문장만 Claude로 다듬는다 (구현 완료 · 대기).

사용법:
  python scripts/warroom.py plan "설 연휴 복귀 유저 패키지"      한 번에 되묻기·사례·점검·공유본
  python scripts/warroom.py demo                                대시보드용 예시 대화 -> reports/warroom/demo.json
  python scripts/warroom.py cases                               사례 도서관 -> reports/warroom/cases.json
"""

import datetime as dt
import json
import os
import re
import sys
from pathlib import Path
from statistics import median

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from common import claude_enabled, read_csv  # noqa: E402

OUT = ROOT / "reports" / "warroom"
REGISTERED = ROOT / "data" / "warroom" / "cases"        # 사람이 등록한 회고 사례 (커밋)
STATE = ROOT / "data" / "warroom" / "state"             # 진행 중인 방 상태 (PC에만, .gitignore)
CAL = ROOT / "config" / "warroom_calendar.csv"
EVAL = ROOT / "config" / "warroom_breakdown_eval.json"
DEPTS = ["개발", "운영/CS", "마케팅", "경영진"]
REQUIRED = ["kind", "target", "price", "start", "goal"]
LABEL = {"kind": "상품 형식", "target": "대상", "price": "가격", "start": "시작일", "goal": "목표 지표"}
QUESTION = {
    "kind": "상품 형식이 무엇인가요? (패스 / 번들 / 콜라보 / 할인)  · 형식마다 출시 달 동접 변화가 달라요",
    "target": "대상은 누구인가요? (복귀 / 신규 / 기존 / 전체 유저)  · 개발이 대상 조건을 만들어야 해요",
    "price": "가격은 얼마인가요? (예: 9,900원 또는 1,000 칼리버)  · 경영진 승인과 CS 안내문에 필요해요",
    "start": "언제 시작하나요? (예: 2/5, 기간 7일)  · 패치·연휴 일정과 겹치는지 봐야 해요",
    "goal": "목표 지표는 무엇인가요? (예: 복귀 유저 동접 +10%)  · 끝난 뒤 사례로 남길 기준이에요",
}
TRIGGERS = {"mention", "price_change", "deadline_eve", "breakdown", "doc_mismatch", "gate_open"}
NEEDS_APPROVAL = {"price_change": "가격 변경", "external_notice": "외부 공지"}
PAID_POWER = re.compile(r"부스트|성능|무기|재료|획득 확률|boost", re.I)


def vkey(v):
    return [int(x) for x in v.split(".")]


# ---------------------------------------------------------------- 1. 기획 한 줄 읽기

KIND_WORDS = [("콜라보", r"콜라보|collab"), ("패스", r"패스|pass"), ("번들", r"번들|패키지|bundle|package"),
              ("기타", r"할인|쿠폰|세일|discount")]
TARGET_WORDS = [("복귀", r"복귀|돌아온|컴백"), ("신규", r"신규|뉴비|처음"), ("기존", r"기존|고인물|현역"), ("전체", r"전체|모든 유저")]
GOAL_SAID = re.compile(r"목표(?:는|:)?\s*([^,.\n]+)")
GOAL = re.compile(r"(동접|DAU|복귀율|잔존|유지율|매출|구매율|ARPPU)[^,.\n]*", re.I)
PRICE = re.compile(r"(\d[\d,]*)\s*(원|칼리버|caliber)", re.I)
DATE = re.compile(r"(?:(20\d\d)[-./])?(\d{1,2})[/.월-]\s*(\d{1,2})일?")
DAYS = re.compile(r"(\d+)\s*(일|주)\s*(?:간|동안)?")


def parse_brief(text, base=None, today=None):
    """기획 문장 -> 필드. base(이전 필드)에 덮어쓴다. 모르는 것은 비워 둔다."""
    b = dict(base or {})
    t = text.strip()
    segs = [x.strip() for x in re.split(r"(?<!\d)[,.]|[,.](?!\d)|\n", re.sub(r"<@[A-Z0-9]+>|@\S+", "", t)) if x.strip()]
    segs = [x for x in segs if not re.search(r"아님|아니(에요|고|라)", x)] or segs or [""]  # '~ 아님'은 이름이 아니다
    b.setdefault("title", segs[0][:60])
    for k, pat in KIND_WORDS:
        if re.search(pat, t, re.I):
            old = b.get("kind")
            if old and old != k:  # 형식을 바꾸면 이름의 형식 단어도 바꾼다 (예: 패키지 -> 패스)
                b["title"] = re.sub(dict(KIND_WORDS)[old], k, b["title"], flags=re.I)
            b["kind"] = k
            break
    for k, pat in TARGET_WORDS:
        if re.search(pat, t):
            b["target"] = k
            break
    if m := PRICE.search(t):
        b["price"] = int(m.group(1).replace(",", ""))
        b["currency"] = "원" if m.group(2) == "원" else "칼리버"
    if m := DATE.search(t):
        today = today or dt.date.today()
        y = int(m.group(1)) if m.group(1) else today.year
        try:
            d = dt.date(y, int(m.group(2)), int(m.group(3)))
            if not m.group(1) and d < today:
                d = d.replace(year=y + 1)
            b["start"] = d.isoformat()
        except ValueError:
            pass
    spans = [m for m in DAYS.finditer(t) if not re.match(r"\s*(미|연기|늦|당기|앞당|뒤로|밀)", t[m.end():])]  # '3일 미뤄서'는 기간이 아니라 연기
    if spans:
        m = spans[-1]
        b["days"] = int(m.group(1)) * (7 if m.group(2) == "주" else 1)
    if m := GOAL_SAID.search(t):
        b["goal"] = m.group(1).strip()
    elif m := GOAL.search(t):
        b["goal"] = m.group(0).strip()
    if re.search(r"설|구정|lunar", t, re.I):
        b["season_tag"] = "설"
    elif re.search(r"크리스마스|연말|겨울", t):
        b["season_tag"] = "겨울"
    elif re.search(r"할로윈", t):
        b["season_tag"] = "할로윈"
    if PAID_POWER.search(t):
        b["power"] = True
    if re.search(r"보상\s*(하향|감소|축소)", t):
        b["reward_cut"] = True
    if re.search(r"시즌\s*(시작|오픈|\d+\s*시작)", t):
        b["season_start"] = True
    return b


def missing(brief):
    return [k for k in REQUIRED if (brief.get(k) is None if k == "price" else not brief.get(k))]


def clarify(brief, limit=3):
    """빠진 내용을 묻는 질문 (중요한 순서, 최대 limit개)."""
    return [QUESTION[k] for k in missing(brief)[:limit]]


# ---------------------------------------------------------------- 2. 사례 도서관

def _features(tag):
    major = [t for t in tag.get("tags", []) if t.get("major")]
    f = set()
    if tag.get("season_start"):
        f.add("시즌 시작")
    if any(t["type"] == "보상 하향" for t in major):
        f.add("보상 하향")
    if any(t["type"] == "과금 추가·변경" and PAID_POWER.search(t["target"] + " " + t.get("detail", "")) for t in major):
        f.add("유료 성능 상품")
    return f


def _lessons(c):
    out = []
    ccu, neg = c.get("ccu_change_pct"), c.get("neg7_pp")
    if neg is not None and neg >= 10:
        out.append(f"7일 비추천 {neg:+.1f}%p → 출시 후 1주 핫픽스·보상 대기")
    if c["kind"] == "번들" and ccu is not None and ccu < 0:
        out.append("번들 단독 출시 달은 동접이 줄었다 → 패스·콜라보 달에 묶기")
    if ccu is not None and ccu <= -20 and c["kind"] != "번들":
        out.append(f"출시 달 동접 {ccu:+d}% → 같은 형식이라도 시기·구성 다시 확인")
    if c["kind"] in ("패스", "콜라보") and ccu is not None and ccu >= 20:
        out.append(f"출시 달 동접 {ccu:+d}% → 같은 형식 재사용 후보")
    if "유료 성능 상품" in c["features"]:
        out.append("성능 상품 판매가 있었다 → 첫 주 비추천 악화 위험, 외형·시간 단축 위주로")
    if "보상 하향" in c["features"]:
        out.append("보상 하향이 같이 나갔다 → 대체 보상과 2주 전 공지")
    if "시즌 시작" in c["features"]:
        out.append("시즌 효과는 두 달 → +1~2개월 차 후속 상품")
    return out or ["특이 신호 없음"]


def build_cases():
    """과거 업데이트(유료 상품 표 + 반응 + AI 태그) + 사람이 등록한 회고 사례."""
    hist = {r["version"]: r for r in read_csv(ROOT / "reports" / "tfd_history.csv")}
    tags = {}
    for p in (ROOT / "data" / "tfd_history" / "tags").glob("*.json"):
        tags[p.stem] = json.loads(p.read_text(encoding="utf-8"))
    cases = []
    for r in read_csv(ROOT / "reports" / "paid_updates.csv"):
        v = r["version"]
        h = hist.get(v, {})
        c = {"id": v, "date": r["date"], "kind": r["kind"], "title": r["items"],
             "features": sorted(_features(tags.get(v, {})) | ({"시즌 시작"} if r.get("season_start") == "Y" else set())
                                | ({"유료 성능 상품"} if re.search(r"부스트|성장 재료|성능", r["items"]) else set())),
             "ccu_change_pct": int(r["ccu_change_pct"]) if r["ccu_change_pct"] else None,
             "neg7_pp": float(h["change7_pp"]) if h.get("change7_pp") else None,
             "target": "", "origin": "auto",
             "source": "reports/paid_updates.csv, reports/tfd_history.csv, data/tfd_history/tags/"}
        c["result"] = " · ".join(x for x in [
            f"출시 달 동접 {c['ccu_change_pct']:+d}%" if c["ccu_change_pct"] is not None else "동접 미측정",
            f"7일 비추천 {c['neg7_pp']:+.1f}%p" if c["neg7_pp"] is not None else ""] if x)
        c["lessons"] = _lessons(c)
        cases.append(c)
    for p in sorted(REGISTERED.glob("*.json")) if REGISTERED.exists() else []:
        d = json.loads(p.read_text(encoding="utf-8"))
        d.setdefault("origin", "registered")
        d.setdefault("source", "data/warroom/cases/" + p.name)
        d.setdefault("features", [])
        cases.append(d)
    return cases


def as_of():
    """자료 기준일: 가장 최근 측정치 날짜 (오래된 자료를 사실처럼 말하지 않기 위해 답마다 붙인다)."""
    ds = [r["date"] for r in read_csv(ROOT / "reports" / "tfd_history.csv") if r.get("change7_pp")]
    ds += [r["date"] for r in read_csv(ROOT / "reports" / "paid_updates.csv") if r.get("ccu_change_pct")]
    return max(ds) if ds else ""


def kind_medians(cases, since="2024-12"):
    by = {}
    for c in cases:
        if c.get("origin") == "auto" and c["date"] >= since and c.get("ccu_change_pct") is not None:
            by.setdefault(c["kind"], []).append(c["ccu_change_pct"])
    return {k: {"median": median(v), "n": len(v)} for k, v in by.items()}


def insight(brief, meds):
    """사례에서 이번 기획에 바꿀 점 한 줄 (사실 나열이 아니라 판단)."""
    k = brief.get("kind")
    if not meds or k not in meds:
        return ""
    best = max(meds.items(), key=lambda x: x[1]["median"])
    m = meds[k]["median"]
    if m < 0 and best[0] != k:
        return (f"{k}은 출시 달 동접 {m:+g}%, {best[0]}는 {best[1]['median']:+g}% → "
                f"이번 기획은 {best[0]}형으로 바꾸거나 {best[0]} 달에 묶기 (월 단위 상관)")
    return f"{k} 출시 달 동접 중앙값 {m:+g}% ({meds[k]['n']}회) → 같은 형식 유지"


def _brief_features(b):
    f = set()
    if b.get("power"):
        f.add("유료 성능 상품")
    if b.get("reward_cut"):
        f.add("보상 하향")
    if b.get("season_start"):
        f.add("시즌 시작")
    return f


def find_cases(brief, cases=None, k=3, min_score=3):
    """비슷한 사례 k건. 점수: 형식 같음 3, 위험 특징 겹침 2씩, 대상 같음 2, 시기 단어 겹침 1, 최근 1년 1.
    min_score 미만이면 고르지 않는다 (억지로 비슷하다고 하지 않기)."""
    cases = cases if cases is not None else build_cases()
    bf = _brief_features(brief)
    recent = (dt.date.today() - dt.timedelta(days=365)).isoformat()
    scored = []
    for c in cases:
        why, s = [], 0
        if brief.get("kind") and c.get("kind") == brief["kind"]:
            s += 3
            why.append(f"같은 형식({c['kind']})")
        ov = bf & set(c.get("features", []))
        if ov:
            s += 2 * len(ov)
            why.append("같은 위험 신호(" + ", ".join(sorted(ov)) + ")")
        if brief.get("target") and c.get("target") == brief["target"]:
            s += 2
            why.append(f"같은 대상({c['target']})")
        tag = brief.get("season_tag")
        if tag and tag in (c.get("title", "") + c.get("season_tag", "")):
            s += 1
            why.append(f"같은 시기({tag})")
        measured = c.get("ccu_change_pct") is not None or c.get("origin") == "registered"
        if measured:
            s += 1  # 결과가 있는 사례가 쓸모 있다
        if measured and c.get("date", "") >= recent:
            s += 1
        if s >= min_score:
            scored.append({**c, "score": s, "why": why})
    scored.sort(key=lambda c: c.get("date", ""), reverse=True)  # 같은 점수면 최근 것 먼저
    scored.sort(key=lambda c: -c["score"])
    top = scored[:k]
    meds = kind_medians(cases)
    med = meds.get(brief.get("kind"))
    return {"cases": top, "found": bool(top), "kind_median": med, "insight": insight(brief, meds), "as_of": as_of(),
            "note": None if top else "비슷한 사례 없음 (자료에 없는 것은 지어내지 않아요)",
            "source": "reports/paid_updates.csv, reports/tfd_history.csv, data/warroom/cases/"}


# ---------------------------------------------------------------- 3. 점검 (출시 / 보류 의견)

def calendar():
    return [{"date": r["date"], "name": r["name"], "kind": r["kind"]} for r in read_csv(CAL)]


def bm_now():
    """지금 판매 중인 상품·다음 상품 (Steam 공식 공지에서 옮김). BM 이벤트 회의실 AI의 근거."""
    p = ROOT / "config" / "bm_now.json"
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}


def _risk_effects():
    p = ROOT / "reports" / "patch_risk.json"
    if not p.exists():
        return {}
    return {e["feature"]: e for e in json.loads(p.read_text(encoding="utf-8"))["model"]["effects"]}


def go_no_go(brief, cases=None, today=None):
    """점검 항목별 ok/주의/보류 + 의견. 최종 결정은 사람(사업PM)이 한다."""
    today = today or dt.date.today()
    cases = cases if cases is not None else build_cases()
    eff = _risk_effects()
    checks = []

    def add(name, status, why, src=""):
        checks.append({"name": name, "status": status, "why": why, "source": src})

    miss = missing(brief)
    add("필수 정보", "보류" if miss else "ok",
        ("빠짐: " + ", ".join(LABEL[k] for k in miss)) if miss else "대상·형식·가격·시작일·목표 모두 있음")
    med = kind_medians(cases).get(brief.get("kind"))
    if med:
        bad = med["median"] < 0
        add("상품 형식", "주의" if bad else "ok",
            f"{brief['kind']} 출시 달 동접 중앙값 {med['median']:+g}% ({med['n']}회, 월 단위 상관)"
            + (" → 패스·콜라보 달에 묶기" if bad else ""), "reports/paid_updates.csv")
    if brief.get("power"):
        e = eff.get("유료 성능 상품", {})
        add("성능 상품", "주의", f"성능 상품 판매 패치는 7일 비추천 {e.get('with_pp', '?')}%p (없을 때 {e.get('without_pp', '?')}%p, "
            f"{e.get('n', '?')}회) → 외형·시간 단축으로", "reports/patch_risk.json")
    if brief.get("reward_cut"):
        e = eff.get("보상 하향", {})
        add("보상 하향", "주의", f"보상 하향 패치는 7일 비추천 {e.get('with_pp', '?')}%p (없을 때 {e.get('without_pp', '?')}%p) "
            "→ 대체 보상·2주 전 공지", "reports/patch_risk.json")
    if brief.get("start"):
        s = dt.date.fromisoformat(brief["start"])
        end = s + dt.timedelta(days=brief.get("days") or 7)
        hits = [c for c in calendar() if s - dt.timedelta(days=3) <= dt.date.fromisoformat(c["date"]) <= end]
        patches = [c for c in hits if c["kind"] == "patch"]
        if patches:
            add("일정 충돌", "주의", "기간 중 패치: " + ", ".join(f"{c['date'][5:]} {c['name']}" for c in patches)
                + " → 패치 반응과 섞이지 않게 날짜 조정 검토", "config/warroom_calendar.csv")
        else:
            add("일정 충돌", "ok", "기간 중 알려진 패치 없음" + (
                " · 연휴: " + ", ".join(c["name"] for c in hits) if hits else ""), "config/warroom_calendar.csv")
        dl = s - dt.timedelta(days=7)
        if dl < today:
            add("개발 마감", "보류", f"개발 마감(D-7 {dl.isoformat()})이 이미 지남")
        else:
            add("개발 마감", "ok", f"개발 마감 D-7 = {dl.isoformat()} (남은 {(dl - today).days}일)")
    stop = [c for c in checks if c["status"] == "보류"]
    warn = [c for c in checks if c["status"] == "주의"]
    if stop:
        verdict = "보류"
        line = "보류 의견 · " + " / ".join(c["why"] for c in stop)
    elif warn:
        verdict = "조건부 출시"
        line = "조건부 출시 의견 · 조건: " + " / ".join(c["why"].split("→")[-1].strip() for c in warn)
    else:
        verdict = "출시"
        line = "출시 의견 · 위험 신호 없음"
    return {"verdict": verdict, "line": line, "checks": checks, "decider": "사업PM (AI는 의견만)",
            "as_of": as_of()}


# ---------------------------------------------------------------- 4. 부서별 공유본

def _price(b):
    if not b.get("price"):
        return "가격 미정"
    return f"{b['price']:,}{b.get('currency', '원')}"


def dept_views(brief, change=None, cases=None):
    """부서 -> {"items": [할 일], "approval": [승인할 것]}.
    change={"field": "price", "old": 9900, "new": 14900} 이면 바뀐 부분만 담는다."""
    b = brief
    start = b.get("start", "시작일 미정")
    dl = (dt.date.fromisoformat(b["start"]) - dt.timedelta(days=7)).isoformat() if b.get("start") else "시작일 정해지면 D-7"
    days = b.get("days") or 7
    med = kind_medians(cases if cases is not None else build_cases()).get(b.get("kind"))
    impact = (f"{b.get('kind')} 출시 달 동접 중앙값 {med['median']:+g}% ({med['n']}회 · 상관)" if med else "비교할 과거 형식 없음")
    if change and change.get("field") == "price":
        o, n = change["old"], change["new"]
        cur = b.get("currency", "원")
        diff = f"{o:,}{cur} → {n:,}{cur}"
        return {
            "개발": {"items": [f"상점 가격 테이블 수정: {diff}", f"마감 {dl} (D-7) 그대로"], "approval": []},
            "운영/CS": {"items": [f"안내문 가격 수정: {diff}", "예상 문의: 이미 산 유저 차액·환불 문의 → 답변 틀 준비"],
                       "approval": ["외부 공지 (사업PM 승인 뒤 게시)"]},
            "마케팅": {"items": [f"소재·문구의 가격 표기 교체: {diff}"], "approval": ["외부 공지 (사업PM 승인 뒤 게시)"]},
            "경영진": {"items": [f"가격 변경 {diff} ({(n - o) / o * 100:+.0f}%)", f"참고: {impact}"],
                    "approval": ["가격 변경 승인"]},
        }
    tgt = {"복귀": "복귀 판정 조건(예: 30일 미접속) 서버 설정", "신규": "신규 계정 조건 설정",
           "기존": "대상 조건 없음 (전원 구매 가능)", "전체": "대상 조건 없음"}.get(b.get("target"), "대상 조건 정해지면 설정")
    faq = {"복귀": "복귀 조건에 해당하는지", "신규": "기존 계정도 살 수 있는지"}.get(b.get("target"), "구매 대상")
    return {
        "개발": {"items": [f"상점 상품 등록: {b.get('title', '')} · {_price(b)}", tgt,
                         f"판매 기간 {start}부터 {days}일", f"마감 {dl} (D-7)"], "approval": []},
        "운영/CS": {"items": [f"안내문 초안: {cs_notice(b)}", f"예상 문의: 가격·구성, {faq}"]
                   + (["예상 불만: 성능 상품 판매 (과금 불만)"] if b.get("power") else []),
                   "approval": ["외부 공지 (사업PM 승인 뒤 게시)"]},
        "마케팅": {"items": [f"핵심 문구: '{b.get('title', '')}' · {_price(b)}", f"소재 노출 {start}부터 {days}일"],
                "approval": ["외부 공지 (사업PM 승인 뒤 게시)"]},
        "경영진": {"items": [f"예상 영향: {impact}", f"목표: {b.get('goal', '미정')}"],
                "approval": ["가격 승인: " + _price(b)]},
    }


def cs_notice(b):
    """CS 안내문 한 문장 (규칙 기반 틀). 키가 있으면 polish()로 다듬을 수 있다."""
    who = {"복귀": "돌아오신 계승자", "신규": "새로 오신 계승자"}.get(b.get("target"), "계승자")
    when = b.get("start", "곧")
    return f"{who}님을 위한 '{b.get('title', '이벤트')}'가 {when}부터 {b.get('days') or 7}일간 판매됩니다 ({_price(b)})."


def polish(text, kind="CS 안내문"):
    """USE_CLAUDE=1 + ANTHROPIC_API_KEY 면 문장만 Claude로 다듬는다. 숫자는 바꾸지 못하게 검사한다. 아니면 그대로 (비용 0)."""
    if not claude_enabled():
        return text, "규칙 기반"
    try:
        import anthropic
        r = anthropic.Anthropic().messages.create(
            model=os.environ.get("CLAUDE_MODEL", "claude-opus-5-5"), max_tokens=600,
            system=f"게임 운영팀 {kind}를 자연스럽고 짧은 한국어로 다듬는다. 숫자·날짜·가격은 그대로 둔다. 다듬은 문장만 출력.",
            messages=[{"role": "user", "content": text}])
        out = "".join(x.text for x in r.content if x.type == "text").strip()
        if sorted(re.findall(r"\d[\d,]*", out)) != sorted(re.findall(r"\d[\d,]*", text)):
            return text, "규칙 기반 (Claude 문장에서 숫자가 바뀌어 버림)"
        return out, "Claude"
    except Exception as e:  # 실패해도 규칙 기반으로 계속
        print("polish 실패:", repr(e), file=sys.stderr)
        return text, "규칙 기반"


# ---------------------------------------------------------------- 5. 규칙

def should_speak(event):
    """AI는 부를 때(mention), 정해진 때(price_change, deadline_eve), 협업이 어긋난 때(breakdown)에만 말한다.
    그 밖에는 조용히."""
    return event in TRIGGERS


def deadline_eve(brief, today):
    """개발 마감(D-7) 전날이면 True."""
    if not brief.get("start"):
        return False
    dl = dt.date.fromisoformat(brief["start"]) - dt.timedelta(days=7)
    return today == dl - dt.timedelta(days=1)


def can_share(from_room, to_room):
    """비공개 방 내용은 다른 방으로 옮기지 않는다. 공개 방 -> 부서 방은 허용."""
    if from_room.get("private"):
        return False, f"'{from_room['name']}'은 비공개 방이라 '{to_room['name']}'(으)로 옮기지 않아요"
    return True, ""


# ---------------------------------------------------------------- 6. 어긋남 감지 (ProACT 축소 구현)
# Yang 외, "ProACT: Towards Breakdown-Aware Proactive Agent in Multi-User Collaboration" (arXiv 2607.03730, 2026.7)
#  - 대화를 지켜보다가 '협업이 어긋난 순간'에만 끼어들고, 사람들이 이미 풀고 있으면 조용히 있는다.
#  - 어긋남 종류마다 정해진 '기술'(중재·반복 끊기·기준 상기 …)로 짧게 한마디. 진단 이름은 화면 글에 넣지 않는다.
# 논문은 LLM이 진단한다. 여기서는 작전방 상태(필드·누가 정했는지·점검 결과)를 근거로 규칙이 진단한다 (비용 0).
# 논문의 8종 중 '목표 이탈'과 '불확실'은 규칙으로 근거를 잡기 어려워 넣지 않았다 (그때는 조용히).

COMMIT = re.compile(r"확정|이대로\s*(가|진행)|그대로\s*(가|진행)|진행하죠|올리죠|올릴게요|오픈하죠|결정하죠")
NOTICE = re.compile(r"공지|안내문|게시|발표")
AGREE = re.compile(r"^\s*(네|넵|좋아요|좋습니다|동의|그렇게\s*하죠|오케이|ok)\b", re.I)
ADDRESSED = re.compile(r"@(?!AI\b)[^\s,.]+")  # 다른 사람에게 묻는 글
WATCH = {"kind": "상품 형식", "target": "대상", "start": "시작일", "goal": "목표 지표"}  # 가격은 price_change가 맡는다
NEED_VOICE = ["개발", "운영/CS", "마케팅"]  # 확정 전에 의견이 있어야 할 부서 (경영진은 승인 단계)
# 말한 사람이 그 기준을 이미 알고 있다는 표시 (있으면 스스로 고치는 중으로 보고 조용히)
CUE = {"개발 마감": r"마감|D-7", "일정 충돌": r"패치(와|랑|\s*일정)|겹치", "성능 상품": r"비추천|위험|반발", "보상 하향": r"비추천|위험|대체\s*보상"}
BREAKDOWN = {  # 종류 -> (한국어 이름, 쓰는 기술)
    "risky_commitment": ("위험한 확정", "위험 점검"),
    "forgotten_constraint": ("잊힌 기준", "기준 상기"),
    "loop": ("같은 논의 반복", "반복 끊기"),
    "conflict": ("의견 충돌", "충돌 중재"),
    "underspecified_plan": ("빈 곳 있는 계획", "계획 채우기"),
    "imbalanced_participation": ("빠진 목소리", "참여 고르기"),
}


def _fmt(field, v):
    return f"{v:,}원" if field == "price" and isinstance(v, int) else str(v)


# ---------------------------------------------------------------- 7. 부서 문서 · 변경 파급 · 어긋남 감지
# 출시 사고는 '부서 문서끼리 숫자·날짜가 안 맞는 것'에서 가장 많이 난다 (예: 공지 9,900원, 상품 설정 14,900원).
# 확정 기획(brief)을 기준값으로 두고, 각 부서 문서의 글에서 가격·날짜·대상을 뽑아 비교한다 (규칙 기반, 비용 0).

DOCS = [  # (id, 이름, 담당 부서, 검사할 필드)
    ("shop", "상품 설정", "개발", ("price", "start", "end", "target")),
    ("patch", "패치노트", "개발", ("start", "end")),
    ("notice", "공지문", "운영/CS", ("price", "start", "end", "target")),
    ("macro", "CS 매크로", "운영/CS", ("price", "target")),
    ("creative", "마케팅 소재", "마케팅", ("price", "start")),
    ("settle", "정산 설정", "사업PM", ("price",)),
]
DOC = {d[0]: d for d in DOCS}
ROLES = ["사업PM", "개발", "운영/CS", "마케팅", "경영진"]
MD = re.compile(r"(?<![\d,])(\d{1,2})/(\d{1,2})(?!\d)")
TARGET_TXT = {"복귀": "복귀 유저", "신규": "신규 유저", "기존": "기존 유저", "전체": "모든 유저"}


def _md(iso):
    d = dt.date.fromisoformat(iso)
    return f"{d.month}/{d.day}"


def _end(b):
    return (dt.date.fromisoformat(b["start"]) + dt.timedelta(days=(b.get("days") or 7) - 1)).isoformat()


def doc_text(doc_id, b):
    """확정 기획에서 부서 문서 초안을 만든다 (각 부서가 이어서 고친다)."""
    p, s, e, t = f"{b['price']:,}{b.get('currency', '원')}", _md(b["start"]), _md(_end(b)), TARGET_TXT.get(b.get("target"), "모든 유저")
    return {"shop": f"상품 '{b['title']}' · 가격 {p} · 판매 {s}~{e} · 대상 {t}",
            "patch": f"{s} 업데이트: '{b['title']}' 판매 ({s}~{e})",
            "notice": f"{t}를 위한 '{b['title']}'를 {s}~{e} 판매합니다. 가격 {p}",
            "macro": f"문의 답변: '{b['title']}'는 {t} 대상, 가격 {p}입니다",
            "creative": f"배너 문구: {s} 오픈! '{b['title']}' {p}",
            "settle": f"정산 단가 {p}"}[doc_id]


def doc_mismatches(doc_id, text, b):
    """문서 글과 확정 기획이 다른 곳 [{field, expected, found}]. 없으면 []."""
    fields = DOC[doc_id][3]
    out = []
    if "price" in fields and b.get("price"):
        found = [int(m.group(1).replace(",", "")) for m in PRICE.finditer(text)]
        bad = [x for x in found if x != b["price"]]
        if bad or not found:
            out.append({"field": "가격", "expected": f"{b['price']:,}원", "found": f"{bad[0]:,}원" if bad else "없음"})
    if b.get("start") and ({"start", "end"} & set(fields)):
        wl = [_md(b["start"])] + ([_md(_end(b))] if "end" in fields else [])
        want = set(wl)
        found = [f"{int(m.group(1))}/{int(m.group(2))}" for m in MD.finditer(text)]
        bad = [x for x in found if x not in want]
        if bad:
            out.append({"field": "날짜", "expected": "~".join(wl), "found": bad[0]})
        elif "start" in fields and _md(b["start"]) not in found:
            out.append({"field": "시작일", "expected": _md(b["start"]), "found": "없음"})
    if "target" in fields and b.get("target"):
        others = [k for k, pat in TARGET_WORDS if k != b["target"] and re.search(pat, text)]
        if others:
            out.append({"field": "대상", "expected": TARGET_TXT.get(b["target"], b["target"]),
                        "found": TARGET_TXT.get(others[0], others[0])})
    return out


class Room:
    """작전방 하나 = 이벤트 하나. 상태는 JSON으로 저장할 수 있다 (to_json / from_json)."""

    def __init__(self, name="tfd-warroom", private=False, today=None):
        self.name, self.private = name, private
        self.today = today or dt.date.today()
        self.brief, self.pending, self.log = {}, [], []
        self.docs = {}  # 부서 문서 id -> {"text", "status": ok/todo/mismatch/done, "by", "issues"}
        self.turns, self.said, self.roles = [], [], {}  # 사람 글(누가·무엇을 바꿨나), 이미 한 지적, 사람 -> 부서
        self.cases = build_cases()

    def _log(self, who, what, detail=""):
        self.log.append({"at": dt.datetime.now().isoformat(timespec="seconds"), "who": who, "what": what, "detail": detail})

    def post(self, who, text, mentioned=True):
        """사람이 방에 글을 올림. 멘션이 없으면 AI는 말하지 않는다 (기록만)."""
        before = dict(self.brief)
        self.brief = parse_brief(text, self.brief, self.today)
        self._log(who, "글", text)
        changed = {k: self.brief[k] for k in REQUIRED if self.brief.get(k) != before.get(k) and self.brief.get(k)}
        self.turns.append({"who": who, "text": text, "changed": changed})
        if before.get("price") and self.brief.get("price") and before["price"] != self.brief["price"]:
            return self.change_price(who, self.brief["price"], old=before["price"])
        if not mentioned:
            return self.diagnose(who, text, before)
        return self.respond()

    # ---- 어긋남 감지: 부르지 않은 글마다 '말할까, 조용히 있을까'를 정한다
    def _setters(self, field):
        """field 값을 바꾼 사람 글 목록 [(누가, 값)] (오래된 순)."""
        return [(t["who"], t["changed"][field]) for t in self.turns if field in t["changed"]]

    def diagnose(self, who, text, before):
        """협업이 어긋났고, 근거가 대화에 있고, 사람들이 이미 풀고 있지 않을 때만 짧게 한마디. 아니면 None(조용히)."""
        if ADDRESSED.search(text):  # 다른 사람에게 물은 글: 그 사람이 답할 차례
            return None
        turn = self.turns[-1]
        for kind, found in ((k, getattr(self, "_" + k)(who, text, before, turn)) for k in BREAKDOWN):
            if not found:
                continue
            key, msg, evidence = found
            if key in self.said:  # 같은 지적은 한 번만
                continue
            self.said.append(key)
            label, skill = BREAKDOWN[kind]
            self._log("AI", "어긋남 감지", f"{label} -> {skill}: {msg}")
            return {"event": "breakdown", "type": kind, "label": label, "skill": skill, "text": msg,
                    "evidence": evidence}
        return None

    def _risky_commitment(self, who, text, before, turn):
        if not (COMMIT.search(text) and NOTICE.search(text)) or re.search(r"승인", text):
            return None
        wait = [p for p in self.pending if p["kind"] == "external_notice" and p["status"] == "승인 대기"]
        if not wait:
            return None
        ck = [c for c in go_no_go(self.brief, self.cases, self.today)["checks"] if c["status"] != "ok"]
        tail = f" 그 전에 '{ck[0]['name']}'({ck[0]['why'].split('→')[0].strip()})부터 볼까요?" if ck else ""
        return (f"risky:{wait[-1]['id']}", f"공지는 아직 승인 전이라 나가지 않아요 (#{wait[-1]['id']} 승인 대기).{tail}",
                [text])

    def _forgotten_constraint(self, who, text, before, turn):
        old = {c["name"]: c["status"] for c in go_no_go(before, self.cases, self.today)["checks"]} if before else {}
        for c in go_no_go(self.brief, self.cases, self.today)["checks"]:
            if c["name"] in CUE and c["status"] != "ok" and old.get(c["name"], "ok") == "ok":
                if re.search(CUE[c["name"]], text):  # 말한 사람이 이미 알고 있다 (스스로 고치는 중)
                    continue
                return (f"forgot:{c['name']}:{self.brief.get('start')}",
                        f"방금 바꾼 대로면 앞서 정한 기준과 어긋나요: {c['why']}", [text, c.get("source", "")])
        return None

    def _loop(self, who, text, before, turn):
        for f in turn["changed"]:
            if f not in WATCH:
                continue
            vals = [v for _, v in self._setters(f)]
            if len(vals) >= 4 and vals[-1] in vals[:-1]:
                opts = " ↔ ".join(dict.fromkeys(_fmt(f, v) for v in vals))
                rule = f"목표 '{self.brief['goal']}' 기준으로" if self.brief.get("goal") else "목표 지표를 먼저 정해"
                return (f"loop:{f}", f"{WATCH[f]} 얘기가 {len(vals) - 1}번째 바뀌었어요 ({opts}). "
                        f"{rule} 비교하고 사업PM이 정하는 걸로 끝낼까요?", [t["text"] for t in self.turns if f in t["changed"]][-3:])
        return None

    def _conflict(self, who, text, before, turn):
        if AGREE.search(text):
            return None
        for f in turn["changed"]:
            if f not in WATCH:
                continue
            prev = [(w, v) for w, v in self._setters(f)[:-1] if w != who and w != "AI"]
            if not prev or prev[-1][1] == turn["changed"][f]:
                continue
            (a, av), bv = prev[-1], turn["changed"][f]
            ev = ""
            if f == "kind":
                med = kind_medians(self.cases)
                ev = " 과거 출시 달 동접 중앙값: " + " · ".join(f"{k} {med[k]['median']:+g}%" for k in (av, bv) if k in med) + " (상관)."
            return (f"conflict:{f}", f"{WATCH[f]} 의견이 갈렸어요: {a} {_fmt(f, av)}, {who} {_fmt(f, bv)}.{ev} "
                    f"무엇을 기준으로 정할지 먼저 맞출까요?", [x for x in (self._text_of(a, f, av), text) if x])
        return None

    def _text_of(self, who, field, value):
        return next((t["text"] for t in reversed(self.turns) if t["who"] == who and t["changed"].get(field) == value), "")

    def _underspecified_plan(self, who, text, before, turn):
        miss = missing(self.brief)
        if not COMMIT.search(text) or not miss:
            return None
        return (f"plan:{','.join(miss)}", f"확정 전에 빈 곳: {', '.join(LABEL[k] for k in miss)}. 누가 언제까지 채울까요?", [text])

    def _imbalanced_participation(self, who, text, before, turn):
        if not COMMIT.search(text):
            return None
        heard = {self.roles.get(t["who"], t["who"]) for t in self.turns}
        if not heard & set(DEPTS):  # 누가 어느 부서인지 모르면 판단하지 않는다 (Slack 이름은 ID라서)
            return None
        quiet = [d for d in NEED_VOICE if d not in heard]
        if not quiet:
            return None
        return (f"voice:{','.join(quiet)}", f"{', '.join(quiet)} 의견을 아직 못 들었어요. 확정 전에 한 번 확인할까요?", [text])

    def respond(self):
        q = clarify(self.brief)
        out = {"event": "mention", "brief": self.brief, "questions": q}
        if q and len(missing(self.brief)) >= 4:  # 거의 비어 있으면 묻기만 한다
            return out
        out["cases"] = find_cases(self.brief, self.cases)
        out["check"] = go_no_go(self.brief, self.cases, self.today)
        if not missing(self.brief):
            out["views"] = dept_views(self.brief, cases=self.cases)
            self._request("external_notice", "CS 안내문·마케팅 문구 게시")
            self._request("price", f"가격 {_price(self.brief)}", value=self.brief["price"])
            out["pending"] = [p for p in self.pending if p["status"] == "승인 대기"]
            if not self.docs:
                self.make_docs()
                out["docs_made"] = [d[1] for d in DOCS]
        self._log("AI", "답", out["check"]["line"])
        return out

    def change_price(self, who, new, old=None):
        old = old if old is not None else self.brief.get("price")
        self.brief["price"] = new
        self._log(who, "가격 변경", f"{old} -> {new}")
        views = dept_views(self.brief, {"field": "price", "old": old, "new": new}, self.cases) if old else None
        self._request("price_change", f"가격 {old:,} → {new:,}" if old else f"가격 {new:,}", value=new)
        impact = self.impact("price")
        return {"event": "price_change", "brief": self.brief, "views": views, "impact": impact,
                "check": go_no_go(self.brief, self.cases, self.today),
                "pending": [p for p in self.pending if p["status"] == "승인 대기"]}

    def _request(self, kind, what, value=None):
        k = "price_change" if kind in ("price", "price_change") else kind
        same = [p for p in self.pending if p["kind"] == k and p["status"] in ("승인 대기", "승인")]
        if same and (same[-1]["what"] == what or (value is not None and same[-1].get("value") == value)):  # 이미 요청했거나 승인된 같은 내용은 다시 묻지 않는다
            return
        for p in self.pending:  # 같은 종류의 이전 요청은 새 요청으로 바꾼다
            if p["kind"] == k and p["status"] == "승인 대기":
                p["status"] = "대체됨"
        self.pending.append({"id": len(self.pending) + 1, "kind": k, "label": NEEDS_APPROVAL[k], "what": what,
                             "status": "승인 대기", "by": None, "value": value})

    def approve(self, pid, who):
        """사람만 승인한다. 'AI'는 승인할 수 없다."""
        if who == "AI":
            raise PermissionError("AI는 승인할 수 없어요")
        p = next((x for x in self.pending if x["id"] == pid), None)
        if not p or p["status"] != "승인 대기":
            raise ValueError(f"승인 대기 중인 요청 {pid}번이 없어요")
        p["status"], p["by"] = "승인", who
        self._log(who, "승인", f"{p['label']}: {p['what']}")
        return p

    def can_send(self, kind):
        """외부 공지·가격 변경은 승인된 뒤에만 나간다."""
        k = "price_change" if kind in ("price", "price_change") else kind
        reqs = [p for p in self.pending if p["kind"] == k and p["status"] in ("승인 대기", "승인")]
        return bool(reqs) and reqs[-1]["status"] == "승인"

    def tick(self, today):
        """하루에 한 번 부른다. 마감 전날이면 알림, 아니면 None (조용히)."""
        self.today = today
        if deadline_eve(self.brief, today):
            dl = dt.date.fromisoformat(self.brief["start"]) - dt.timedelta(days=7)
            wait = [p for p in self.pending if p["status"] == "승인 대기"]
            self._log("AI", "마감 전날 알림")
            return {"event": "deadline_eve", "text": f"내일({dl.isoformat()})이 개발 마감이에요.",
                    "pending": wait, "check": go_no_go(self.brief, self.cases, today)}
        return None

    def register_case(self, who, result, lessons, metrics=None):
        """이벤트가 끝나면 회고를 사례로 등록한다 (CBR: 문제 → 해결 → 배운 점 → 다음에 막을 것)."""
        d = {"id": f"{self.brief.get('start', self.today.isoformat())}-{re.sub(r'[^0-9A-Za-z가-힣]+', '-', self.brief.get('title', 'event'))[:30]}",
             "date": self.brief.get("start", self.today.isoformat()), "kind": self.brief.get("kind", ""),
             "title": self.brief.get("title", ""), "target": self.brief.get("target", ""),
             "season_tag": self.brief.get("season_tag", ""), "features": sorted(_brief_features(self.brief)),
             "price": self.brief.get("price"), "goal": self.brief.get("goal", ""), "result": result,
             "lessons": lessons, "metrics": metrics or {}, "registered_by": who, "origin": "registered"}
        REGISTERED.mkdir(parents=True, exist_ok=True)
        p = REGISTERED / f"{d['id']}.json"
        p.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")
        self._log(who, "사례 등록", d["id"])
        self.cases = build_cases()
        return d

    # ---- 부서 문서
    def make_docs(self):
        self.docs = {d[0]: {"text": doc_text(d[0], self.brief), "status": "ok", "by": "AI 초안", "issues": []} for d in DOCS}
        self._log("AI", "부서 문서 초안", ", ".join(d[1] for d in DOCS))

    def impact(self, field):
        """field가 바뀌면 영향받는 문서를 '할 일'로 표시한다 (변경 파급 지도)."""
        key = {"price": "price", "start": "start"}[field]
        hit = []
        for i, name, dept, fields in DOCS:
            if key in fields and i in self.docs:
                d = self.docs[i]
                d["issues"] = doc_mismatches(i, d["text"], self.brief)
                if d["issues"]:
                    d["status"] = "todo"
                    hit.append({"id": i, "name": name, "dept": dept})
        self._log("AI", "변경 파급", f"{field}: " + ", ".join(h["name"] for h in hit))
        return hit

    def edit_doc(self, who, doc_id, text):
        """부서가 자기 문서를 고친다. 기준과 맞으면 조용히 '완료', 어긋나면 그때만 말한다 (doc_mismatch)."""
        if doc_id not in DOC:
            raise ValueError(f"없는 문서: {doc_id}")
        d = self.docs.setdefault(doc_id, {"text": "", "status": "ok", "by": "", "issues": []})
        was = d["status"]
        d.update(text=text, by=who, issues=doc_mismatches(doc_id, text, self.brief))
        self._log(who, "문서 수정", f"{DOC[doc_id][1]}: {text}")
        if d["issues"]:
            d["status"] = "mismatch"
            x = d["issues"][0]
            ref = next((DOC[k][1] for k, v in self.docs.items() if k != doc_id and not v["issues"] and v["status"] == "done"),
                       "확정 기획")
            msg = f"{DOC[doc_id][1]} {x['field']} {x['found']} ↔ {ref} {x['expected']}. 출시 전에 맞춰 주세요."
            self._log("AI", "문서 불일치", msg)
            return {"event": "doc_mismatch", "doc": doc_id, "doc_name": DOC[doc_id][1], "dept": DOC[doc_id][2],
                    "issues": d["issues"], "text": msg}
        d["status"] = "done" if was in ("todo", "mismatch", "done") else "ok"
        return None

    def gate(self):
        """출시 관문: 문서가 모두 맞고, 승인이 모두 끝나야 연다."""
        open_docs = [DOC[k][1] for k, v in self.docs.items() if v["status"] in ("todo", "mismatch")]
        wait = [p for p in self.pending if p["status"] == "승인 대기"]
        return {"open": bool(self.docs) and not open_docs and not wait, "docs_left": open_docs,
                "approvals_left": [f"#{p['id']} {p['label']}" for p in wait]}

    def check_gate(self):
        """관문이 처음 열리는 순간에만 한마디 (정해진 때)."""
        g = self.gate()
        if g["open"] and "gate" not in self.said:
            self.said.append("gate")
            n = len(self.docs)
            self._log("AI", "출시 관문 열림")
            return {"event": "gate_open", "text": f"부서 문서 {n}개가 모두 확정 기획과 맞고 승인도 끝났어요. 출시 준비 완료."}
        return None

    def board(self):
        """화면용 스냅샷: 문서 노드·승인·관문."""
        return {"docs": [{"id": i, "name": n, "dept": dp, "status": self.docs.get(i, {}).get("status", "none"),
                          "text": self.docs.get(i, {}).get("text", ""), "by": self.docs.get(i, {}).get("by", ""),
                          "issues": self.docs.get(i, {}).get("issues", [])} for i, n, dp, _ in DOCS],
                "approvals": [{k: p[k] for k in ("id", "label", "what", "status", "by")} for p in self.pending
                              if p["status"] != "대체됨"],
                "gate": self.gate(), "price": self.brief.get("price"), "start": self.brief.get("start")}

    def role_view(self, role):
        """같은 방을 부서 시점으로: 내 문서·할 일·내가 줄 승인만."""
        if role not in ROLES:
            raise ValueError(f"역할은 {', '.join(ROLES)} 중 하나")
        g = self.gate()
        mine = [(i, n) for i, n, dp, _ in DOCS if dp == role]
        items = []
        for i, n in mine:
            d = self.docs.get(i)
            if not d:
                continue
            st = {"ok": "확인 완료", "done": "수정 완료", "todo": "수정 필요", "mismatch": "어긋남"}[d["status"]]
            items.append(f"{n}: {st}" + (f" ({d['issues'][0]['field']} {d['issues'][0]['found']} → {d['issues'][0]['expected']})"
                                          if d["issues"] else ""))
        appr = []
        if role in ("사업PM", "경영진"):
            appr = g["approvals_left"]
        if role == "경영진":
            km = kind_medians(self.cases).get(self.brief.get("kind"))
            items = [f"가격 {_price(self.brief)} · 시작 {self.brief.get('start', '미정')}",
                     f"예상 영향: {self.brief.get('kind')} 출시 달 동접 중앙값 {km['median']:+g}% (상관)" if km else "예상 영향: 비교 사례 없음",
                     "출시 관문: " + ("열림" if g["open"] else f"닫힘 (문서 {len(g['docs_left'])} · 승인 {len(g['approvals_left'])})")]
        if role == "사업PM":
            items = [f"남은 문서: {', '.join(g['docs_left']) or '없음'}"] + items
        return {"role": role, "docs": [i for i, _ in mine], "items": items, "approvals": appr, "gate_open": g["open"]}

    def to_json(self):
        return {"name": self.name, "private": self.private, "today": self.today.isoformat(), "brief": self.brief,
                "pending": self.pending, "log": self.log, "turns": self.turns, "said": self.said, "roles": self.roles,
                "docs": self.docs}

    @classmethod
    def from_json(cls, d):
        r = cls(d["name"], d.get("private", False), dt.date.fromisoformat(d["today"]))
        r.brief, r.pending, r.log = d["brief"], d["pending"], d["log"]
        r.turns, r.said, r.roles = d.get("turns", []), d.get("said", []), d.get("roles", {})
        r.docs = d.get("docs", {})
        return r


def eval_breakdowns(path=EVAL):
    """평가 세트(말할 때 8 · 조용할 때 8)로 '말할까, 조용히 있을까'와 어긋남 종류를 맞히는지 잰다."""
    E = json.loads(Path(path).read_text(encoding="utf-8"))
    today = dt.date.fromisoformat(E["today"])
    rows = []
    for c in E["cases"]:
        room = Room(today=today)
        turns = ([] if c.get("no_base") else [E["base"]]) + c["turns"]
        out = None
        for t in turns:
            out = room.post(t[0], t[1], mentioned=len(t) > 2 and t[2])
        got = out["type"] if out and out.get("event") == "breakdown" else "silence"
        rows.append({"id": c["id"], "expect": c["expect"], "got": got, "ok": got == c["expect"], "why": c["why"],
                     "said": out["text"] if got != "silence" else ""})
    part = lambda xs: {"n": len(xs), "ok": sum(r["ok"] for r in xs)}
    return {"n": len(rows), "ok": sum(r["ok"] for r in rows),
            "speak": part([r for r in rows if r["expect"] != "silence"]),
            "silent": part([r for r in rows if r["expect"] == "silence"]), "rows": rows,
            "note": "직접 만든 예시 16건 (사람 여러 명이 검수한 벤치마크 아님)"}


# ---------------------------------------------------------------- 출력 (Slack·터미널)

def render(out):
    """Room 응답 -> Slack mrkdwn 글."""
    if not out:
        return ""
    L = []
    if out.get("event") == "doc_mismatch":
        return f"🚨 {out['text']}"
    if out.get("event") == "gate_open":
        return f"🟢 {out['text']}"
    if out.get("event") == "breakdown":  # 진단 이름·기술 이름은 넣지 않고 한마디만 (ProACT 출력 규칙)
        return out["text"]
    if out.get("event") == "deadline_eve":
        L.append(f"*⏰ {out['text']}*")
    if out.get("event") == "price_change":
        L.append(f"*💱 가격 변경 감지 · 부서별로 바뀐 부분만 보내요*")
    for q in out.get("questions", []):
        L.append(f"❓ {q}")
    cs = out.get("cases")
    if cs:
        L.append(f"\n*비슷한 과거 이벤트* _(자료 기준 {cs['as_of']})_")
        for c in cs["cases"]:
            L.append(f"• *{c['id']}* {c['title']} ({c['kind']}) — {c.get('result', '')}  · {', '.join(c['why'])}")
            for les in c["lessons"][:2]:
                L.append(f"   ↳ {les}")
        if cs.get("note"):
            L.append(f"• {cs['note']}")
        if cs.get("insight"):
            L.append(f"→ *{cs['insight']}*")
    ck = out.get("check")
    if ck:
        L.append(f"\n*점검: {ck['line']}*  _(결정: {ck['decider']})_")
        for c in (ck["checks"] if out.get("event") == "mention" else [x for x in ck["checks"] if x["status"] != "ok"]):
            mark = {"ok": "✅", "주의": "⚠️", "보류": "⛔"}[c["status"]]
            L.append(f"{mark} {c['name']}: {c['why']}")
    v = out.get("views")
    if v:
        L.append("\n*부서별 공유본*")
        for d in DEPTS:
            L.append(f"*[{d}]* " + " / ".join(v[d]["items"]) + (f"  · 승인 필요: {', '.join(v[d]['approval'])}" if v[d]["approval"] else ""))
    if out.get("impact"):
        L.append("*변경 파급* " + " · ".join(f"{h['dept']} {h['name']}" for h in out["impact"]) + " → 수정 필요")
    for p in out.get("pending", []):
        L.append(f"🔒 승인 대기 #{p['id']} {p['label']} — {p['what']}  (`승인 {p['id']}`로 승인)")
    return "\n".join(L).strip()


# ---------------------------------------------------------------- 예시 (대시보드용)

AGENTS = {"case": "사례 담당", "plan": "기획 담당", "check": "점검 담당"}
PANEL_DEPTS = ["개발", "운영/CS", "마케팅", "경영진"]


def demo_room(today=dt.date(2026, 12, 16)):
    """대시보드 작전방 화면: 한 방(사람 + AI 셋)과 부서별 화면 4칸.
    AI 셋은 엔진 기능을 역할로 나눈 것이다: 사례 담당=find_cases, 기획 담당=clarify·dept_views, 점검 담당=go_no_go·문서 대조·관문.
    AI 말과 부서 화면은 엔진 출력, 사람 대사와 문서 수정 내용은 예시."""
    room = Room(today=today)
    frames, recv = [], {d: {"items": [], "approval": [], "at": -1, "kind": ""} for d in PANEL_DEPTS}

    def panels():
        out = {}
        for d in PANEL_DEPTS:
            docs = [{"name": n, "status": room.docs[i]["status"],
                     "issue": (f"{room.docs[i]['issues'][0]['found']} → {room.docs[i]['issues'][0]['expected']}"
                               if room.docs[i]["issues"] else "")}
                    for i, n, dp, _ in DOCS if dp == d and i in room.docs]
            appr = [f"#{p['id']} {p['label']} · " + ("✅ 승인" if p["status"] == "승인" else "대기") for p in room.pending
                    if p["status"] != "대체됨"] if d == "경영진" else []
            out[d] = {**recv[d], "docs": docs, "approvals": appr}
        return out

    def send(views, kind):
        for d in PANEL_DEPTS:
            recv[d] = {"items": views[d]["items"], "approval": views[d]["approval"], "at": len(frames), "kind": kind}

    def frame(who, text, ai=(), kind="chat"):
        frames.append({"who": who, "text": text, "kind": kind, "ai": list(ai), "panels": panels(),
                       "gate": room.gate() if room.docs else None, "label": ""})

    def case_msg(out):
        c = out["cases"]
        return {"agent": "case", "lines": [f"비슷한 과거 이벤트 {len(c['cases'])}건 (자료 기준 {c['as_of']})"],
                "cases": [{"id": x["id"], "title": x["title"], "result": x.get("result", ""), "lesson": x["lessons"][0]}
                          for x in c["cases"]], "insight": c.get("insight", "")}

    def check_msg(ck, extra=()):
        bad = [f"{c['name']}: {c['why']}" for c in ck["checks"] if c["status"] != "ok"]
        return {"agent": "check", "lines": [f"{ck['verdict']} 의견 · 결정은 사업PM"] + bad[:2] + list(extra)}

    # 1. 기획 한 줄
    t = "@AI 설 연휴 복귀 유저 패키지"
    o = room.post("사업PM", t)
    frame("사업PM", t, [{"agent": "plan", "lines": ["빠진 것부터 물어볼게요"] + [q.split("  · ")[0] for q in o["questions"]]},
                       case_msg(o), check_msg(o["check"])])
    frames[-1]["label"] = "기획 한 줄"
    # 2. 확정 -> 부서별 공유본
    t = "@AI 사례대로 패스로 갈게요. 9,900원, 2/4부터 7일, 목표는 복귀 유저 동접 +10%"
    o = room.post("사업PM", t)
    send(o["views"], "first")
    frame("사업PM", t, [{"agent": "plan", "lines": ["부서별 공유본 4개를 보냈어요 → 오른쪽 칸"]},
                       check_msg(o["check"], ["가격·공지는 사람 승인 뒤에만 나가요"])])
    frames[-1]["label"] = "확정 · 부서별 전달"
    # 3. 가격 변경 -> 부서마다 다르게
    t = "가격 14,900원으로 올릴게요"
    o = room.post("사업PM", t, mentioned=False)
    send(o["views"], "change")
    frame("사업PM", t, [{"agent": "plan", "lines": ["가격이 바뀌어 부서마다 바뀐 부분만 다시 보냈어요"]},
                       {"agent": "check", "lines": [f"이 가격이 들어간 문서 {len(o['impact'])}개: " + ", ".join(h["name"] for h in o["impact"]),
                                                    "가격 변경은 경영진 승인 필요"]}])
    frames[-1]["label"] = "가격 변경"
    # 4. 부서가 각자 고침 (맞으면 AI 조용히, 어긋나면 점검 담당이 짚음)
    edits = [("개발", "shop", "상품 '설 연휴 복귀 유저 패스' · 가격 14,900원 · 판매 2/4~2/10 · 대상 복귀 유저", "개발 수정"),
             ("운영/CS", "notice", "복귀 유저를 위한 '설 연휴 복귀 유저 패스'를 2/4~2/10 판매합니다. 가격 9,900원", "공지 어긋남"),
             ("운영/CS", "notice", "복귀 유저를 위한 '설 연휴 복귀 유저 패스'를 2/4~2/10 판매합니다. 가격 14,900원", "공지 고침"),
             ("운영/CS", "macro", "문의 답변: '설 연휴 복귀 유저 패스'는 복귀 유저 대상, 가격 14,900원입니다", "CS 매크로"),
             ("마케팅", "creative", "배너 문구: 2/4 오픈! '설 연휴 복귀 유저 패스' 14,900원", "마케팅 수정"),
             ("사업PM", "settle", "정산 단가 14,900원", "정산")]
    for who, doc, text, label in edits:
        m = room.edit_doc(who, doc, text)
        frame(who, f"✏️ {DOC[doc][1]}: {text}", [{"agent": "check", "lines": [m["text"]], "alert": True}] if m else [], "edit")
        frames[-1]["label"] = label or ""
    # 5. 승인 -> 관문
    for who, kind in (("경영진", "price_change"), ("사업PM", "external_notice")):
        p = next(x for x in room.pending if x["kind"] == kind and x["status"] == "승인 대기")
        room.approve(p["id"], who)
        g = room.check_gate()
        frame(who, f"✅ 승인 #{p['id']} {p['label']}", [{"agent": "check", "lines": [g["text"]], "go": True}] if g else [], "approve")
        frames[-1]["label"] = "출시 준비 완료" if g else f"{who} 승인"
    return {"title": "설 연휴 복귀 유저 패스", "frames": frames, "agents": AGENTS, "depts": PANEL_DEPTS,
            "note": "AI 말·부서 화면은 엔진 출력 · 사람 대사는 예시"}


def demo_change(today=dt.date(2026, 12, 16)):
    """'가격 9,900 → 14,900 변경' 시나리오: 프레임마다 채팅 한 줄 + AI 반응 + 보드 상태 + 역할별 화면.
    AI 반응·보드·역할 화면은 엔진이 실제로 계산한 값이고, 사람 대사와 문서 수정 내용은 예시다."""
    room = Room(today=today)
    frames = []

    def frame(label, who, text, out=None, kind="chat"):
        frames.append({"label": label, "who": who, "text": text, "kind": kind, "out": out,
                       "silent": out is None and who != "AI", "board": room.board(),
                       "roles": {r: room.role_view(r) for r in ROLES} if room.docs else {}})

    t = "@AI 설 연휴 복귀 유저 패스, 9,900원, 2/4부터 7일, 목표는 복귀 유저 동접 +10%"
    frame("기획 확정", "사업PM", t, room.post("사업PM", t))
    t = "가격 14,900원으로 올릴게요"
    frame("가격 변경", "사업PM", t, room.post("사업PM", t, mentioned=False))
    edits = [
        ("개발 수정", "개발", "shop", "상품 '설 연휴 복귀 유저 패스' · 가격 14,900원 · 판매 2/4~2/10 · 대상 복귀 유저"),
        ("마케팅 수정", "마케팅", "creative", "배너 문구: 2/4 오픈! '설 연휴 복귀 유저 패스' 14,900원"),
        ("공지 어긋남", "운영/CS", "notice", "복귀 유저를 위한 '설 연휴 복귀 유저 패스'를 2/4~2/10 판매합니다. 가격 9,900원"),
        ("패치노트 어긋남", "개발", "patch", "2/5 업데이트: '설 연휴 복귀 유저 패스' 판매 (2/5~2/11)"),
        ("공지 고침", "운영/CS", "notice", "복귀 유저를 위한 '설 연휴 복귀 유저 패스'를 2/4~2/10 판매합니다. 가격 14,900원"),
        ("패치노트 고침", "개발", "patch", "2/4 업데이트: '설 연휴 복귀 유저 패스' 판매 (2/4~2/10)"),
        ("CS 매크로", "운영/CS", "macro", "문의 답변: '설 연휴 복귀 유저 패스'는 복귀 유저 대상, 가격 14,900원입니다"),
        ("정산", "사업PM", "settle", "정산 단가 14,900원"),
    ]
    for label, who, doc, text in edits:
        frame(label, who, f"✏️ {DOC[doc][1]} 수정: {text}", room.edit_doc(who, doc, text), kind="edit")
    for who, kind in (("경영진", "price_change"), ("사업PM", "external_notice")):
        p = next(x for x in room.pending if x["kind"] == kind and x["status"] == "승인 대기")
        room.approve(p["id"], who)
        frame("승인", who, f"✅ 승인 #{p['id']} {p['label']} — {p['what']}", kind="approve")
        if (g := room.check_gate()):
            frame("출시 준비 완료", "AI", "", g)
    return {"title": "가격 9,900 → 14,900 변경", "frames": frames, "roles": ROLES,
            "docs": [{"id": i, "name": n, "dept": d} for i, n, d, _ in DOCS],
            "note": "AI 반응·보드·역할 화면은 엔진 출력 · 사람 대사와 문서 내용은 예시"}


def demo(today=dt.date(2026, 12, 16)):
    """대시보드 '작전방' 탭이 보여줄 예시 대화. 엔진이 실제로 만든 출력이고, 사람 쪽 대사만 예시다."""
    room = Room(today=today)
    steps = []

    def say(who, role, text, out=None, silent=False):
        steps.append({"who": who, "role": role, "text": text, "out": out, "silent": silent})

    t1 = "@AI 설 연휴 복귀 유저 패키지"
    say("사업PM", "biz", t1, room.post("사업PM", t1))
    t2 = "개발 쪽은 다음 주에 일정 볼게요"
    say("개발", "dev", t2, room.post("개발", t2, mentioned=False), silent=True)
    t3 = "@AI 사례 보고 복귀 유저 대상 패스로 바꿀게요. 9,900원, 2/4부터 7일, 목표는 복귀 유저 동접 +10%"
    say("사업PM", "biz", t3, room.post("사업PM", t3))
    t5 = "번들이 홍보하기 쉬워요. 번들로 바꾸죠"  # 안 불렀지만 어긋남(의견 충돌) -> 짧게 한마디
    say("마케팅", "mkt", t5, room.post("마케팅", t5, mentioned=False))
    t6 = "패스로 가요. 그대로 확정하고 공지 올리죠"  # 승인 전 공지 -> 위험 점검
    say("사업PM", "biz", t6, room.post("사업PM", t6, mentioned=False))
    t7 = "좋아요, 패스로 홍보안 짤게요"  # 스스로 정리됨 -> 조용히
    say("마케팅", "mkt", t7, room.post("마케팅", t7, mentioned=False), silent=True)
    t4 = "가격 14,900원으로 올릴게요"
    say("사업PM", "biz", t4, room.post("사업PM", t4, mentioned=False))
    eve = dt.date.fromisoformat(room.brief["start"]) - dt.timedelta(days=8)
    say("AI", "ai", "", room.tick(eve))
    pid = next(p["id"] for p in room.pending if p["status"] == "승인 대기" and p["kind"] == "price_change")
    room.approve(pid, "사업PM")
    say("사업PM", "biz", f"승인 {pid}", {"approved": pid, "can_send_price": room.can_send("price_change"),
                                       "can_send_notice": room.can_send("external_notice")})
    ok, why = can_share({"name": "경영진 비공개 방", "private": True}, {"name": "tfd-warroom"})
    return {"title": "설 연휴 복귀 유저 패키지", "today": today.isoformat(), "steps": steps,
            "rules": {"speak_triggers": sorted(TRIGGERS), "needs_approval": list(NEEDS_APPROVAL.values()),
                      "private_share_example": {"ok": ok, "why": why}},
            "breakdown_eval": eval_breakdowns(), "change": demo_change(today), "room": demo_room(today), "breakdown_kinds": [v[0] for v in BREAKDOWN.values()],
            "log": room.log, "as_of": as_of(), "engine": "규칙 기반 (비용 0) · Claude 문장 다듬기는 USE_CLAUDE=1 + 키일 때만 켜짐",
            "note": "엔진 출력은 실제 · 사람 대사와 날짜는 예시"}


def main():
    a = sys.argv[1:] or ["demo"]
    OUT.mkdir(parents=True, exist_ok=True)
    if a[0] == "plan":
        room = Room()
        print(render(room.post("사업PM", " ".join(a[1:]) or "설 연휴 복귀 유저 패키지")))
    elif a[0] == "cases":
        cs = build_cases()
        (OUT / "cases.json").write_text(json.dumps({"as_of": as_of(), "cases": cs}, ensure_ascii=False, indent=1), encoding="utf-8")
        print(f"사례 {len(cs)}건 -> reports/warroom/cases.json")
    elif a[0] == "demo":
        d = demo()
        (OUT / "demo.json").write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")
        for s in d["steps"]:
            print(f"\n[{s['who']}] {s['text']}" + ("  (AI 조용히)" if s["silent"] else ""))
            if s["out"] and "event" in s["out"]:
                print(render(s["out"]))
        print("\n-> reports/warroom/demo.json")
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
