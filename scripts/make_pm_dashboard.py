"""사업PM 대시보드(docs/pm-dashboard/index.html)의 내장 데이터(biz-data)를 최신 파일로 다시 채운다.

사용법:  python scripts/make_pm_dashboard.py   (weekly_report.yml 이 주간 리포트 뒤에 실행)
입력: data/external/*.csv, scripts/warroom.py(작전방 예시·사례), reports/paid_updates.csv, reports/tfd_history.csv, reports/weekly/latest.json, reports/patch_risk.json,
      config/semantic.json(시맨틱 사전), reports/qa_monitor.json(모니터링)
화면 코드는 docs/pm-dashboard/biz.js, 스타일은 biz.css (원본 대시보드 style.css 위에 얹음). 표준 라이브러리만 사용.
"""

import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from common import read_csv  # noqa: E402
from pm_tools import SEASON_STARTS, season_anchor  # noqa: E402  (유지율 시작월 규칙을 챗봇과 같게)

EXT = ROOT / "data" / "external"
SEASONS = {"1.1.0", "1.3.0", "1.4.0"}


def build():
    rk = json.loads((ROOT / "reports" / "patch_risk.json").read_text(encoding="utf-8"))
    b = rk["backtest"]
    wk = json.loads((ROOT / "reports" / "weekly" / "latest.json").read_text(encoding="utf-8"))
    return {
        "ccu": [[r["month"], int(r["avg"]), int(r["peak"]), r["source"]] for r in read_csv(EXT / "tfd_ccu_monthly.csv")],
        "rivals": [[r["game"], r["month"], int(r["avg"])] for r in read_csv(EXT / "rival_ccu_monthly.csv")],
        # [이름, 시작일, 시작월] 시작월 = 시즌인 날이 절반 이상인 첫 달 (월 후반 시작이면 다음 달)
        "seasons": [[n.split(" (")[0], d, season_anchor(d)] for n, d in SEASON_STARTS],
        "last30": {r["game"]: int(r["avg30"]) for r in read_csv(EXT / "rival_ccu_last30.csv")},
        "paid": [[r["version"], r["date"], r["kind"], r["items"], int(r["ccu_change_pct"]) if r["ccu_change_pct"] else None]
                 for r in read_csv(ROOT / "reports" / "paid_updates.csv")],
        "season_neg": [[r["version"], float(r["change7_pp"])] for r in read_csv(ROOT / "reports" / "tfd_history.csv")
                       if r["version"] in SEASONS and r["change7_pp"]],
        "risk": {"latest": rk["latest"], "effects": rk["model"]["effects"],
                 "back": {k: b[k] for k in ("n", "flag_n", "flag_worse_pct", "low_n", "low_worse_pct", "corr")}},
        "ops": {"last": {k: wk.get(k) for k in ("date", "engine", "sent_at")},
                "history": [{"date": p.stem, "text": p.read_text(encoding="utf-8")}
                            for p in sorted((ROOT / "reports" / "weekly").glob("20*.md"), reverse=True)[:8]]},
        "react": [[r["version"], r["date"], float(r["change7_pp"]), int(r["rank7"])]
                  for r in read_csv(ROOT / "reports" / "tfd_history.csv") if r["change7_pp"] and r["rank7"]],
        "weekly": wk["text"], "weekly_date": wk["date"], "weekly_engine": wk["engine"],
        "warroom": warroom_data(),
        "ai": ai_data(),
        "lbx": lb_extra(),
    }


def lb_extra():
    """업데이트 VOC 인기 계승자 옆: 넥슨 추천 빌드(최신 날짜)와 캐릭터별 솔로 랭킹 요약. 유저 이름은 넣지 않는다."""
    meta = ROOT / "data" / "meta" / "ko"
    load = lambda n: json.loads((meta / n).read_text(encoding="utf-8"))
    dn = {x["descendant_id"]: x["descendant_name"] for x in load("descendant.json")}
    mn = {x["module_id"]: x["module_name"] for x in load("module.json")}
    wn = {x["weapon_id"]: x["weapon_name"] for x in load("weapon.json")}
    vn = {x["void_battle_id"]: x["void_battle_name"] for x in load("void-battle.json")}
    out = {"reco": None, "solo": None}
    rf = sorted((ROOT / "data" / "recommendation").glob("20*.json"))
    if rf:
        rows = [r for r in json.loads(rf[-1].read_text(encoding="utf-8")) if r["descendant_modules"]]
        if rows:
            from collections import Counter
            sets = Counter(tuple(r["descendant_modules"]) for r in rows)
            top, n = sets.most_common(1)[0]
            out["reco"] = {"date": rf[-1].stem, "days": len(rf), "descendant": dn.get(rows[0]["descendant_id"], rows[0]["descendant_id"]),
                           "battle": vn.get(rows[0]["void_battle_id"], rows[0]["void_battle_id"]),
                           "modules": [mn.get(m, m) for m in top], "same": n, "weapons": [wn.get(r["weapon_id"], r["weapon_id"]) for r in rows]}
    lf = sorted((ROOT / "data" / "leaderboard").glob("20*.json"))
    if lf:
        d = json.loads(lf[-1].read_text(encoding="utf-8"))
        sec = lambda t: round(sum(float(x) * m for x, m in zip(t.split(":"), (3600, 60, 1))), 1)
        solo = {}
        for mode, name in (("void-intercept-battle_Solo", "보이드 요격전"), ("void-erosion-purge-challenge_Solo", "침식 정화")):
            rows = []
            for k, v in d.items():
                if not k.startswith(mode + "_"):
                    continue
                L = v.get("leaderboard") or []
                if not L:
                    continue
                rows.append({"name": dn.get(k.rsplit("_", 1)[1], k.rsplit("_", 1)[1]), "n": len(L), "best": sec(L[0]["score"]),
                             "mr": round(sum(m["mastery_rank_level"] for x in L for m in x["member"]) / len(L), 1)})
            solo[name] = sorted(rows, key=lambda r: r["best"])
        out["solo"] = {"date": lf[-1].stem, "modes": solo}
    return out


