"""Slack 에이전트 루프 테스트: 가짜 Claude 응답으로 도구 호출 → 답 → 출처·숫자 검증까지."""
import sys
from pathlib import Path
from types import SimpleNamespace as NS

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
pytest.importorskip("anthropic")
import slack_agent as A  # noqa: E402


class FakeClient:
    """AI 라우팅 호출(도구 없음)에는 pick을 답하고, 에이전트 호출 첫 응답은 patch_risk 도구 호출, 둘째는 최종 답."""
    def __init__(self, final, pick="patch"):
        self.calls, self.route_calls, self.final, self.pick = [], [], final, pick
        self.beta = NS(messages=NS(create=self._create))

    def _create(self, **kw):
        if "tools" not in kw:
            self.route_calls.append(kw)
            return NS(stop_reason="end_turn", content=[NS(type="text", text='{"agent": "%s", "reason": "t"}' % self.pick)])
        self.calls.append(kw)
        if len(self.calls) == 1:
            return NS(stop_reason="tool_use", content=[NS(type="tool_use", id="t1", name="patch_risk", input={})])
        return NS(stop_reason="end_turn", content=[NS(type="text", text=self.final)])


def test_agent_calls_tool_and_cites_source():
    fc = FakeClient("*1.4.11은 낮음* · 예측 +3.0%p")
    a = A.answer("이번 패치 위험해?", client=fc)
    assert a["tools"] == [("patch_risk", {})]
    assert "reports/patch_risk.json" in a["sources"]
    assert a["unverified"] == []
    sent = fc.calls[1]["messages"][2]["content"][0]
    assert sent["type"] == "tool_result" and sent["tool_use_id"] == "t1" and not sent["is_error"]
    names = {t["name"] for t in fc.calls[0]["tools"]}
    assert "patch_risk" in names and "paid_item_impact" not in names  # 패치 리스크 에이전트 도구만
    assert "10년차" in fc.calls[0]["system"] and "핵심 인사이트" in fc.calls[0]["system"]
    assert a["plan"]["agent"]["id"] == "patch" and "규칙·AI 라우팅 일치" in a["plan"]["flags"]


def test_ai_routing_overrides_rule_when_different():
    fc = FakeClient("x", pick="warroom")
    a = A.answer("신규 유저 번들 9900원에 팔면 어떨까", client=fc)
    assert a["plan"]["agent"]["id"] == "warroom" and any("AI 라우팅" in f for f in a["plan"]["flags"])
    names = {t["name"] for t in fc.calls[0]["tools"]}
    assert "qa_checklist" in names and "ccu_monthly" not in names


def test_guardrail_refuses_without_calling_model():
    fc = FakeClient("x")
    a = A.answer("지난달 매출액 얼마야?", client=fc)
    assert fc.calls == [] and "매출액" in a["text"]


def test_made_up_number_is_flagged():
    a = A.answer("이번 패치 위험해?", client=FakeClient("동접이 4,321명 줄어요"))
    assert "4321" in a["unverified"]
    blocks = A.to_slack(a)
    assert any("확인 안 된 숫자" in str(b) for b in blocks)
