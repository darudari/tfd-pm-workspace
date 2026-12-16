"""작전방 AI 다섯: 사업PM이 이벤트마다 내리는 네 가지 결정(무엇을 팔까 · 언제 낼까 · 빠진 게 없나 · 낼까 말까)을 돕는다.

- 📚 사례 담당: 비슷한 과거 이벤트와 결과 (무엇을 팔까)
- 🧭 기획 담당: 빠진 정보 되묻기, 부서별 할 일 정리 (빠진 게 없나)
- 🛡️ 점검 담당: 일정 충돌 · 출시/보류 의견 (언제 낼까 · 낼까 말까)
- 🧪 QA 담당: 기획 → 테스트 항목, 과거 사고에서 배운 확인 항목 (빠진 게 없나 · 낼까 말까)
- 📣 마케팅 담당: 유저 반응(리뷰 VOC) · 과금 불만 크기 · 노출 시점 (무엇을 팔까 · 언제 낼까)

규칙: 부를 때(@사례, @기획, @점검, @QA, @마케팅)만 답한다. 답은 저장된 데이터로만 만들고 출처를 붙인다.
Claude API 없이 돈 0원으로 돈다. 결정(가격·출시)은 사람이 한다.
"""
import datetime as dt
import json
import re
from pathlib import Path

import planning as PL
import pm_tools as P
import warroom as W

ROOT = Path(__file__).resolve().parents[1]
AGENTS = {"case": ("📚", "사례 담당"), "plan": ("🧭", "기획 담당"), "check": ("🛡️", "점검 담당"),
          "qa": ("🧪", "QA 담당"), "mkt": ("📣", "마케팅 담당")}
ALIAS = [("case", r"사례"), ("plan", r"기획"), ("check", r"점검"), ("qa", r"qa|큐에이"), ("mkt", r"마케팅|마케터")]
# @AI처럼 이름 없이 부르면 질문 낱말로 고른다
ROUTE = [("qa", r"테스트|버그|사고|확인 안 된|안 들어옴|오류"), ("mkt", r"반발|반응|문구|배너|리뷰|불만|방송|노출"),
         ("check", r"언제|날짜|일정|출시해도|보류|위험"), ("case", r"과거|사례|비슷한|예전|작년"), ("plan", r".")]


def called(text):
    """메시지에서 부른 AI 목록. 아무도 안 부르면 []."""
    out = []
    for m in re.finditer(r"@(\S+)", text):
        name = m.group(1).lower()
        for k, rx in ALIAS:
            if re.match(rx, name) and k not in out:
                out.append(k)
        if name.startswith("ai") and not out:
            out.append(next(k for k, rx in ROUTE if re.search(rx, text, re.I)))
    return out


def _voc():
    p = ROOT / "docs" / "pm-dashboard" / "voc.json"
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}


def _brief_line(b):
    bits = [b.get("kind"), f"{b['price']:,}{b.get('currency', '원')}" if b.get("price") else None,
            f"{b['start'][5:].replace('-', '/')}부터 {b.get('days', 7)}일" if b.get("start") else None,
            (b.get("target") or "") + (" 유저" if b.get("target") else ""), b.get("goal")]
    return " · ".join(x for x in bits if x)


