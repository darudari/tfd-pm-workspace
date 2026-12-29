"""주간 사업 리포트 에이전트: 동접·매출 신호·유저 반응을 모아 사업PM용 주간 요약을 쓴다.

사용법:  python scripts/weekly_pm_report.py            (USE_CLAUDE=1 + ANTHROPIC_API_KEY 면 Claude, 아니고 GEMINI_API_KEY 면 제미나이(무료)가 요약, 없으면 규칙 기반)
         python scripts/weekly_pm_report.py --dry-run  (지표만 계산해 출력, 저장·발송 안 함)

1) 지표 계산 (코드): 최근 7일 vs 직전 7일 동접(TFD·경쟁 5종, 하루 한 번 수집한 순간값),
   월 평균 동접 추이(외부 집계), 최근 업데이트·유료 상품, 업데이트 후 비추천 변화, Steam 주간 판매 순위, 지난 7일 공지 제목
2) 요약 (Claude): 위 숫자만 근거로 '한 줄 판단 / 핵심 숫자 / 원인 후보 / 다음 주 확인할 것'을 쓴다. 숫자를 지어내지 않게
   지표 JSON 밖의 숫자는 쓰지 말라고 지시하고, 결과에 나온 숫자가 JSON에 있는지 코드로 다시 검사한다.
3) 저장: reports/weekly/<날짜>.md, reports/weekly/latest.json
4) 발송(선택): SLACK_WEBHOOK_URL 이 있을 때만 Slack으로 보낸다. 디스코드로는 보내지 않는다.
"""

import argparse
import datetime as dt
import json
import os
import re
import sys
import urllib.request
from pathlib import Path
from statistics import mean

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from common import KST, claude_enabled, read_csv  # noqa: E402
import shop_bm  # noqa: E402

MODEL = os.environ.get("CLAUDE_MODEL", "claude-opus-5-5")
OUT = ROOT / "reports" / "weekly"
PAID_WORDS = re.compile(r"pass|bundle|sale|discount|collab|package|shop|store|패스|번들|할인|콜라보", re.I)

MIN_SLOTS = 4  # 두 주에 같이 있는 시간대가 이보다 적으면 변화율을 내지 않는다


