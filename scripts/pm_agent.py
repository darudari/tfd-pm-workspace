"""사업 PM AI 에이전트: 매일 데이터를 스스로 골라 보고, 홈의 AI 요약·우선 검토 사항·판단 글과 대시보드 한 줄 분석을 새로 쓴다.

흐름
  1) 계획: 오늘 상황을 보고 어떤 도구(데이터)를 볼지 AI가 고른다
  2) 조사: 고른 도구를 실행해 실제 숫자·리뷰·패치노트를 모은다
  3) 작성: 모은 근거로 요약·리스크 3개·판단·경고 수준을 쓴다
  4) 검증: 글에 나온 숫자가 근거에 실제로 있는지, 리뷰 한 건이나 플레이 노트만으로 고른 항목이 없는지 확인. 틀리면 한 번 고쳐 쓰게 하고, 그래도 틀리면 이전 글을 둔다
  5) 경고: 위험도가 '높음'이면 디스코드로 한 번 알린다 (패치마다 한 번)

사용법:  python scripts/pm_agent.py            (GEMINI_API_KEY 가 없으면 아무것도 안 하고 끝남)
         AGENT_FORCE=1 python scripts/pm_agent.py  (오늘 이미 썼어도 다시 씀)
비용: 제미나이 API 무료 등급. 하루 한 번(패치가 새로 나오면 그때도 한 번), 호출 3~4번.
실패: 하루 두 번 실패하면 그날은 더 시도하지 않고 이전 글을 둔다 (새 패치노트가 들어오면 다시 센다).
"""
import glob
import json
import os
import re
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from statistics import median

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gemini  # noqa: E402
import shop_bm  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
DASH = ROOT / "docs" / "pm-dashboard"
OUT = DASH / "agent.json"
KST = timezone(timedelta(hours=9))
MAX_TRIES = 2  # 하루에 시도하는 횟수
BUDGET = 400  # 초. 작업 제한(8분) 전에 스스로 멈춰야 실패 기록이 남고 바로 다시 시도하지 않는다


# ---------- 데이터 읽기 (대시보드가 이미 만들어 둔 묶음을 그대로 씀)
def blocks():
    h = (DASH / "index.html").read_text(encoding="utf-8")
    get = lambda i: json.loads(re.search(rf'<script id="{i}" type="application/json">(.*?)</script>', h, re.S).group(1))
    return get("biz-data"), get("dash-data")


def basis_of(B):
    """글의 바탕이 되는 패치노트 버전. 같은 날이라도 새 패치노트가 들어오면(패치 당일 오후) 다시 쓴다."""
    return ((B.get("risk") or {}).get("latest") or {}).get("version")


def today():
    return datetime.now(KST).strftime("%Y-%m-%d")


def patch_versions(B):
    t = today()
    cal = [c for c in (B.get("warroom") or {}).get("calendar", []) if c.get("kind") == "patch"]
    ver = lambda c: (re.search(r"\d+\.\d+\.\d+", c.get("name", "")) or [None])[0]
    done = [ver(c) for c in sorted(cal, key=lambda c: c["date"]) if c["date"] <= t and ver(c)]
    nxt = [ver(c) for c in sorted(cal, key=lambda c: c["date"]) if c["date"] > t and ver(c)]
    return (done[-1] if done else (B.get("risk") or {}).get("latest", {}).get("version")), (nxt[0] if nxt else None)


# ---------- 도구: 에이전트가 골라 쓰는 데이터 조회
def t_ccu(B, D):
    rows = B.get("ccu", [])[-13:]
    m = {r[0]: r[1] for r in rows}
    last = rows[-1]
    y, mo = map(int, last[0].split("-"))
    prev = f"{y if mo > 1 else y - 1}-{(mo - 2) % 12 + 1:02d}"
    ly = f"{y - 1}-{mo:02d}"
    pct = lambda a, b: round((a / b - 1) * 100) if a and b else None
    st = (D.get("steam") or [])[-1:] or [{}]
    return {"월별 평균 동접(최근 6개월)": {r[0]: r[1] for r in rows[-6:]}, "최근 달": last[0],
            "전월 대비 변화": f"{pct(last[1], m.get(prev))}%", "작년 같은 달 대비 변화": f"{pct(last[1], m.get(ly))}%",
            "오늘 현재 동접": st[0].get("current_players"), "기준일": st[0].get("date")}