def answer(agent, question, brief, today=None):
    """agent 하나의 답 -> {"agent", "name", "icon", "lines", "sources"}. brief는 지금까지 모인 기획 필드."""
    today = today or dt.date.today()
    ic, name = AGENTS[agent]
    lines, src = [], []
    q = question
    if agent == "case":
        r = W.find_cases(brief)
        for c in r["cases"][:3]:
            lines.append(f"{c['id']} {c['title'][:24]}: {c['result']}")
        km = W.kind_medians(W.build_cases()).get(brief.get("kind") or "")
        if km:
            lines.append(f"{brief['kind']} 출시 달 동접 중앙값 {km['median']:+g}% ({km['n']}회, 월 단위 상관)")
        src = ["과거 유료 업데이트 (reports/paid_updates.csv)"]
    elif agent == "plan":
        qs = W.clarify(brief)
        if qs:
            lines.append("빠진 것부터 물어볼게요")
            lines += qs[:3]
        else:
            lines += [("✓ " if ok == 1 else "• " if ok == 2 else "⚠️ ") + t for ok, t in review(brief, today)[0]]
            lines.append("— 확정되면 부서별 할 일 —")
            if brief.get("price") == 0:
                lines += ["개발: 이벤트 보상·기간 설정", "CS: 안내문·보상 미지급 문의 대비", "마케팅: 부담 줄이기 문구·배너", "경영진: 보상 규모 승인"]
            else:
                lines += [f"{d}: {v['items'][0]}" for d, v in W.dept_views(brief).items() if v["items"]][:4]
        src = ["작전방 기획 규칙 (scripts/warroom.py)"]
    elif agent == "check":
        ck = W.go_no_go(brief, today=today)
        lines.append(ck["line"] + " · 결정은 사업PM")
        lines += [("✓ " if c["status"] == "ok" else "⚠️ ") + f"{c['name']}: {c['why']}" for c in ck["checks"]][:4]
        start = brief.get("start")
        if re.search(r"언제|날짜|일정", q) or not start:
            t = P.update_timing((dt.date.fromisoformat(start) - dt.timedelta(days=7)).isoformat() if start else "", 3)
            for x in t["recommend"][:2]:
                lines.append(f"{x['date'][5:].replace('-', '/')}({x['weekday']}) 추천 점수 {x['score']}: {', '.join(x['reasons'][:1]) or '겹치는 일정 없음'}")
        risk = P.patch_risk()["latest"]
        lines.append(f"최근 패치 {risk['version']} 위험도 {risk['level']}")
        src = ["일정표 (config/warroom_calendar.csv)", "경쟁작 업데이트 주기", "패치 위험도"]
    elif agent == "qa":
        r = PL.qa_checklist(brief)
        lines.append(f"테스트 항목 {r['n']}개 (꼭 볼 것 {r['high']}개)")
        lines += ["• " + i["check"] for i in r["items"] if i["priority"] == "높음"][:3]
        past = [c for c in W.find_cases(brief, k=6)["cases"] if (c.get("neg7_pp") or 0) >= 8][:2]
        for c in past:
            lines.append(f"과거 사고 {c['id']}: 7일 비추천 +{c['neg7_pp']}%p → 출시 후 1주 핫픽스·보상 대기")
        th = dict((t[0], t[1]) for t in _voc().get("themes", {}).get("neg", []))
        if th.get("렉·버그·최적화"):
            lines.append(f"최근 비추천 리뷰에 렉·버그 {th['렉·버그·최적화']}건 → 결제·지급 흐름 회귀 테스트")
        src = ["QA 규칙 (scripts/planning.py)", "과거 유료 업데이트", "Steam 리뷰 VOC"]
    elif agent == "mkt":
        v = _voc()
        neg = v.get("themes", {}).get("neg", [])
        pos = v.get("themes", {}).get("pos", [])
        if neg:
            lines.append(f"지금 불만 1위: {neg[0][0]} ({neg[0][1]}건) → 문구에서 '반복·노가다' 느낌은 피하기")
        if pos:
            lines.append(f"좋아하는 점: {pos[0][0]} ({pos[0][1]}건), {pos[1][0]} ({pos[1][1]}건) → 이걸 앞세우기")
        rows = [r for r in P.monetization_voice()["rows"] if r["neg_pay_pct"] is not None]
        if rows:
            last = rows[-1]
            lines.append(f"비추천 리뷰 중 과금 언급 {last['neg_pay_pct']}% ({last['month']}, 비추천 {last['neg']}건)"
                         + (f" · 최고 {max(r['neg_pay_pct'] for r in rows)}%" if len(rows) > 1 else ""))
        start = brief.get("start")
        t = P.update_timing((dt.date.fromisoformat(start) - dt.timedelta(days=7)).isoformat() if start else "", 3)
        near = [x for x in t.get("rival_expected", [])][:2]
        for x in near:
            lines.append(f"경쟁작 {x['game']} 업데이트 예상 {x['date'][5:].replace('-', '/')} (추정) → 배너 노출 겹침 확인")
        src = ["Steam 리뷰 VOC (사람이 주제 분류)", "과금 언급 비율 (data/steam/reviews)", "경쟁작 업데이트 주기"]
    return {"agent": agent, "name": name, "icon": ic, "head": _head(agent, brief, today), "lines": lines, "sources": src}


