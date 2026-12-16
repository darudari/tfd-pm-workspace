"""모니터링 에이전트: 질문·답을 기록하고, 문제 있는 답을 표시해 사람이 검수하게 한다.

  기록:  log_qa(entry)  -> data/qa_log/YYYY-MM.jsonl  (Slack 봇·CLI가 자동으로 남김. PC에만 두고 커밋 안 함)
         사용자 ID·이름은 남기지 않는다. 질문·라우팅·쓴 도구·답(1,500자까지)·자동 표시만.
  자동 표시(flags): 근거 없는 숫자 / 3단 형식 빠짐 / 도구 안 씀 / 도구 오류 / 가드레일 거절 / 의도 불명확
  평가:  config/eval_questions.json 의 질문을 오케스트레이터에 넣어 라우팅 정확도를 잰다 (매주 자동)
  결과:  reports/qa_monitor.json -> 대시보드 'AI 운영 센터 · 모니터링'
         검수 대기 목록과 '사전·규칙 고칠 곳' 제안을 낸다. 고치는 결정과 수정은 사람이 한다.
사용법:  python scripts/qa_monitor.py            (보고서 갱신)
        python scripts/qa_monitor.py --add 파일.jsonl   (대시보드에서 내보낸 기록 합치기)
표준 라이브러리만, 비용 0.
"""

import collections
import datetime as dt
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import orchestrator as O  # noqa: E402

LOG = ROOT / "data" / "qa_log"
OUT = ROOT / "reports" / "qa_monitor.json"
FLAG_NAMES = {"unverified_numbers": "근거 없는 숫자", "format_missing": "3단 형식 빠짐", "no_tool_used": "도구 안 씀",
              "tool_error": "도구 오류", "refused": "가드레일 거절", "routed_default": "의도 불명확",
              "ai_rerouted": "AI가 라우팅 바꿈"}


def flags_for(e):
    f = []
    if e.get("refuse"):
        return ["refused"]
    if e.get("unverified"):
        f.append("unverified_numbers")
    if e.get("answer") and not O.format_ok(e["answer"]):
        f.append("format_missing")
    if not e.get("tools_used"):
        f.append("no_tool_used")
    if e.get("tool_errors"):
        f.append("tool_error")
    if any("의도 불명확" in x for x in (e.get("plan_flags") or [])):
        f.append("routed_default")
    if any("AI 라우팅:" in x or "거절 의견" in x for x in (e.get("plan_flags") or [])):
        f.append("ai_rerouted")
    return f


def log_qa(entry):
    """한 건 기록. 실패해도 답변 흐름을 막지 않는다."""
    try:
        e = {k: entry.get(k) for k in ("channel", "question", "agent", "tools_planned", "tools_used", "tool_errors",
                                       "date_range", "refuse", "unverified", "plan_flags")}
        e["ts"] = dt.datetime.now(O.KST).strftime("%Y-%m-%d %H:%M")
        e["answer"] = (entry.get("answer") or "")[:1500]
        e["flags"] = flags_for(e)
        e["review"] = None  # 사람이 good/bad 로 채운다
        LOG.mkdir(parents=True, exist_ok=True)
        with (LOG / f"{e['ts'][:7]}.jsonl").open("a", encoding="utf-8") as f:
            f.write(json.dumps(e, ensure_ascii=False) + "\n")
        return e
    except Exception as ex:  # noqa: BLE001
        print("기록 실패:", ex, file=sys.stderr)
        return None


def read_logs():
    rows = []
    for p in sorted(LOG.glob("*.jsonl")):
        for line in p.read_text(encoding="utf-8").splitlines():
            if line.strip():
                rows.append(json.loads(line))
    return rows


