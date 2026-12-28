"""사업 PM AI 에이전트: 제미나이를 부르지 않고(가짜 응답) 흐름·검증·실패 처리를 확인한다."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import pm_agent  # noqa: E402


def good(ev):
    r = ev["patch_effects"]["변경 종류별 영향"][1]
    return {"summary": "최근 리뷰 비추천이 늘고 있어요.",
            "risks": [{"title": "유료 상품 성능 논란", "reason": "판매 일정 확정 전에 조정할 수 있습니다.", "action": "판매 일정 분리", "basis": ["patch_effects"], "text": f"이런 패치는 비추천이 {r['영향 %p']}%p 늘었어요."},
                      {"title": "보상 감소", "reason": "재발 가능성이 있습니다.", "action": "기존 보상과 비교", "basis": ["patch_effects"], "text": "보상 수치를 확인해요."},
                      {"title": "과제 반복", "reason": "지속 여부를 관찰합니다.", "action": "주간 과제 횟수 조정", "basis": ["patch_effects"], "text": "반복 횟수를 확인해요."}],
            "judgment": "외형 위주 상품으로 가요.", "level": "주의", "level_reason": "유료 상품이 있어요."}


def run(monkeypatch, tmp_path, answers):
    calls = []

    def fake_ask(prompt, key):
        calls.append(prompt)
        return "fake", answers.pop(0)(prompt) if callable(answers[0]) else answers.pop(0)
    monkeypatch.setattr(pm_agent, "ask", fake_ask)
    monkeypatch.setattr(pm_agent, "OUT", tmp_path / "agent.json")
    monkeypatch.setenv("GEMINI_API_KEY", "test")
    monkeypatch.delenv("DISCORD_WEBHOOK_URL", raising=False)
    assert pm_agent.main() == 0
    return calls, json.loads((tmp_path / "agent.json").read_text(encoding="utf-8"))


def evidence_from(prompt):
    B, D = pm_agent.blocks()
    return {"patch_effects": pm_agent.t_patch_effects(B, D)}


def test_no_key_skips(monkeypatch, tmp_path):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setattr(pm_agent, "OUT", tmp_path / "agent.json")
    assert pm_agent.main() == 0 and not (tmp_path / "agent.json").exists()


def test_agent_writes(monkeypatch, tmp_path):
    calls, out = run(monkeypatch, tmp_path, [{"tools": ["ccu", "reviews"], "why": "x"}, lambda p: good(evidence_from(p))])
    assert out["status"] == "ok" and len(out["risks"]) == 3 and out["level"] == "주의"
    assert "patch_effects" in out["steps"][0]["tools"]  # 꼭 봐야 할 도구는 자동으로 더함
    assert len(calls) == 2


def test_made_up_number_rewrites_then_keeps_old(monkeypatch, tmp_path):
    bad = lambda p: {**good(evidence_from(p)), "summary": "동접이 98765명이에요."}
    calls, out = run(monkeypatch, tmp_path, [{"tools": ["ccu"]}, bad, bad])
    assert len(calls) == 3 and out["status"] == "failed" and "summary" not in out


def test_number_check():
    ok, bad = pm_agent.check(good({"patch_effects": {"변경 종류별 영향": [{}, {"영향 %p": 9.7}]}}),
                             {"x": {"영향 %p": 9.7}}, {})
    assert ok and bad == []


def test_dash_line_uses_dashboard_numbers_only(monkeypatch, tmp_path):
    B, D = pm_agent.blocks()
    ev = {"bm_reaction": pm_agent.t_bm_reaction(B, D), "looter": pm_agent.t_looter(B, D)}
    n = ev["looter"]["우리 게임"]["동접 순위"]
    good_line = f"장르 안 동접 순위는 {n}위예요."
    assert pm_agent.check_dash(good_line, ev) == good_line
    assert pm_agent.check_dash("동접이 98765명이에요.", ev) is None and pm_agent.check_dash("", ev) is None
    calls, out = run(monkeypatch, tmp_path, [{"tools": ["ccu"]}, lambda p: {**good(evidence_from(p)), "dash": good_line}])
    assert out["dash"] == good_line and set(pm_agent.DASH_TOOLS) <= set(out["steps"][0]["tools"])


def test_bad_dash_line_keeps_home_text(monkeypatch, tmp_path):
    calls, out = run(monkeypatch, tmp_path, [{"tools": ["ccu"]}, lambda p: {**good(evidence_from(p)), "dash": "동접이 98765명이에요."}])
    assert out["status"] == "ok" and out["dash"] is None and len(calls) == 2


def test_priority_actions_are_required_and_grounded():
    ev = {"patch_effects": {"변경 종류별 영향": [{}, {"영향 %p": 9.7}]}}
    item = good(ev)
    item["risks"][0]["action"] = "보상 98765개 지급"
    assert pm_agent.check(item, ev, {})[1] == ["98765"]
    del item["risks"][0]["action"]
    assert not pm_agent.check(item, ev, {})[0]
    item = good(ev)
    item["risks"][0]["title"] = "부담이 큰지?"
    assert not pm_agent.check(item, ev, {})[0]


def test_priority_reason_must_be_distinct_and_grounded():
    ev = {"patch_effects": {"변경 종류별 영향": [{}, {"영향 %p": 9.7}]}}
    for reason in (None, "", "  ", "가"*101, "판매 일정 분리"):
        item = good(ev)
        item["risks"][0]["reason"] = reason
        assert not pm_agent.check(item, ev, {})[0]
    item = good(ev)
    item["risks"][0]["reason"] = "지난주 불만이 98765건이어서 우선합니다."
    assert pm_agent.check(item, ev, {})[1] == ["98765"]


def test_review_periods_and_recommendations(monkeypatch, tmp_path):
    monkeypatch.setattr(pm_agent, "DASH", tmp_path)
    monkeypatch.setattr(pm_agent, "today", lambda: "2026-12-23")
    reviews = [{"d": f"2026-12-{d:02}", "t": "battle pass", "up": up}
               for d, up in [(2, True), (3, False), (16, True), (17, False),
                             (23, True), (23, None), (24, False)]]
    (tmp_path / "reviews.json").write_text(json.dumps(reviews), encoding="utf-8")
    ev = pm_agent.t_reviews({}, {})
    assert ev["리뷰 수"] == ev["비교 기간 리뷰 수"] == 2
    assert ev["추천 건수"] == ev["비추천 건수"] == 1
    assert ev["비추천 %"] == ev["그 전 14일 비추천 %"] == 50


def test_single_review_or_play_note_alone_is_weak():
    ev = {"reviews": {"비추천 리뷰 예시": [{"번호": 1}, {"번호": 2}], "추천 리뷰 예시": []}, "play_notes": {}, "looter": {}}
    risk = lambda **k: {"risks": [{"title": "검토", **k}]}
    assert pm_agent.weak(risk(basis=["reviews"], review_ids=[1]), ev)
    assert pm_agent.weak(risk(basis=["reviews", "looter"], review_ids=[1, 1, 99]), ev)
    assert pm_agent.weak(risk(basis=["play_notes"]), ev) and pm_agent.weak(risk(), ev)
    assert not pm_agent.weak(risk(basis=["reviews"], review_ids=[1, 2]), ev)
    assert not pm_agent.weak(risk(basis=["looter", "play_notes"]), ev)


def test_weak_item_is_rewritten(monkeypatch, tmp_path):
    def one_review(p):
        out = good(evidence_from(p))
        out["risks"][0].update(basis=["reviews"], review_ids=[1])
        return out
    calls, out = run(monkeypatch, tmp_path, [{"tools": []}, one_review, lambda p: good(evidence_from(p))])
    assert out["status"] == "ok" and len(calls) == 3 and "근거가 약한" in calls[2]


def test_play_notes_reach_prompt_and_only_real_titles_are_published(monkeypatch, tmp_path):
    title = pm_agent.t_play_notes({}, {})["카드"][0]["제목"]

    def with_play(p):
        out = good(evidence_from(p))
        out["risks"][0]["play"] = [title, "없는 카드", title]
        return out
    calls, out = run(monkeypatch, tmp_path, [{"tools": []}, with_play])
    assert title in calls[1] and out["risks"][0]["play"] == [title]
    assert set(out["risks"][0]) == {"title", "text", "reason", "action", "play"}


def test_stops_after_two_failures_a_day(monkeypatch, tmp_path):
    def boom(prompt, key):
        calls.append(prompt)
        raise RuntimeError("HTTP 429")
    calls, out = [], tmp_path / "agent.json"
    monkeypatch.setattr(pm_agent, "ask", boom)
    monkeypatch.setattr(pm_agent, "OUT", out)
    monkeypatch.setenv("GEMINI_API_KEY", "test")
    monkeypatch.delenv("AGENT_FORCE", raising=False)
    for _ in range(4):
        assert pm_agent.main() == 0
        j = json.loads(out.read_text(encoding="utf-8"))
        j["tried_at"] = "2026-01-01 00:00"  # 2시간 간격은 지난 것으로 본다
        out.write_text(json.dumps(j), encoding="utf-8")
    assert len(calls) == 2 and j["tries"]["n"] == 2 and j["status"] == "failed"
    j["tries"]["date"] = "2026-01-01"  # 다음 날은 다시 시도
    out.write_text(json.dumps(j), encoding="utf-8")
    pm_agent.main()
    assert len(calls) == 3