def _head(agent, b, today):
    """사업PM이 얻을 판단 한 줄 (팩트는 lines에 근거로)."""
    k = b.get("kind")
    cases = [c for c in W.build_cases() if c.get("origin") == "auto"]
    km = W.kind_medians(cases).get(k or "")
    if agent == "case":
        if not k:
            return "형식부터 정하세요. 과거엔 패스·콜라보가 동접을 올렸고 번들·할인은 내렸어요."
        if not km:
            return f"{k}는 비교할 과거 결과가 적어요."
        t = f"{k}는 과거 출시 달 동접 중앙값 {km['median']:+g}%로 " + ("유리한 형식이에요." if km["median"] > 0 else "불리한 형식이에요. 패스·콜라보 달에 묶는 게 나아요.")
        last = max((c for c in cases if c["kind"] == k and c.get("ccu_change_pct") is not None), key=lambda c: c["date"], default=None)
        if last and km["median"] > 0 and last["ccu_change_pct"] < 0:
            t += f" 다만 최근 {last['id']}는 {last['ccu_change_pct']:+g}%라 형식보다 시기·구성이 관건이에요."
        return t
    if agent == "plan":
        m = W.missing(b)
        lab = {"kind": "상품 형식", "price": "가격", "start": "시작일", "goal": "목표 지표", "target": "대상"}
        if m:
            return "검토 보류: " + ", ".join(lab.get(x, x) for x in m) + "부터 정해져야 판단할 수 있어요."
        pts, verdict = review(b, today)
        good = [t for ok, t in pts if ok == 1]
        bad = [t for ok, t in pts if ok == 0]
        return f"검토: {verdict}. " + (good[0] + ". " if good else "") + (
            f"고칠 것{' ' + str(len(bad)) + '가지' if len(bad) > 1 else ''}: " + " / ".join(bad) + "." if bad else "확정하시면 부서별 할 일로 나눠 드릴게요.")
    if agent == "check":
        ck = W.go_no_go(b, today=today)
        return ck["line"] + " · 결정은 사업PM"
    if agent == "qa":
        r = PL.qa_checklist(b)
        top = next((i for i in r["items"] if i["priority"] == "높음"), None)
        bad = max((c for c in cases if (not k or c["kind"] == k) and c.get("neg7_pp") is not None), key=lambda c: c["neg7_pp"], default=None)
        t = f"꼭 볼 것 {r['high']}개 중 가장 위험한 건 '{top['area'] if top else '기획 확인'}'이에요."
        if bad and bad["neg7_pp"] >= 8:
            t += f" 같은 형식에서 7일 비추천이 +{bad['neg7_pp']}%p까지 튄 적이 있어 출시 첫 주 핫픽스를 대기시키세요."
        return t
    if agent == "mkt":
        v = _voc().get("themes", {})
        n1 = (v.get("neg") or [["반복 파밍"]])[0][0]
        p1 = (v.get("pos") or [["스킨"]])[0][0].split("·")[:2]
        p1 = "·".join(p1)
        pay = [r for r in P.monetization_voice()["rows"] if r["neg_pay_pct"] is not None]
        lead = f"과금 불만은 비추천의 {pay[-1]['neg_pay_pct']}%로 가격 자체보다 " if pay else ""
        return lead + f"'{n1}' 불만이 더 커요. 문구는 {p1} 중심으로, 반복·노가다 느낌은 빼세요."
    return ""


class Ops:
    """작전방 대화 하나. 사람 말은 기획 필드로 쌓고, 부른 AI만 답한다."""

    def __init__(self, today=None):
        self.today = today or dt.date.today()
        self.brief = {}
        self.log = []

    def post(self, who, text):
        old = dict(self.brief)
        self.brief = W.parse_brief(re.sub(r"@\S+", "", text), self.brief, self.today)
        ask = called(text) and re.search(r"\?|까$|줘|봐", text.strip())
        if "무료" in text and not ask:  # 무료 이벤트: 파는 게 없다
            self.brief.update(kind="무료", price=0)
        if ask:  # AI에게 묻는 말은 기획을 바꾸지 않는다
            for k in ("kind", "title", "target"):
                if k in old:
                    self.brief[k] = old[k]
        who = called(text)
        if re.search(r"유지", text):
            self.brief["keep_date"] = True
        outs = [answer(a, text, self.brief, self.today) for a in who]
        if who:
            outs += discuss(self.brief, who, self.today)
        self.log.append({"who": who, "text": text, "ai": outs})
        return outs


def render(out):
    """슬랙 글 하나로."""
    to = f" → {AGENTS[out['to']][1]}" if out.get("to") in AGENTS else ""
    return (f"{out['icon']} *{out['name']}*{to}\n*{out['head']}*\n" + "".join("> " + x + "\n" for x in out["lines"])
            + "_출처: " + ", ".join(out["sources"]) + "_")