def routing_eval(today=dt.date(2026, 12, 16), file="eval_questions.json"):
    """file=eval_questions.json(규칙을 고칠 때 보는 세트) 또는 eval_holdout.json(보지 않는 세트, 과적합 확인)."""
    cases = json.loads((ROOT / "config" / file).read_text(encoding="utf-8"))["cases"]
    miss = []
    for c in cases:
        p = O.route(c["q"], today)
        got = "refuse" if p["refuse"] else p["agent"]["id"]
        if got != c["expect"]:
            miss.append({"q": c["q"], "expect": c["expect"], "got": got, "hits": p.get("hits", [])})
    return {"n": len(cases), "correct": len(cases) - len(miss), "accuracy": round(100 * (len(cases) - len(miss)) / len(cases)),
            "misses": miss}


def suggestions(logs, ev):
    out = []
    for m in ev["misses"]:
        out.append(f"라우팅 오답: '{m['q']}' → {m['got']} (기대 {m['expect']}). config/semantic.json 키워드 확인")
    unclear = [e["question"] for e in logs if "routed_default" in e.get("flags", [])]
    if unclear:
        out.append(f"의도 불명확 질문 {len(unclear)}건 → 키워드 추가 후보: " + " / ".join(unclear[-3:]))
    rr = [e["question"] for e in logs if "ai_rerouted" in e.get("flags", [])]
    if rr:
        out.append(f"규칙과 AI 라우팅이 다른 질문 {len(rr)}건 → 맞는 쪽 키워드를 사전에 추가: " + " / ".join(rr[-3:]))
    bad = [e for e in logs if e.get("review") == "bad"]
    if bad:
        out.append(f"사람이 '틀림'으로 표시한 답 {len(bad)}건 → 해당 데이터의 주의점(caveats)·규칙(rules) 보강")
    un = sum("unverified_numbers" in e.get("flags", []) for e in logs)
    if un:
        out.append(f"근거 없는 숫자 {un}건 → 규칙에 '계산 식을 적는다' 강조, 해당 도구 결과에 필요한 값 추가")
    return out or ["지금은 고칠 곳 없음"]


def _effect_bt():
    try:
        import planning as PL
        return PL.effect_backtest()["summary"]
    except Exception as e:  # noqa: BLE001
        return {"error": str(e)}


def build():
    logs = read_logs()
    ev = routing_eval()
    by_flag = collections.Counter(f for e in logs for f in e.get("flags", []))
    flagged = [e for e in logs if e.get("flags") and e.get("review") is None]
    return {
        "updated": dt.datetime.now(O.KST).strftime("%Y-%m-%d %H:%M"),
        "routing_eval": ev,
        "routing_holdout": routing_eval(file="eval_holdout.json"),
        "effect_backtest": _effect_bt(),
        "log": {"n": len(logs), "flagged": sum(bool(e.get("flags")) for e in logs),
                "by_flag": {FLAG_NAMES.get(k, k): v for k, v in by_flag.items()},
                "by_agent": dict(collections.Counter((e.get("agent") or "거절") for e in logs)),
                "reviewed": sum(e.get("review") is not None for e in logs)},
        "review_queue": [{k: e.get(k) for k in ("ts", "channel", "question", "agent", "flags")} for e in flagged[-20:]],
        "suggestions": suggestions(logs, ev),
        "source": "data/qa_log/*.jsonl (PC), config/eval_questions.json, config/eval_holdout.json",
    }


def main():
    if len(sys.argv) >= 3 and sys.argv[1] == "--add":
        n = 0
        for line in Path(sys.argv[2]).read_text(encoding="utf-8").splitlines():
            if line.strip():
                e = json.loads(line)
                e.setdefault("channel", "dashboard")
                log_qa(e)
                n += 1
        print(f"{n}건 합침")
    r = build()
    OUT.write_text(json.dumps(r, ensure_ascii=False, indent=1), encoding="utf-8")
    ev = r["routing_eval"]
    print(f"라우팅 평가 {ev['correct']}/{ev['n']} ({ev['accuracy']}%) · 기록 {r['log']['n']}건 · 검수 대기 {len(r['review_queue'])}건")
    h = r["routing_holdout"]
    print(f"보류 세트(규칙 튜닝에 안 쓴 질문) {h['correct']}/{h['n']} ({h['accuracy']}%)")
    for s in r["suggestions"]:
        print(" -", s)


if __name__ == "__main__":
    main()
