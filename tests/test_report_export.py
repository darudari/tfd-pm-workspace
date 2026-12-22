"""리포트 내보내기: 실제로 보내지 않고(가짜 응답) 내용·중복 방지·키 없을 때·기록 노출을 확인한다."""
import json
import sys
import urllib.error
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import report_export as rx  # noqa: E402

REP = {"date": "2026-12-21", "engine": "규칙 기반",
       "text": "**한 줄 요약**: 동접이 줄었어요\n**지금 상황**\n- 평균 3,213명\n**다음 주 확인할 것**\n- 동접 반등 여부\n- 비추천 변화"}
JIRA = {"JIRA_SITE": "https://x.atlassian.net/", "JIRA_EMAIL": "a@example.com", "JIRA_TOKEN": "secret", "JIRA_PROJECT": "TFD"}
NOTION = {"NOTION_REPORT_TOKEN": "secret", "NOTION_REPORT_PAGE": "p1"}


@pytest.fixture
def sent(monkeypatch):
    log, answers = [], {}

    def fake(method, url, headers, body=None):
        log.append((method, url, body))
        return answers.get("search" if "search/jql" in url else method, {})
    monkeypatch.setattr(rx, "call", fake)
    return log, answers


def test_parse_and_due():
    assert rx.todos(REP) == ["동접 반등 여부", "비추천 변화"]
    assert rx.due(REP) == "2026-12-28"
    assert rx.due({"date": "2026-12-23"}) == "2026-12-28"
    md = rx.notion_markdown(REP)
    assert "- [ ] 동접 반등 여부" in md and "- 평균 3,213명" in md and "## 내 판단" in md


def test_no_keys_sends_nothing(sent):
    assert "건너뜀" in rx.to_notion(REP, {}) and "건너뜀" in rx.to_jira(REP, {})
    assert sent[0] == []


def test_notion_creates_once(sent):
    log, answers = sent
    answers["GET"] = {"results": [], "has_more": False}
    assert rx.to_notion(REP, NOTION) == "페이지 1개 만듦"
    assert log[-1][2]["parent"]["page_id"] == "p1"
    answers["GET"] = {"results": [{"child_page": {"title": rx.title(REP)}}]}
    log.clear()
    assert rx.to_notion(REP, NOTION) == "이미 있음"
    assert [m for m, *_ in log] == ["GET"]


def test_jira_skips_existing(sent):
    log, answers = sent
    answers["search"] = {"issues": [{"fields": {"summary": "동접 반등 여부"}}]}
    assert rx.to_jira(REP, JIRA) == "할 일 1개 만듦"
    f = log[-1][2]["fields"]
    assert (f["summary"], f["duedate"], f["project"]["key"]) == ("비추천 변화", "2026-12-28", "TFD")


def test_failure_hides_details(monkeypatch, tmp_path, capsys):
    (tmp_path / "latest.json").write_text(json.dumps(REP), encoding="utf-8")
    monkeypatch.setattr(rx, "WEEKLY", tmp_path)
    monkeypatch.setattr(rx, "SITE_DOCX", tmp_path / "site.docx")
    monkeypatch.setattr(sys, "argv", ["x"])
    for k, v in {**JIRA, **NOTION}.items():
        monkeypatch.setenv(k, v)

    def boom(method, url, headers, body=None):
        raise urllib.error.HTTPError(url, 401, "secret a@example.com", {}, None)
    monkeypatch.setattr(rx, "call", boom)
    assert rx.main() == 1
    out = capsys.readouterr().out
    assert (tmp_path / "site.docx").exists() == (tmp_path / "2026-12-21.docx").exists()
    assert "401" in out and "secret" not in out and "example.com" not in out and "atlassian" not in out


def test_docx(tmp_path):
    docx = pytest.importorskip("docx")
    p = tmp_path / "r.docx"
    assert rx.to_docx(REP, p) == "저장함"
    text = "\n".join(x.text for x in docx.Document(str(p)).paragraphs)
    assert "동접 반등 여부" in text and "2026-12-28" in text