def ideas(today=None):
    """다음 업데이트 때 할 이벤트 후보. 동접·리뷰 VOC·과거 이벤트 결과·일정으로 뽑는다 (가격은 사람이 정한다)."""
    today = today or dt.date.today()
    km = W.kind_medians(W.build_cases())
    ccu = P.ccu_monthly(since="2026-01")["rows"]
    top = max(ccu, key=lambda r: r["avg"])
    last = ccu[-1]
    t = P.update_timing(today.isoformat(), 10)["recommend"]
    voc = _voc().get("themes", {})
    neg, pos = voc.get("neg", []), voc.get("pos", [])
    pay = [r for r in P.monetization_voice()["rows"] if r["neg_pay_pct"] is not None]
    md = lambda iso: f"{int(iso[5:7])}/{int(iso[8:])}"
    first = t[0]["date"] if t else ""
    year_end = next((c["date"] for c in W.calendar() if c["name"] == "연말" and c["date"] > first), "")
    holiday = next((c for c in W.calendar() if c["kind"] == "holiday" and c["date"] > (year_end or first) and "설" in c["name"]), None)
    out = []
    if first and "패스" in km:
        out.append({"id": "return_pass", "title": "크리스마스 복귀 유저 패스", "kw": "복귀 패스 · " + md(first),
                    "desc": "떠났던 유저가 돌아오면 복귀 보상을 주는 14일 패스",
                    "insight": "빠진 유저를 데려오는 데 가장 잘 먹힌 형식(패스)과 가장 좋은 날이 겹쳐요", "decision": "① 무엇을 팔까 · ② 언제 낼까",
                    "line": f"크리스마스 복귀 유저 패스, {md(first)}부터 14일, 대상 복귀 유저, 목표는 복귀 유저 동접 +10%",
                    "why": [f"동접이 올해 {int(top['month'][5:])}월 {top['avg']:,}명 → {int(last['month'][5:])}월 {last['avg']:,}명으로 줄어 돌아올 유저가 많아요",
                            f"패스는 출시 달 동접 중앙값 {km['패스']['median']:+g}% ({km['패스']['n']}회)",
                            f"{md(first)}(목) 출시 점수 1위: {t[0]['reasons'][0].split(' 20')[0]}·연말 직전"],
                    "src": ["월 평균 동접", "과거 유료 업데이트", "출시 시점 추천"]})
    if neg:
        why = [f"리뷰 불만 1위가 {neg[0][0]} ({neg[0][1]}건)이에요",
               "비추천의 절반이 100시간 넘게 한 기존 유저예요"]
        if pay:
            why.append(f"비추천 리뷰 중 과금 언급은 {pay[-1]['neg_pay_pct']}%라 새 판매보다 체감 개선이 먼저예요")
        out.append({"id": "less_grind", "title": "연말 파밍 부담 줄이기 무료 이벤트", "kw": "파밍 완화 (무료) · " + md(year_end or first),
                    "desc": "재료 획득량을 올리고 무료 보상을 주는 7일 이벤트 · 기존 유저 대상",
                    "insight": "매출보다 이탈을 막는 카드예요. 기존 유저 불만 1위를 바로 겨냥해요", "decision": "① 무엇을 팔까 (팔지 않기)",
                    "line": f"연말 파밍 부담 줄이기 무료 이벤트, {md(year_end or first)}부터 7일, 대상 기존 유저, 목표는 7일 비추천 비율 낮추기",
                    "why": why, "src": ["Steam 리뷰 VOC", "과금 언급 비율"]})
    if pos and "콜라보" in km and holiday:
        start = (dt.date.fromisoformat(holiday["date"]) - dt.timedelta(days=2)).isoformat()
        out.append({"id": "skin_collab", "title": "설 연휴 스킨 콜라보", "kw": "스킨 콜라보 · " + md(start),
                    "desc": "인기 IP(걸그룹·애니 등)와 계승자 스킨을 함께 내는 7일 콜라보",
                    "insight": "유저가 좋아하는 것(스킨)을 동접을 올린 형식(콜라보)으로 파는 카드예요", "decision": "① 무엇을 팔까 · ② 언제 낼까",
                    "line": f"설 연휴 스킨 콜라보, {md(start)}부터 7일, 대상 전체 유저, 목표는 동접 +10%",
                    "why": [f"유저가 좋아하는 점 1위가 {pos[0][0]} ({pos[0][1]}건)이에요",
                            f"콜라보는 출시 달 동접 중앙값 {km['콜라보']['median']:+g}% ({km['콜라보']['n']}회)",
                            f"{holiday['name'].split(' ')[0]} {md(holiday['date'])} 직전이라 연휴 유입을 받아요"],
                    "src": ["Steam 리뷰 VOC", "과거 유료 업데이트", "일정표"]})
    avoid = [f"{ {'기타': '할인·쿠폰'}.get(k, k)} 단독 출시 (출시 달 동접 중앙값 {v['median']:+g}%, {v['n']}회)" for k, v in km.items() if v["median"] < 0]
    return {"ideas": out, "avoid": avoid, "as_of": today.isoformat(),
            "note": "가격은 사람이 정해요 · 동접 변화는 월 단위 상관이라 인과가 아니에요"}