def t_reviews(B, D, days=7):
    R = json.loads((DASH / "reviews.json").read_text(encoding="utf-8"))
    end = datetime.strptime(today(), "%Y-%m-%d").date()
    since = (end - timedelta(days=days - 1)).isoformat()
    prev = (end - timedelta(days=days * 3 - 1)).isoformat()
    R = [r for r in R if isinstance(r.get("up"), bool)]
    cur = [r for r in R if since <= r.get("d", "") <= end.isoformat()]
    old = [r for r in R if prev <= r.get("d", "") < since]
    neg = lambda xs: round(sum(1 for r in xs if not r.get("up")) / len(xs) * 100) if xs else None
    pick = lambda xs, up, k: [{"추천": up, "플레이시간": r.get("h"), "언어": r.get("lang"), "글": str(r.get("t", ""))[:220]}
                              for r in sorted([r for r in xs if bool(r.get("up")) == up], key=lambda r: -len(str(r.get("t", ""))))[:k]]
    bads, goods = pick(cur, False, 25), pick(cur, True, 10)
    for i, x in enumerate(bads + goods, 1):
        x["번호"] = i
    return {"기간": f"최근 {days}일", "리뷰 수": len(cur), "비추천 %": neg(cur),
            "추천 건수": sum(r["up"] for r in cur), "비추천 건수": sum(not r["up"] for r in cur),
            "비교 기간 리뷰 수": len(old),
            f"그 전 {days * 2}일 비추천 %": neg(old), "비추천 리뷰 예시": bads, "추천 리뷰 예시": goods}


def t_patch_notes(B, D):
    out = []
    for f in sorted(glob.glob(str(ROOT / "data/steam/news/*.json")))[-15:][::-1]:
        d = json.loads(Path(f).read_text(encoding="utf-8"))
        title = d.get("title", "")
        if re.search(r"patch|update|hotfix|패치|업데이트", title, re.I):
            body = re.sub(r"\[/?[^\]]+\]|<[^>]+>", " ", d.get("contents", ""))
            out.append({"날짜": Path(f).name[:10], "제목": title, "내용": re.sub(r"\s+", " ", body)[:3500]})
        if len(out) >= 2:
            break
    return {"최근 패치 공지": out}


def t_patch_effects(B, D):
    R = B.get("risk") or {}
    return {"설명": "과거 패치에 이런 변경이 있었을 때 패치 뒤 7일 비추천 비율이 평균 몇 %p 달라졌는지",
            "변경 종류별 영향": [{"종류": e["feature"], "영향 %p": e["effect_pp"], "사례 수": e["n"]} for e in R.get("effects", [])],
            "검증": R.get("back")}