def plan_data():
    """기획 도우미(예상 효과 범위·QA 체크리스트)와 과금 반응: 대시보드 JS가 파이썬과 같은 규칙·문구를 쓰도록 그대로 넣는다."""
    import planning as PL
    import warroom as W
    return {"kind_qa": PL.KIND_QA, "target_qa": PL.TARGET_QA, "backtest": PL.effect_backtest()["summary"],
            "voice": PL.monetization_voice()["rows"], "rev_est": PL.revenue_estimate(), "label": W.LABEL, "required": W.REQUIRED}


def ai_data():
    """AI 서치 구조용: 시맨틱 사전·라우팅 평가·모니터링 요약 + 새 도구의 결과(대시보드 질문 창이 그대로 조회)."""
    import pm_tools as P
    qa = ROOT / "reports" / "qa_monitor.json"
    return {"sem": json.loads((ROOT / "config" / "semantic.json").read_text(encoding="utf-8")),
            "daily": P.ccu_daily()["rows"],
            "steam_daily": [{"date": r["date"], "players": int(r["current_players"]), "total": int(r["total_reviews"]),
                             "pos": int(r["total_positive"]), "neg": int(r["total_negative"]), "desc": r["review_score_desc"]}
                            for r in read_csv(ROOT / "data" / "steam" / "daily_summary.csv")],
            "rupd": P.rival_updates(days=90)["rows"],
            "timing": P.update_timing(),
            "rev": P.revenue_signals(),
            "plan": plan_data(),
            "qa": json.loads(qa.read_text(encoding="utf-8")) if qa.exists() else None}


def warroom_data():
    """작전방 탭: 엔진이 만든 예시 대화 + 사례 도서관(바로 물어보기 도구용)."""
    import warroom as W
    import warroom_agents as A
    cases = W.build_cases()
    return {"ops": A.pack(), "as_of": W.as_of(), "calendar": W.calendar(), "bm": W.bm_now(),
            "kind_median": W.kind_medians(cases),
            "cases": [{k: c.get(k) for k in ("id", "date", "kind", "title", "target", "features", "ccu_change_pct",
                                              "neg7_pp", "result", "lessons", "origin")} for c in cases]}


def sync_original(html):
    """유저 반응·경쟁작·원본 데이터 탭은 원본 대시보드(docs/dashboard, make_dashboard.py)의 데이터를 그대로 쓴다.
    dash-data·reviews.json·summary.json을 최신으로 맞춘다 (화면 코드 app.js는 건드리지 않음)."""
    import shutil
    src = ROOT / "docs" / "dashboard"
    if not (src / "index.html").exists():
        return html
    m = re.search(r'<script id="dash-data" type="application/json">(.*?)</script>', (src / "index.html").read_text(encoding="utf-8"), re.S)
    if m:
        html = re.sub(r'(<script id="dash-data" type="application/json">).*?(</script>)',
                      lambda x: x.group(1) + m.group(1) + x.group(2), html, count=1, flags=re.S)
    for name in ("reviews.json", "summary.json"):
        if (src / name).exists():
            shutil.copy(src / name, ROOT / "docs" / "pm-dashboard" / name)
    return html


def main():
    page = ROOT / "docs" / "pm-dashboard" / "index.html"
    html = sync_original(page.read_text(encoding="utf-8"))
    data = json.dumps(build(), ensure_ascii=False).replace("</", "<\\/")
    new, n = re.subn(r'(<script id="biz-data" type="application/json">).*?(</script>)',
                     lambda m: m.group(1) + data + m.group(2), html, count=1, flags=re.S)
    if not n:
        raise SystemExit("biz-data 자리를 못 찾음")
    # Refresh local asset URLs on deployment without touching embedded snapshot data.
    def asset(match):
        name = match.group(2)
        digest = hashlib.sha256((page.parent / name).read_bytes()).hexdigest()[:10]
        return f'{match.group(1)}{name}?v={digest}"'

    new = re.sub(r'(<(?:script src|link rel="stylesheet" href)=")([a-z0-9_-]+\.(?:js|css))(?:\?v=[a-f0-9]+)?"',
                 asset, new)
    page.write_text(new, encoding="utf-8")
    print(f"갱신 -> {page.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
