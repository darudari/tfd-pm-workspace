"""제미나이 공용 호출: 한도 초과와 시간 제한에서 오래 붙잡지 않는지 (네트워크 없음)."""
import sys
import urllib.error
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import gemini  # noqa: E402


def setup(monkeypatch, code):
    calls = []

    def fail(req, timeout):
        calls.append(req.full_url)
        raise urllib.error.HTTPError(req.full_url, code, "x", {}, None)
    monkeypatch.setenv("GEMINI_API_KEY", "test")
    monkeypatch.delenv("GEMINI_MODEL", raising=False)
    monkeypatch.setattr(gemini.urllib.request, "urlopen", fail)
    monkeypatch.setattr(gemini.time, "sleep", lambda s: None)
    return calls


def test_quota_error_retries_once_per_model(monkeypatch):
    calls = setup(monkeypatch, 429)
    with pytest.raises(RuntimeError, match="429"):
        gemini.ask_text("x")
    assert len(calls) == 2 * len(gemini.models())


def test_deadline_stops_before_workflow_limit(monkeypatch):
    calls = setup(monkeypatch, 503)
    monkeypatch.setattr(gemini, "DEADLINE", gemini.time.monotonic() + 45)
    with pytest.raises(RuntimeError, match="시간 제한"):
        gemini.ask_text("x")
    assert len(calls) == 2