def t_paid(B, D):
    rows = B.get("paid", [])
    by = {}
    for r in rows:
        if r[4] is not None:
            by.setdefault(r[2], []).append(r[4])
    med = lambda xs: sorted(xs)[len(xs) // 2]
    return {"설명": "유료 상품이 나온 달 동접의 전월 대비 변화 %", "종류별 중앙값": {k: med(v) for k, v in by.items()},
            "최근 유료 업데이트": [{"버전": r[0], "날짜": r[1], "종류": r[2], "상품": r[3], "동접 변화 %": r[4]} for r in rows[-5:]]}


def t_rivals(B, D):
    l30 = B.get("last30") or {}
    order = sorted(l30.items(), key=lambda kv: -kv[1])
    return {"최근 30일 평균 동접": l30, "TFD 순위": [k for k, _ in order].index("TFD") + 1 if "TFD" in l30 else None, "비교 게임 수": len(l30)}


def t_bm_reaction(B, D):
    """대시보드 'BM 반응 비교'와 같은 재료: 유료 상품이 나온 뒤 7일 비추천 변화."""
    S = json.loads((DASH / "summary.json").read_text(encoding="utf-8"))
    rows = [{"게임": "우리 게임" if c["game"] == "퍼스트 디센던트" else "비교 게임", "날짜": c["date"], "상품 종류": {"한정 번들": "한정 번들·상점", "한정 상점": "한정 번들·상점"}.get(c["bm_type"], c["bm_type"]),  # 화면과 같은 묶음
             "비추천 변화 %p": float(c["change7_pp"])}
            for c in S.get("competitors", []) if c.get("bm_type") not in ("", None, "시즌 시작") and c.get("change7_pp") not in ("", None)]
    by = {}
    for x in rows:
        by.setdefault(x["상품 종류"], []).append(x["비추천 변화 %p"])
    return {"설명": "유료 상품이 나온 뒤 7일 동안 비추천 비율이 직전 14일보다 몇 %p 달라졌는지",
            "종류별 중앙값 %p": {k: round(median(v), 1) for k, v in by.items()}, "종류별 사례 수": {k: len(v) for k, v in by.items()},
            "우리 게임 사례": [x for x in rows if x["게임"] == "우리 게임"]}


def t_looter(B, D):
    """대시보드 '루터 슈터 경쟁작 비교'와 같은 재료: 같은 장르 안에서 우리 게임의 위치."""
    L = json.loads((DASH / "looter_games.json").read_text(encoding="utf-8"))
    G = [g for g in L.get("games", []) if (g.get("reviews") or 0) >= L.get("min_reviews", 1000)]
    us = next((g for g in G if str(g["id"]) == "2074920"), None)
    if not us:
        return {"참고": "우리 게임 수치가 없음"}
    rank = lambda k: 1 + sum(1 for g in G if (g.get(k) or 0) > (us.get(k) or 0))
    return {"설명": "Steam 루터 슈터 장르 비교", "기준 시각": L.get("built"), "비교 게임 수": len(G),
            "우리 게임": {"동접": us.get("ccu"), "긍정률 %": us.get("pos"), "동접 순위": rank("ccu"), "긍정률 순위": rank("pos")},
            "장르 중앙값": {"동접": (L.get("median") or {}).get("ccu"), "긍정률 %": (L.get("median") or {}).get("pos")}}


def t_live(B, D):
    L = D.get("live") or {}
    at = L.get("checked_at_kst")
    try:
        age = (datetime.now(KST) - datetime.fromisoformat(at.replace(" ", "T")).replace(tzinfo=KST)).total_seconds() / 60
    except (AttributeError, ValueError):
        age = None
    if age is None or age > 90:  # 오래된 확인 결과는 '지금 방송 중'이 아님
        return {"확인 시각": at, "참고": "최근 90분 안에 확인한 결과가 없어 지금 방송 수는 알 수 없음"}
    return {"확인 시각": at, "진행 중 방송 수": len(L.get("lives") or []),
            "방송": [{"제목": v.get("title"), "시청자": v.get("viewers")} for v in (L.get("lives") or [])[:5]]}


def t_play_notes(B, D):
    """플레이 노트 탭과 같은 파일. 직접 플레이하며 본 것이라 유저 전체 반응이 아니다."""
    P = json.loads((DASH / "play.json").read_text(encoding="utf-8"))["notes"]
    return {"설명": "직접 플레이하며 확인한 상점·패스·이벤트·성장·전투 화면. 유저 전체의 반응이 아님",
            "카드": [{"제목": x["t"], "관찰": x["saw"], "개선 여지": x.get("gap", ""), "적용 아이디어": x["me"]} for x in P]}


def t_shop(B, D):
    """대시보드 '판매 중인 유료 상품'과 같은 파일. 모르는 가격·종료일은 '확인 전'으로 알려 추측하지 않게 한다."""
    f = DASH / "shop.json"
    if not f.exists():
        return {"참고": "판매 상품 자료 없음"}
    S = shop_bm.on_sale(json.loads(f.read_text(encoding="utf-8")), today())
    base = lambda x: {"이름": x["name"], "시작": x["start"], "종료": x.get("end") or "확인 전"}  # noqa: E731
    return {"설명": "우리 게임에서 오늘 실제로 판매 중인 유료 상품. 가격 단위는 칼리버. 매출이나 구매자 수는 알 수 없음",
            "패스": [{**base(x), "가격": {t["name"]: t["price"] for t in x.get("tiers", [])} or "확인 전"} for x in S["passes"]],
            "한정 번들": [{**base(x), "가격": x.get("price") or "확인 전", "구성": x.get("contains", "")} for x in S["bundles"]],
            "구매 유도 이벤트": [{**base(x), "혜택": x.get("benefit", "")} for x in S["offers"]]}


def t_calendar(B, D):
    t = today()
    return {"다가오는 일정": [c for c in (B.get("warroom") or {}).get("calendar", []) if c.get("date", "") >= t][:8]}


DASH_TOOLS = ("bm_reaction", "looter")  # 대시보드 한 줄 분석의 근거. 매일 꼭 본다

TOOLS = {
    "ccu": (t_ccu, "동접 흐름: 월별 평균, 전월·작년 대비, 오늘 동접"),
    "reviews": (t_reviews, "최근 7일 Steam 리뷰: 비추천 비율, 그 전과 비교, 리뷰 원문 예시"),
    "patch_notes": (t_patch_notes, "최근 패치·업데이트 공지 원문"),
    "patch_effects": (t_patch_effects, "과거 패치에서 변경 종류별로 7일 비추천이 얼마나 달라졌는지"),
    "paid": (t_paid, "유료 상품(패스·번들·콜라보)이 나온 달 동접 변화"),
    "rivals": (t_rivals, "비슷한 게임들과 최근 30일 동접 비교"),
    "bm_reaction": (t_bm_reaction, "유료 상품 종류별로 출시 뒤 7일 비추천이 얼마나 달라졌는지 (비교 게임 포함)"),
    "looter": (t_looter, "같은 장르(루터 슈터) 안에서 우리 게임의 동접·긍정률 순위"),
    "live": (t_live, "지금 진행 중인 유튜브 방송"),
    "play_notes": (t_play_notes, "직접 플레이 기록: 상점·패스·이벤트·성장·전투 화면에서 본 것과 개선 여지, 적용 아이디어"),
    "shop": (t_shop, "지금 판매 중인 패스·한정 번들의 가격과 종료일, 구매 유도 이벤트"),
    "calendar": (t_calendar, "다가오는 패치·판매·휴일 일정"),
}


# ---------- 제미나이 호출 (scripts/gemini.py: 재시도·모델 교체 포함)
def ask(prompt, key=None):
    return gemini.ask_json(prompt)


RULES = """규칙:
- 한국어 업무 보고서 문체. 본문은 짧은 '~합니다/~했습니다' 문장, 제목과 검토안은 명사형. 영어 약어·전문용어 대신 쉬운 말.
- 숫자는 아래 근거에 있는 숫자만 그대로 써요. 계산해서 새 숫자를 만들지 마요.
- 회사 이름, 사람 이름, 논문·외부 자료 이름은 쓰지 마요. 게임 이름도 '우리 게임'이라고 써요.
- 추천 여부는 리뷰 전체 평가입니다. 키워드 언급 증가를 불만 증가로 해석하지 마세요. 추천·비추천을 구분해 원문 맥락과 부정 표현을 살피세요. 발췌 예시를 전체 건수로 확대하지 마세요.
- 같이 일어난 일을 원인으로 단정하지 마세요. 무엇이 불확실한지, 무엇을 비교할지 구체적으로 쓰세요.
- 표본 수, 비교 대상 수, 분석 방법, 데이터 출처, 작성 시점은 쓰지 마요. 지표와 판단만 써요."""


def plan(key, ctx):
    cat = "\n".join(f"- {k}: {v[1]}" for k, v in TOOLS.items())
    p = f"""너는 게임 사업 PM을 돕는 AI 에이전트야. 목표는 다음 업데이트를 어떻게 할지 PM이 판단하도록 돕는 거야.
오늘 상황: {json.dumps(ctx, ensure_ascii=False)}
볼 수 있는 데이터 도구:
{cat}
오늘 판단에 꼭 필요한 도구를 3~6개 골라. JSON으로만 답해: {{"tools": ["이름", ...], "why": "한 문장"}}"""
    m, j = ask(p, key)
    picked = [t for t in j.get("tools", []) if t in TOOLS] or list(TOOLS)
    for must in ("reviews", "patch_effects", "calendar", "play_notes", "shop") + DASH_TOOLS:  # 리스크 판단과 대시보드 한 줄 분석의 최소 근거
        if must not in picked:
            picked.append(must)
    return m, picked, j.get("why", "")


def fixmsg(fix):
    if not fix:
        return ""
    if fix[0].startswith("근거 부족"):
        return "지난번 글의 검토 사항 중 근거가 약한 것이 있어: " + ", ".join(fix) + ". 같은 내용의 리뷰가 두 건 이상이거나 다른 지표가 뒷받침하는 항목으로 바꿔서 다시 써."
    if fix == ["형식 오류"]:
        return "지난번 글은 형식이나 길이가 맞지 않았어. 요약 60자 안팎, 리스크 제목 20자 안팎, 근거 text, 선정 이유 reason, 검토안 action을 각각 별도 항목으로 다시 써."
    return "지난번 글에서 근거에 없는 숫자가 나왔어: " + ", ".join(fix) + ". 이 숫자를 빼거나 근거의 숫자로 고쳐서 다시 써."


def write(key, ctx, evidence, fix=None):
    p = f"""너는 게임 사업 PM을 돕는 AI 에이전트야. 아래 근거만 보고 홈 화면 글을 써.
오늘 상황: {json.dumps(ctx, ensure_ascii=False)}
다음 패치가 아직 공지되지 않았으면, 방금 나온 운영 중 버전을 지켜볼 때의 위험과 다음 패치에서 챙길 점을 써.
근거(도구 결과): {json.dumps(evidence, ensure_ascii=False)}
{RULES}
{fixmsg(fix)}
사업 PM의 판단 기준에 따라 근거가 있는 검토 사항을 1~3개만 고르고 우선순위순으로 배열하세요.
- 사업 영향도: 구매 결정이나 반복 플레이에 어떤 영향을 줄 수 있는지.
- 이슈 지속성: 패치 후 7일·14일 변화가 이어지는지. 관측하지 않은 기간은 판단하지 마세요.
- 재발 가능성: 과거 유사한 상품이나 패치에서 같은 문제가 있었는지.
- 대응 시급성: 지금 조정하지 않으면 출시 후 변경이 어려운지.
각 reason에는 근거가 있는 기준을 적용해 왜 이 순서로 검토하는지 쉬운 한 문장으로 설명하세요. 최빈 불만과 1순위가 다르면 차이를 설명하세요. 근거와 검토안을 반복하지 마세요.
리뷰 한 건에만 나온 의견은 검토 사항으로 고르지 마세요. reviews를 근거로 쓰면 같은 내용의 리뷰 번호를 두 개 이상 review_ids에 적으세요.
play_notes에 같은 문제를 다룬 카드가 있으면 그 관찰과 적용 아이디어를 text나 action에 반영하고 카드 제목을 play에 그대로 적으세요. 관련 카드가 없으면 비워 두세요. play_notes만으로 고른 항목은 쓰지 말고, 유저 전체의 반응처럼 쓰지 마세요.
유료 상품을 다룰 때는 shop에 있는 지금 판매 중인 상품의 이름·가격·종료일을 근거로 쓰세요. 이미 판매 중인 상품을 앞으로 나올 상품처럼 가정하지 말고, 종료 전에 할 수 있는 조치와 다음 상품에 반영할 조치를 구분하세요. shop은 판매 목록일 뿐이니 유저 반응이나 매출의 근거로 쓰지 마세요.
다음 상품의 일정이 미정이면 판매나 출시를 가정으로 명시하고, 그 가정이 틀릴 때 먼저 볼 다른 항목을 judgment에 적으세요.
현재 관찰과 과거 사례를 구분하고 과거 사례는 해당 버전이나 시점을 명시하세요. 표본이 적으면 전체 반응으로 일반화하지 마세요.
각 검토안은 실제로 할 수 있는 조치나 비교 대상을 쓰고 ‘확인 필요’는 쓰지 마세요. 예정된 일정이 없으면 날짜를 추측하지 마세요.
JSON으로만 답해:
{{"summary": "핵심 지표 변화와 먼저 볼 이슈 한 문장 (60자 안팎)",
  "risks": [{{"title": "검토 대상과 위험을 담은 명사형 소제목 (20자 안팎)", "text": "관찰한 사실과 근거 한 문장", "reason": "우선순위 선정 이유 한 문장 (50자 안팎)", "action": "실행 가능한 검토안 (40자 안팎)", "basis": ["근거로 쓴 도구 이름"], "review_ids": [리뷰 번호], "play": ["관련 플레이 노트 카드 제목, 많아야 2개"]}}],
  "judgment": "최우선 대응과 우선순위를 바꿀 조건을 두 문장 이내로 제안",
  "level": "낮음|주의|높음",
  "level_reason": "위험도 이유 한 문장",
  "dash": "대시보드 한 줄 분석. {', '.join(DASH_TOOLS)} 근거만 보고, 유료 상품 반응이나 장르 안 위치에서 오늘 볼 점 한 문장 (70자 안팎, 근거 숫자 1~2개)"}}"""
    return ask(p, key)


def numbers(text):
    return {n.replace(",", "") for n in re.findall(r"\d[\d,]*(?:\.\d+)?", text)}


def check(out, evidence, ctx):
    have = numbers(json.dumps([evidence, ctx], ensure_ascii=False))
    have |= {str(i) for i in range(0, 11)}  # '3개', '7일' 같은 작은 수는 허용
    if not isinstance(out, dict):
        return False, []
    risks = out.get("risks")
    if not isinstance(risks, list) or not 1 <= len(risks) <= 3:
        return False, []
    def valid(obj, key, limit):
        v = obj.get(key)
        return isinstance(v, str) and bool(v.strip()) and len(v) <= limit

    if not (valid(out, "summary", 90) and valid(out, "judgment", 220)
            and isinstance(out.get("level_reason", ""), str)
            and out.get("level") in ("낮음", "주의", "높음")):
        return False, []
    fields = {"title": 30, "text": 160, "reason": 100, "action": 80}
    if not all(isinstance(r, dict) and all(valid(r, k, limit) for k, limit in fields.items())
               for r in risks):
        return False, []
    ok = len({r["title"].strip() for r in risks}) == len(risks) and all(
        not re.search(r"(?:는지|인지|[?？])$", r["title"].strip())
        and r["reason"].strip() not in {r[k].strip() for k in ("title", "text", "action")}
        for r in risks)
    text = " ".join([out["summary"], out["judgment"], out.get("level_reason", "")] +
                    [r[k] for r in risks for k in fields])
    bad = sorted(n for n in numbers(text) if n not in have and
                 not ("." in n and n.rstrip("0").rstrip(".") in have))
    return ok, bad


def weak(out, evidence):
    """근거가 약한 검토 사항의 제목: 근거 도구가 없거나, 리뷰가 두 건 미만이거나, 플레이 노트뿐인 것."""
    ids = {x.get("번호") for k in ("비추천 리뷰 예시", "추천 리뷰 예시") for x in (evidence.get("reviews") or {}).get(k, [])}
    as_list = lambda v: v if isinstance(v, list) else []  # noqa: E731
    bad = []
    for r in out["risks"]:
        # 판매 목록은 반응 근거가 아니라서 혼자서는 근거로 치지 않는다
        basis = {b for b in as_list(r.get("basis")) if isinstance(b, str) and b in evidence}
        cited = {i for i in as_list(r.get("review_ids")) if isinstance(i, int) and i in ids}
        if not basis - {"play_notes", "shop"} or ("reviews" in basis and len(cited) < 2):
            bad.append(f"근거 부족: {r['title']}")
    return bad


def published(risks, evidence):
    """화면에 내보낼 칸만 남긴다. 플레이 노트는 실제로 있는 카드 제목만 최대 2개."""
    titles = {c["제목"] for c in (evidence.get("play_notes") or {}).get("카드", [])}
    out = []
    for r in risks[:3]:
        play = r.get("play") if isinstance(r.get("play"), list) else []
        play = list(dict.fromkeys(t for t in play if isinstance(t, str) and t in titles))[:2]
        out.append({**{k: r[k] for k in ("title", "text", "reason", "action")}, "play": play})
    return out


def check_dash(text, evidence):
    """대시보드 한 줄은 대시보드 근거에 있는 숫자만 쓴다. 맞지 않으면 None (홈 글은 그대로 나간다)."""
    text = " ".join(str(text or "").split())
    have = numbers(json.dumps({k: evidence.get(k) for k in DASH_TOOLS}, ensure_ascii=False)) | {str(i) for i in range(0, 11)}
    return text if 0 < len(text) <= 110 and numbers(text) <= have else None


def main():
    key = os.environ.get("GEMINI_API_KEY")
    if not key:
        print("GEMINI_API_KEY 없음: 에이전트 건너뜀")
        return 0
    B, D = blocks()
    cur, nxt = patch_versions(B)
    prev = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    basis = basis_of(B)
    if not os.environ.get("AGENT_FORCE") and prev.get("date") == today() and prev.get("version") == cur \
            and prev.get("status") == "ok" and prev.get("basis", basis) == basis and "dash" in prev:
        print("오늘 이미 썼음: 건너뜀")
        return 0
    tried = prev.get("tried_at")
    t = prev.get("tries") or {}
    tries = t.get("n", 0) if t.get("date") == today() and t.get("basis") == basis else 0
    if not os.environ.get("AGENT_FORCE") and tries >= MAX_TRIES:
        print(f"오늘 {tries}번 실패했음: 더 시도하지 않음")
        return 0
    if not os.environ.get("AGENT_FORCE") and prev.get("status") == "failed" and tried and \
            datetime.now(KST) - datetime.strptime(tried, "%Y-%m-%d %H:%M").replace(tzinfo=KST) < timedelta(hours=2):
        print("2시간 안에 실패했음: 한도 아끼려고 건너뜀")
        return 0
    ctx = {"오늘": today(), "운영 중 버전": cur, "다음 패치": nxt or "아직 공지 없음"}
    # 시도하기 전에 먼저 적어 둔다. 작업이 도중에 끊겨도 횟수에 들어간다
    prev.update({"status": "failed", "error": "끝나지 않음", "tries": {"date": today(), "basis": basis, "n": tries + 1},
                 "tried_at": datetime.now(KST).strftime("%Y-%m-%d %H:%M")})
    OUT.write_text(json.dumps(prev, ensure_ascii=False, indent=1), encoding="utf-8")
    log = []
    gemini.DEADLINE = time.monotonic() + BUDGET
    try:
        model, picked, why = plan(key, ctx)
        log.append({"step": "계획", "tools": picked, "why": why})
        evidence = {}
        for t in picked:
            try:
                evidence[t] = TOOLS[t][0](B, D)
            except Exception as e:  # 도구 하나가 실패해도 나머지로 진행
                evidence[t] = {"오류": str(e)[:200]}
        log.append({"step": "조사", "tools": list(evidence)})
        model, out = write(key, ctx, evidence)
        ok, bad = check(out, evidence, ctx)
        if ok and not bad:
            bad = weak(out, evidence)
        if bad or not ok:
            log.append({"step": "검증", "result": "다시 씀", "bad_numbers": bad})
            model, out = write(key, ctx, evidence, fix=bad or ["형식 오류"])
            ok, bad = check(out, evidence, ctx)
            if ok and not bad:
                bad = weak(out, evidence)
        log.append({"step": "검증", "result": "통과" if ok and not bad else "실패", "bad_numbers": bad})
        if not ok or bad:
            raise RuntimeError("검증 실패: 이전 글 유지")
    except Exception as e:
        print("에이전트 실패:", e)
        prev.update({"status": "failed", "error": str(e)[:300], "tried_at": datetime.now(KST).strftime("%Y-%m-%d %H:%M")})
        OUT.write_text(json.dumps(prev, ensure_ascii=False, indent=1), encoding="utf-8")
        return 0  # 수집·대시보드 작업은 멈추지 않음

    new_dash = check_dash(out.get("dash"), evidence)
    dash = new_dash or prev.get("dash")  # 검증을 못 넘으면 지난 한 줄을 날짜와 함께 그대로 둔다
    res = {"status": "ok", "date": today(), "at": datetime.now(KST).strftime("%Y-%m-%d %H:%M"), "model": model,
           "version": cur, "next": nxt, "summary": out["summary"], "risks": published(out["risks"], evidence), "judgment": out["judgment"],
           "level": out["level"], "level_reason": out.get("level_reason", ""), "steps": log,
           "dash": dash, "dash_at": today() if dash == new_dash and dash else prev.get("dash_at"),
           "alerted": prev.get("alerted", []), "basis": basis}
    target = nxt or cur
    if res["level"] == "높음" and target not in res["alerted"]:
        sys.path.insert(0, str(ROOT / "scripts"))
        from discord import send
        msg = "\n".join([f"**[사업 PM AI 에이전트] {target} 리스크 높음**", res["level_reason"], ""] +
                        [f"- {r['title']}: {r['text']}" for r in res["risks"]] + ["", "판단: " + res["judgment"]])
        try:
            print("디스코드:", send(msg))
            res["alerted"].append(target)
        except Exception as e:
            print("디스코드 실패:", e)
    OUT.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    print("에이전트 완료:", res["level"], res["summary"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
