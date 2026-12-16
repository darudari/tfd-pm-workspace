import datetime as dt
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import warroom_agents as A  # noqa: E402

TODAY = dt.date(2026, 12, 16)


def test_called_only_named_agents():
    assert A.called("@QA 테스트 항목 뽑아 줘") == ["qa"]
    assert A.called("@점검 @마케팅 출시해도 돼?") == ["check", "mkt"]
    assert A.called("그냥 사람끼리 하는 말") == []
    assert A.called("@AI 리뷰 반응 어때?") == ["mkt"]


def test_ops_question_does_not_change_kind():
    ops = A.Ops(TODAY)
    ops.post("사업PM", "설 연휴 복귀 유저 패스 14,900원, 2/4부터 7일")
    assert ops.brief["kind"] == "패스" and ops.brief["price"] == 14900
    ops.post("사업PM", "@QA 이 패키지 테스트할 항목 뽑아 줘")
    assert ops.brief["kind"] == "패스"


def test_every_agent_answers_with_sources():
    ops = A.Ops(TODAY)
    ops.post("사업PM", "설 연휴 복귀 유저 패스 14,900원, 2/4부터 7일, 목표는 복귀 유저 동접 +10%")
    for a in A.AGENTS:
        o = A.answer(a, "어때?", ops.brief, TODAY)
        assert o["lines"] and o["sources"], a
    qa = A.answer("qa", "테스트 항목", ops.brief, TODAY)
    assert qa["lines"][0].startswith("테스트 항목")
    plan = A.answer("plan", "빠진 거?", {"kind": "패스"}, TODAY)
    assert plan["lines"][0].startswith("빠진 것")


def test_pack_for_dashboard():
    p = A.pack(TODAY)
    assert set(p["agents"]) == set(A.AGENTS) and "neg" in p["voc"]


def test_ideas_from_data():
    d = A.ideas(TODAY)
    assert len(d["ideas"]) >= 2
    for x in d["ideas"]:
        assert x["line"] and len(x["why"]) >= 2 and x["src"]
    assert any("번들" in a for a in d["avoid"])


def test_team_discuss_after_called():
    import datetime as dt
    ops = A.Ops(dt.date(2026, 12, 16))
    outs = ops.post("PM", "연말 파밍 부담 줄이기 무료 이벤트, 12/31부터 7일, 대상 기존 유저, 목표는 7일 비추천 비율 낮추기 @기획")
    plan = outs[0]
    assert plan["head"].startswith("검토") and "확정 받" not in plan["head"]
    assert any(o.get("to") == "plan" for o in outs[1:])  # 다른 AI가 기획 답을 받아 이어 말한다
    assert outs[-1]["to"] == "pm" and "@사업PM" in outs[-1]["head"]
    outs = ops.post("PM", "목표는 7일 비추천 -1%p, 12/26부터 @기획")
    assert "진행해도 좋아요" in outs[0]["head"]


def test_quiet_without_call():
    import datetime as dt
    assert A.Ops(dt.date(2026, 12, 16)).post("PM", "연말 파밍 무료 이벤트, 12/31부터") == []