def ccu_window(samples, appid, today):
    """3시간마다 모은 동접 -> 최근 7일·직전 7일 평균과 변화율.
    동접은 낮과 밤이 두 배 가까이 다르다. 두 주에 모두 있는 시간대(3시간 칸)끼리만 칸 평균을 내서 비교한다."""
    d = lambda k: (today - dt.timedelta(days=k)).isoformat()  # noqa: E731
    now, prev, days_now, days_prev = {}, {}, set(), set()
    for r in samples:
        if r["appid"] != str(appid) or not r.get("players"):
            continue
        day, clock = r["collected_at_kst"].split()
        if d(7) < day <= d(0):
            slots, days = now, days_now
        elif d(14) < day <= d(7):
            slots, days = prev, days_prev
        else:
            continue
        days.add(day)
        slots.setdefault(int(clock[:2]) // 3, []).append(int(r["players"]))
    out = {"days_now": len(days_now), "days_prev": len(days_prev)}
    same = now.keys() & prev.keys()
    if len(same) >= MIN_SLOTS:
        a, b = (mean(mean(x[k]) for k in same) for x in (now, prev))
        out.update({"avg_now": round(a), "avg_prev": round(b), "change_pct": round((a / b - 1) * 100, 1)})
    else:
        out.update({"avg_now": round(mean(map(mean, now.values()))) if now else None, "avg_prev": None})
    return out


def shop_summary(shop, today):
    """오늘 판매 중인 패스·한정 번들과 최근 7일에 새로 나온 것. 가격 단위는 칼리버."""
    S = shop_bm.on_sale(shop, today.isoformat())
    week = (today - dt.timedelta(days=7)).isoformat()
    row = lambda x: {"name": x["name"], "start": x["start"], "end": x.get("end")}  # noqa: E731
    return {"passes": [row(x) for x in S["passes"]], "bundle_count": len(S["bundles"]),
            "new_bundles_7d": [{**row(x), "price": x.get("price")} for x in S["bundles"] if x["start"] > week],
            "ends_next_7d": [row(x) for x in S["passes"] + S["bundles"]
                             if x.get("end") and x["end"] <= (today + dt.timedelta(days=7)).isoformat()]}


def metrics(today):
    m = {"date": today.isoformat()}
    samples = read_csv(ROOT / "data" / "steam" / "ccu_samples.csv")
    m["tfd_ccu_7d"] = ccu_window(samples, "2074920", today)
    rivals = {}
    for r in read_csv(ROOT / "config" / "rivals.csv"):
        rivals[r["name"]] = ccu_window(samples, r["appid"], today)
    m["rival_ccu_7d"] = rivals
    monthly = read_csv(ROOT / "data" / "external" / "tfd_ccu_monthly.csv")[-4:]
    m["tfd_ccu_monthly_recent"] = [{"month": r["month"], "avg": int(r["avg"])} for r in monthly]
    ups = read_csv(ROOT / "config" / "tfd_updates.csv")
    if ups:
        last = ups[-1]
        m["latest_update"] = {"version": last["version"], "date": last["date"],
                              "days_since": (today - dt.date.fromisoformat(last["date"])).days}
    hist = [r for r in read_csv(ROOT / "reports" / "tfd_history.csv") if r.get("change7_pp")]
    if hist:
        h = hist[-1]
        m["latest_measured_reaction"] = {"version": h["version"], "neg7_change_pp": float(h["change7_pp"]),
                                         "rank_vs_usual": int(h["rank7"]) if h.get("rank7") else None,
                                         "worst_top_pct": 100 - int(h["rank7"]) if h.get("rank7") else None}
    paid = read_csv(ROOT / "reports" / "paid_updates.csv")
    if paid:
        p = paid[-1]
        m["latest_paid_update"] = {"version": p["version"], "date": p["date"], "kind": p["kind"], "items": p["items"]}
    sf = ROOT / "docs" / "pm-dashboard" / "shop.json"
    if sf.exists():
        m["shop_on_sale"] = shop_summary(json.loads(sf.read_text(encoding="utf-8")), today)
    ts = read_csv(ROOT / "data" / "steam" / "topsellers.csv")
    if ts:
        wk = max(r["week_start"] for r in ts)
        m["steam_top_sellers"] = {"week_start": wk, "ranks": [
            {"country": r["country"], "game": r["game"], "rank": int(r["rank"]) if r["rank"] else "100위 밖"}
            for r in ts if r["week_start"] == wk]}
    else:
        m["steam_top_sellers"] = "아직 수집 전"
    news = []
    for path in sorted((ROOT / "data" / "steam" / "news").glob("*.json")):
        day = path.name[:10]
        if day > (today - dt.timedelta(days=7)).isoformat():
            t = json.loads(path.read_text(encoding="utf-8")).get("title", "")
            news.append({"date": day, "title": t, "paid_or_event": bool(PAID_WORDS.search(t))})
    m["news_last_7d"] = news
    rp = ROOT / "reports" / "patch_risk.json"
    if rp.exists():
        L = json.loads(rp.read_text(encoding="utf-8"))["latest"]
        m["next_patch_risk"] = {"version": L["version"], "level": L["level"], "predicted_neg7_pp": L["predicted_pp"],
                                "risk_signals": [r["feature"] for r in L["reasons"] if r["effect_pp"] > 0]}
    return m


SYSTEM = """당신은 라이브 서비스 게임 '퍼스트 디센던트'(TFD)의 사업PM을 돕는 분석가입니다.
주어진 지표 JSON만 근거로, 바쁜 사업PM이 30초 안에 읽을 주간 리포트를 한국어로 씁니다.
규칙:
- JSON에 없는 숫자는 절대 쓰지 않습니다. 계산이 필요하면 JSON의 숫자를 그대로 인용합니다.
- 숫자를 그냥 나열하지 말고 '그래서 좋은지 나쁜지'를 같은 줄에 씁니다. 숫자에는 단위(명, 위, %p)를 붙입니다.
- 버전 번호만 쓰지 말고 무슨 업데이트인지(예: 할로윈 패스) 함께 씁니다.
- 데이터가 모자라면(예: days_now가 7보다 작음) 그렇다고 짧게 적습니다.
- rank_vs_usual은 순위가 아니라 백분위이니 '위'로 쓰지 않습니다. '역대 업데이트 중 나쁜 쪽 상위 (worst_top_pct)%'로 씁니다.
- 데이터에 없는 효과(예: 유료화 효과 약화)나 원인은 단정하지 않습니다.
- shop_on_sale이 있으면 판매 중인 패스 이름과 기간, 한정 번들 수를 '지금 상황'에 한 줄, new_bundles_7d가 있으면 '이번 주 있었던 일'에 한 줄 씁니다. 판매 목록일 뿐이니 매출이나 반응으로 해석하지 않습니다.
- 동접(동시 접속자)이 주인공이고, 유저 반응(비추천)은 선행지표로만 씁니다.
- 아래 형식만 출력합니다. 각 줄은 짧게, 전체 14줄 이내. 영어 약어(CCU, pp)는 쓰지 않습니다.

**한 줄 요약**: ...(결론 먼저, 1문장)
**지금 상황**
- ...(동접 추이, 경쟁작 대비 규모, 판매 순위 / 최대 4개)
**이번 주 있었던 일**
- ...(최대 3개)
**유저 반응 (선행지표)**
- ...(1개)
**다음 주 확인할 것**
- ...(최대 2개)"""


def claude_summary(m):
    import anthropic
    client = anthropic.Anthropic()
    kwargs = dict(model=MODEL, max_tokens=4000, system=SYSTEM, output_config={"effort": "medium"},
                  messages=[{"role": "user", "content": "<metrics>\n" + json.dumps(m, ensure_ascii=False, indent=1)
                             + "\n</metrics>\n이번 주 리포트를 써 주세요."}])
    try:
        resp = client.beta.messages.create(betas=["server-side-fallback-2026-07-01"], fallbacks="default", **kwargs)
    except anthropic.BadRequestError:
        resp = client.messages.create(**kwargs)
    if resp.stop_reason == "refusal":
        raise RuntimeError("모델이 응답을 거절했습니다")
    return "".join(b.text for b in resp.content if b.type == "text").strip()


def _md(iso):
    d = dt.date.fromisoformat(iso)
    return f"{d.month}/{d.day}"


KO_TITLES = [
    (r"patch\s+([\d.]+\w*)\s+schedule", r"\1 패치 예정"),
    (r"update\s+([\d.]+\w*)", r"\1 업데이트"),
    (r"hotfix\s+([\d.]+\w*)", r"\1 핫픽스"),
    (r"^(.+?)\s+out now", r"신규 콘텐츠 '\1' 공개"),
    (r"event info", "인게임 이벤트 안내"),
    (r"developer live stream", "개발자 라이브 방송 요약"),
    (r"season\s+(\d+)", r"시즌 \1 소식"),
]


def ko_title(t):
    """Steam 공지 영어 제목 -> 짧은 한글. 규칙에 없으면 원문 그대로."""
    for pat, rep in KO_TITLES:
        mm = re.search(pat, t, re.I)
        if mm:
            return mm.expand(rep) if "\\" in rep else rep
    return t


def rule_summary(m):
    """API 키가 없을 때 쓰는 규칙 기반 요약. 결론 먼저, 숫자마다 의미를 붙인다."""
    c = m["tfd_ccu_7d"]
    mon = m["tfd_ccu_monthly_recent"]
    lines = []

    # 한 줄 요약: 판정(주의/관망/양호) + 근거 한 문장
    if "change_pct" in c:
        pct, basis = c["change_pct"], f"최근 7일 동접이 지난주보다 {abs(c['change_pct'])}% {'줄었' if c['change_pct'] < 0 else '늘었'}어요 ({c['avg_prev']:,}명 → {c['avg_now']:,}명)"
        falling = pct < 0
    elif len(mon) >= 2:
        pct = round((mon[-1]["avg"] / mon[-2]["avg"] - 1) * 100, 1)
        streak = 0
        for i in range(len(mon) - 1, 0, -1):
            if mon[i]["avg"] < mon[i - 1]["avg"]:
                streak += 1
            else:
                break
        falling = pct < 0
        run = f"{streak}달 연속 " if streak >= 2 else ""
        basis = (f"동접이 {run}{'줄고' if falling else '늘고'} 있어요 "
                 f"({mon[-1]['month'][5:].lstrip('0')}월 평균 {mon[-1]['avg']:,}명, 전월 대비 {pct:+}%)")
    else:
        pct, falling, basis = 0, False, "판단할 동접 데이터가 아직 부족해요"
    r0 = m.get("latest_measured_reaction") or {}
    bad_reaction = (r0.get("rank_vs_usual") or 0) >= 90
    if falling and (pct <= -3 or bad_reaction):
        verdict = "🔴 주의"
    elif falling or bad_reaction:
        verdict = "🟡 지켜보기"
    else:
        verdict = "🟢 양호"
    lines.append(f"**한 줄 요약**: {verdict} · {basis}")

    # 지금 상황
    lines.append("**지금 상황**")
    if len(mon) >= 2:
        peak = max(mon, key=lambda x: x["avg"])
        down = all(mon[i]["avg"] >= mon[i + 1]["avg"] for i in range(mon.index(peak), len(mon) - 1))
        tail = f" · {peak['month'][5:].lstrip('0')}월 {peak['avg']:,}명 이후 계속 하락" if down and peak is not mon[-1] else ""
        lines.append(f"- 월 평균 동접: {mon[-1]['month'][5:].lstrip('0')}월 {mon[-1]['avg']:,}명 "
                     f"(전월 {mon[-2]['avg']:,}명){tail}")
    riv = {k: v["avg_now"] for k, v in m.get("rival_ccu_7d", {}).items() if v.get("avg_now")}
    if riv and c.get("avg_now"):
        near = min(riv, key=lambda k: abs(riv[k] - c["avg_now"]))
        above = sorted((k for k in riv if riv[k] > c["avg_now"]), key=lambda k: -riv[k])
        top = ", ".join(f"{k} {riv[k]:,}명" for k in above[:3])
        lines.append(f"- 경쟁작 대비: {near}와 비슷한 규모 (위로는 {top})" if top
                     else f"- 경쟁작 대비: {near}와 비슷한 규모")
    ts = m.get("steam_top_sellers")
    if isinstance(ts, dict):
        mine = [r for r in ts["ranks"] if r["game"] == "TFD"]
        best = min((r for r in ts["ranks"] if isinstance(r["rank"], int)), key=lambda r: r["rank"], default=None)
        if mine:
            where = " · ".join(f"{ {'US': '미국', 'KR': '한국'}.get(r['country'], r['country'])} {r['rank'] if isinstance(r['rank'], str) else str(r['rank']) + '위'}" for r in mine)
            extra = f" (참고: {best['game']} {best['rank']}위)" if best else ""
            lines.append(f"- Steam 주간 판매 순위({_md(ts['week_start'])} 주): TFD {where}{extra}")

    shop = m.get("shop_on_sale") or {}
    if shop.get("passes") or shop.get("bundle_count"):
        ps = [f"{p['name']}({_md(p['start'])}~{_md(p['end']) if p.get('end') else ''})" for p in shop["passes"]]
        bs = [f"한정 번들 {shop['bundle_count']}종"] if shop["bundle_count"] else []
        lines.append(f"- 판매 중인 유료 상품: {', '.join(ps + bs)}")

    # 이번 주 있었던 일
    news = m.get("news_last_7d") or []
    pri = lambda n: 0 if re.search(r"update|hotfix|out now|season|pass|업데이트|시즌|패스", n["title"], re.I) else 1  # noqa: E731
    keep = sorted((n for n in news if not re.search(r"crackdown|abusive|schedule|제재|예정", n["title"], re.I)),
                  key=lambda n: (pri(n), n["date"]))[:3]
    keep.sort(key=lambda n: n["date"])
    fresh = shop.get("new_bundles_7d") or []
    if keep or fresh:
        lines.append("**이번 주 있었던 일**")
        for day in sorted({x["start"] for x in fresh}):
            xs = [x for x in fresh if x["start"] == day]
            cost = [x["price"] for x in xs if x.get("price")]
            span = f" ({min(cost):,}~{max(cost):,}칼리버)" if len(cost) > 1 else f" ({cost[0]:,}칼리버)" if cost else ""
            more = f" 등 {len(xs)}종" if len(xs) > 1 else ""
            lines.append(f"- {_md(day)} {max(xs, key=lambda x: x.get('price') or 0)['name']}{more} 판매 시작{span}")
        for n in keep:
            mark = " (유료/이벤트)" if n.get("paid_or_event") else ""
            lines.append(f"- {_md(n['date'])} {ko_title(n['title'])}{mark}")

    # 유저 반응
    r = m.get("latest_measured_reaction")
    if r:
        lp = m.get("latest_paid_update")
        what = f" {lp['items']}" if lp and lp["version"] == r["version"] else ""
        rank = r.get("rank_vs_usual")
        sev = f" · 역대 업데이트 중 나쁜 쪽 상위 {100 - rank}%" if rank and rank >= 50 else ""
        word = "늘었" if r["neg7_change_pp"] > 0 else "줄었"
        lines.append("**유저 반응 (선행지표)**")
        lines.append(f"- 가장 최근 측정한 {r['version']}{what} 업데이트 후 7일간 Steam 비추천 비율이 "
                     f"{abs(r['neg7_change_pp'])}%p {word}어요{sev}")
    pr = m.get("next_patch_risk")
    if pr:
        sig = ", ".join(pr["risk_signals"]) or "위험 신호 없음"
        lines.append(f"- 최근 패치 {pr['version']} 위험도 예측: {pr['level']} ({sig})")

    # 다음 주
    lines.append("**다음 주 확인할 것**")
    nxt = [n for n in news if re.search(r"schedule|예정", n["title"], re.I)]
    lu = m.get("latest_update")
    if nxt:
        lines.append(f"- {ko_title(nxt[-1]['title']).replace(' 예정', '')} 이후 동접·비추천 변화")
    elif lu:
        lines.append(f"- {lu['version']} 업데이트({_md(lu['date'])}) 이후 동접 변화")
    if shop.get("ends_next_7d"):
        e = shop["ends_next_7d"]
        lines.append(f"- {e[0]['name']}{f' 등 {len(e)}종' if len(e) > 1 else ''} 판매 종료({_md(min(x['end'] for x in e))}) 전후 동접 변화")
    if "change_pct" not in c:
        lines.append("- 동접 데이터가 1주일 넘게 쌓이면 지난주 대비 증감이 자동으로 들어가요")
    return "\n".join(lines)


def numbers_ok(text, m):
    """요약에 나온 숫자가 지표 JSON에 있는지 본다(쉼표·부호·% 제거). 없는 숫자 목록을 돌려준다."""
    blob = json.dumps(m, ensure_ascii=False)
    have = set(re.findall(r"\d+(?:\.\d+)?", blob.replace(",", "")))
    have |= {str(int(float(x))) for x in list(have)} | {str(i) for i in range(0, 15)}
    said = re.findall(r"\d+(?:\.\d+)?", text.replace(",", ""))
    return sorted({x for x in said if x not in have})


def to_mrkdwn(text):
    """Markdown -> Slack mrkdwn: '# 제목' -> *제목*, **굵게** -> *굵게*, '- ' -> '• '."""
    out = []
    for line in text.splitlines():
        h = re.match(r"^#{1,6}\s+(.*)$", line)
        if h:
            line = f"*{h.group(1).strip()}*"
        else:
            line = re.sub(r"\*\*(.+?)\*\*", r"*\1*", line)
            line = re.sub(r"^(\s*)[-*]\s+", r"\1• ", line)
        out.append(line)
    return "\n".join(out)


def slack(text):
    url = os.environ.get("SLACK_WEBHOOK_URL")
    if not url:
        return "건너뜀(SLACK_WEBHOOK_URL 없음)"
    body = json.dumps({"text": to_mrkdwn(text), "mrkdwn": True}).encode()
    req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return f"보냄({r.status})"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    today = dt.datetime.now(KST).date()
    m = metrics(today)
    if a.dry_run:
        print(json.dumps(m, ensure_ascii=False, indent=1))
        return
    engine, text = "규칙 기반", None
    if claude_enabled():  # USE_CLAUDE=1 로 직접 켰을 때만 (키만 있으면 꺼짐)
        try:
            text, engine = claude_summary(m), MODEL
        except Exception as e:
            print(f"Claude 요약 실패, 규칙 기반으로 대체: {e}")
    else:
        import gemini
        if gemini.available():  # 무료 등급
            try:
                engine, text = gemini.ask_text("<metrics>\n" + json.dumps(m, ensure_ascii=False, indent=1)
                                               + "\n</metrics>\n이번 주 리포트를 써 주세요.", system=SYSTEM)
            except Exception as e:
                print(f"제미나이 요약 실패, 규칙 기반으로 대체: {e}")
    if text is None:
        text = rule_summary(m)
    unknown = numbers_ok(text, m)
    if unknown and engine != "규칙 기반":
        print(f"근거 없는 숫자 {unknown}: 규칙 기반으로 대체")
        text, engine = rule_summary(m), "규칙 기반(검사 실패로 대체)"
    head = f"# TFD 주간 사업 리포트 · {today.isoformat()}\n\n"
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"{today.isoformat()}.md").write_text(head + text + f"\n\n_요약: {engine}_\n", encoding="utf-8")
    print(head + text)
    if os.environ.get("SLACK_WEBHOOK_URL"):
        try:
            print("Slack:", slack(head + text))
        except Exception as e:
            print("Slack 실패:", type(e).__name__)
    (OUT / "latest.json").write_text(json.dumps({"date": today.isoformat(), "engine": engine, "text": text,
                                                  "sent_at": dt.datetime.now(KST).strftime("%Y-%m-%d %H:%M"),
                                                  "metrics": m}, ensure_ascii=False, indent=1),
                                     encoding="utf-8")


if __name__ == "__main__":
    main()
