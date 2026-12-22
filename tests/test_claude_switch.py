"""Claude(유료 API) 스위치: 키만 등록돼 있으면 절대 Claude 를 부르지 않는다. USE_CLAUDE=1 까지 있어야 켜진다."""
import importlib
import sys
import types
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "game-reaction-analyzer"))


@pytest.fixture
def no_claude(monkeypatch):
    """anthropic 을 부르면 바로 실패하게 만든다 (실제 호출·과금 방지 + 호출 여부 확인)."""
    calls = []

    class Boom:
        def __init__(self, *a, **k):
            calls.append("Anthropic()")
            raise AssertionError("USE_CLAUDE 없이 Claude 를 불렀음")

    monkeypatch.setitem(sys.modules, "anthropic", types.SimpleNamespace(Anthropic=Boom, BadRequestError=Exception))
    return calls


@pytest.mark.parametrize("use, key, want", [
    (None, "sk-test", False),   # 키만 있음 → 꺼짐 (이번 변경의 핵심)
    ("1", None, False),         # 스위치만 켬 → 키가 없어 꺼짐
    ("0", "sk-test", False),
    ("1", "sk-test", True),
    ("true", "sk-test", True),
    ("on", "  ", False),        # 빈 키
])
def test_claude_enabled(monkeypatch, use, key, want):
    common = importlib.import_module("common")
    for k, v in (("USE_CLAUDE", use), ("ANTHROPIC_API_KEY", key)):
        if v is None:
            monkeypatch.delenv(k, raising=False)
        else:
            monkeypatch.setenv(k, v)
    assert common.claude_enabled() is want


def test_key_only_never_calls_claude(monkeypatch, no_claude):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-test")
    monkeypatch.delenv("USE_CLAUDE", raising=False)

    pr = importlib.import_module("patch_risk")
    monkeypatch.setattr(pr, "tag_with_gemini", lambda v, t: "gemini")
    assert pr.tag_with_claude("1.4.13", "patch text") == "gemini"     # 패치 태깅 → 제미나이로

    wr = importlib.import_module("warroom")
    assert wr.polish("안내문 1,000원") == ("안내문 1,000원", "규칙 기반")  # 안내문 다듬기 → 그대로

    try:  # CI 테스트 환경에는 분석기 의존성(httpx)이 없다. 요약 엔진 선택만 보므로 빈 모듈로 대신
        import httpx  # noqa: F401
    except ImportError:
        monkeypatch.setitem(sys.modules, "httpx", types.ModuleType("httpx"))
    from gamereact import summarize
    s = types.SimpleNamespace(summarizer="claude", use_claude=False, anthropic_api_key="sk-test")
    streams = [{"summary": {"total_chats": 10}}]
    monkeypatch.setattr(summarize, "rule_based", lambda st: "규칙 요약")
    assert summarize.summarize(streams, s) == ("규칙 요약", "규칙 기반")  # 방송 요약 → 규칙 기반

    assert no_claude == []


def test_weekly_report_respects_switch(monkeypatch, no_claude):
    """주간 보고서: 키만 있으면 claude_summary 를 부르지 않는다 (소스 검사)."""
    src = (ROOT / "scripts" / "weekly_pm_report.py").read_text(encoding="utf-8")
    assert "if claude_enabled():" in src and 'if os.environ.get("ANTHROPIC_API_KEY"):' not in src


def test_weekly_report_does_not_send_to_discord():
    """주간 보고서는 디스코드로 보내지 않는다 (2026-12-22, 발송은 다른 쪽에서 맡음)."""
    assert "import discord" not in (ROOT / "scripts" / "weekly_pm_report.py").read_text(encoding="utf-8")
    assert "DISCORD_WEBHOOK_URL }}" not in (ROOT / ".github" / "workflows" / "weekly_report.yml").read_text(encoding="utf-8")


def test_discord_alerts_are_off_by_default():
    """라이브 알림·위험 경고는 저장소 변수 DISCORD_ALERTS=1 일 때만 디스코드로 간다."""
    for p in (ROOT / ".github" / "workflows").glob("*.yml"):
        for line in p.read_text(encoding="utf-8").splitlines():
            if "secrets.DISCORD_WEBHOOK_URL" in line:
                assert "vars.DISCORD_ALERTS == '1' &&" in line, f"{p.name}: {line.strip()}"


def test_no_ungated_key_checks():
    """Claude 를 켜는 조건으로 키 존재만 보는 코드가 다시 생기지 않게."""
    for f in ["patch_risk.py", "weekly_pm_report.py", "warroom.py", "slack_agent.py"]:
        src = (ROOT / "scripts" / f).read_text(encoding="utf-8")
        assert 'os.environ.get("ANTHROPIC_API_KEY")' not in src, f


@pytest.mark.parametrize("mod", ["patch_risk", "weekly_pm_report", "warroom", "slack_agent"])
def test_switch_is_imported(mod):
    """스위치를 쓰는 모듈이 실제로 불러오는지 (빠지면 실행 중 NameError)."""
    assert importlib.import_module(mod).claude_enabled.__module__ == "common"