# ---------- 팀 토론: 부른 AI가 답한 뒤 다른 AI가 그 답을 받아 관점을 보태고, 기획이 사업PM에게 정할 것을 묻는다
GOAL_NUM = r"[+-]\s*\d|\d+(\.\d+)?\s*(%|명|원)"


def _md(d):
    return d[5:].replace("-", "/")


def _clashes(d, today):
    """시작일 앞뒤 3일에 걸리는 패치·경쟁작 업데이트 (연휴는 제외)."""
    t = dt.date.fromisoformat(d)
    ev = [{"d": c["date"], "n": c["name"], "k": c["kind"]} for c in W.calendar()]
    ev += [{"d": r["date"], "n": r["game"] + " 업데이트 (추정)", "k": "rival"} for r in P.update_timing(today.isoformat(), 10).get("rival_expected", [])]
    return [x for x in ev if x["k"] != "holiday" and abs((dt.date.fromisoformat(x["d"]) - t).days) <= 3]


def _alt_date(d, today):
    t = dt.date.fromisoformat(d)
    for n in [1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, 7, 8, 9]:
        x = (t + dt.timedelta(days=n)).isoformat()
        if x > (today + dt.timedelta(days=1)).isoformat() and not _clashes(x, today):
            return x
    return None


def goal_hint():
    v = sorted(c["neg7_pp"] for c in W.build_cases() if c.get("origin") == "auto" and c.get("neg7_pp") is not None)
    n7 = v[len(v) // 2] if v else 0
    return n7, f"7일 비추천 {min(-1, round(n7 - 3)):+d}%p"


def review(b, today=None):
    """기획 검토: 새 기획을 진행해도 되는지. ([(1 좋음 / 2 참고 / 0 고칠 것, 문장)], 판정). 확정은 사람이 한다."""
    today = today or dt.date.today()
    pts, k = [], b.get("kind")
    km = W.kind_medians(W.build_cases()).get(k or "")
    if b.get("price") == 0:
        neg = _voc().get("themes", {}).get("neg", [])
        n1 = neg[0][0] if neg else ""
        pts.append((1, f"리뷰 불만 1위({n1})를 바로 겨냥해요") if re.search(r"파밍|반복", n1) and re.search(r"파밍|반복|재료", b.get("title") or "") else (1, "매출 없이 이탈을 막는 카드예요"))
        pts.append((2, "무료라 비교할 과거 결과가 없어요 → 이번 결과를 첫 사례로 남기기"))
    elif km:
        pts.append((1, f"{k}는 과거 출시 달 동접 중앙값 {km['median']:+g}%인 형식이에요") if km["median"] > 0 else (0, f"{k}는 과거 {km['median']:+g}%라 패스·콜라보 달에 묶기"))
    pts.append((1, "목표가 숫자라 끝난 뒤 성패를 판단할 수 있어요") if re.search(GOAL_NUM, b.get("goal") or "") else (0, f"목표를 숫자로 바꾸기 (예: {goal_hint()[1]})"))
    cl = _clashes(b["start"], today) if b.get("start") else []
    if cl:
        x = cl[0]
        pts.append((2, f"{_md(x['d'])} {x['n']}와 겹치지만 유지 (사업PM 결정)") if b.get("keep_date") else (0, f"{_md(x['d'])} {x['n']}와 겹쳐요 → 날짜 조정 검토"))
    bad = sum(1 for ok, _ in pts if ok == 0)
    return pts, ("진행해도 좋아요" if bad == 0 else "한 가지만 보완하면 진행 가능해요" if bad == 1 else "보완할 게 있어요")


def discuss(brief, who, today=None):
    """부른 AI 답 다음에 이어지는 팀 대화 (최대 3) + 기획의 정리 한 줄. [{agent, to, head, lines, sources}]."""
    today = today or dt.date.today()
    b, out = brief, []
    if W.missing(b):
        return out
    st, g = b.get("start"), b.get("goal") or ""
    issues = []
    cl = _clashes(st, today) if st and not b.get("keep_date") else []
    if cl:
        alt = _alt_date(st, today)
        issues.append("날짜")
        out.append({"agent": "check", "to": "plan", "head": f"@기획 날짜 겹침 맞아요. " + (f"{_md(alt)} 시작으로 옮기면 앞뒤 3일에 걸리는 일정이 없어요." if alt else "가까운 날짜는 다 걸려서 그대로 두고 대응하는 게 나아요."),
                    "lines": [f"{_md(st)} 앞뒤 3일: " + ", ".join(f"{_md(x['d'])} {x['n']}" for x in cl)], "sources": ["일정표", "경쟁작 업데이트 주기"]})
        rv = next((x for x in cl if x["k"] == "rival"), None)
        if rv:
            out.append({"agent": "mkt", "to": "check", "head": f"@점검 날짜를 못 옮기면 {rv['n'].replace(' (추정)', '')}와 같은 주라 노출이 갈려요. 그땐 배너를 하루 먼저 열게요.",
                        "lines": [f"{rv['n']} {_md(rv['d'])}"], "sources": ["경쟁작 업데이트 주기"]})
    if not re.search(GOAL_NUM, g):
        issues.append("목표 숫자")
        n7, hint = goal_hint()
        out.append({"agent": "case", "to": "plan", "head": f"@기획 업데이트 뒤 7일 비추천은 보통 {n7:+g}%p 움직였어요. 목표를 \"{hint}\"로 잡으면 평소보다 나았는지 판단돼요.",
                    "lines": [f"과거 업데이트 7일 비추천 변화 중앙값 {n7:+g}%p"], "sources": ["과거 유료 업데이트"]})
    if len(out) < 3:
        items = [i for i in PL.qa_checklist(b)["items"] if i["priority"] == "높음" and not (b.get("price") == 0 and "가격 확정" in i["check"])]
        if items:
            out.append({"agent": "qa", "to": "plan", "head": f"@기획 출시 전에 \"{items[0]['check']}\" 테스트를 할 일에 넣어 주세요.",
                        "lines": ["• " + i["check"] for i in items[:3]], "sources": ["QA 규칙"]})
    out = [o for o in out if o["agent"] not in who][:3]
    if not issues and "plan" in who and not out:
        return out
    head = ("@사업PM 팀 의견 모았어요. 정해 주실 건 " + ", ".join(issues) + "예요. 정해 주시면 다시 검토할게요.") if issues \
        else "@사업PM 팀 의견으론 걸리는 게 없어요. 진행할지 정해 주세요. 확정하시면 부서별 할 일로 나눌게요."
    out.append({"agent": "plan", "to": "pm", "head": head, "lines": [], "sources": ["작전방 대화"]})
    for o in out:
        o["icon"], o["name"] = AGENTS[o["agent"]]
    return out


def pack(today=None):
    """대시보드 작전방이 브라우저에서 같은 답을 만들 때 쓰는 데이터."""
    today = today or dt.date.today()
    v = _voc()
    t = P.update_timing(today.isoformat(), 10)
    return {"agents": {k: {"icon": i, "name": n} for k, (i, n) in AGENTS.items()},
            "voc": {"reviews": v.get("reviews"), "neg": v.get("themes", {}).get("neg", []), "pos": v.get("themes", {}).get("pos", [])},
            "pay": [r for r in P.monetization_voice()["rows"] if r["neg_pay_pct"] is not None],
            "rival_expected": t.get("rival_expected", []), "risk": P.patch_risk()["latest"], "ideas": ideas(today)}


if __name__ == "__main__":
    ops = Ops()
    for line in ["설 연휴 복귀 유저 패스 @기획", "14,900원, 2/4부터 7일, 목표는 복귀 유저 동접 +10% @QA 이 패키지 테스트할 항목 뽑아 줘",
                 "@마케팅 14,900이면 반발 클까?", "@점검 출시해도 돼?", "@사례 비슷한 거 예전에 어땠어?"]:
        print(">", line)
        for o in ops.post("사업PM", line):
            print(render(o), "\n")
