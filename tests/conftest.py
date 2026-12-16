import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))


@pytest.fixture(autouse=True)
def _qa_log_tmp(tmp_path, monkeypatch):
    """테스트가 PC의 질문 기록(data/qa_log)을 건드리지 않게 임시 폴더로 돌린다."""
    import qa_monitor
    monkeypatch.setattr(qa_monitor, "LOG", tmp_path / "qa_log")
