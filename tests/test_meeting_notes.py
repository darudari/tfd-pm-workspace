import datetime as dt
import importlib
import json

m = importlib.import_module("meeting_notes")

RESULT = {
    "title": "1월 스터디 계획",
    "transcript": "[00:00] 화자1: 안녕하세요",
    "summary": ["케이스 스터디 주제를 퍼스트 디센던트 BM으로 정함", "넥슨 면접에서 나온 질문 공유"],
    "decisions": ["매주 화요일 9시에 회의"],
    "todos": [{"who": "지민", "what": "BM 자료 조사", "due": "2026-12-27"}, {"who": "", "what": "이력서 경력 정리", "due": ""}],
    "schedule": [{"date": "2026-12-29", "time": "21:00", "title": "케이스 스터디 발표", "who": "전원"},
                 {"date": "2026-12-30", "time": "14:00", "title": "넥슨 2차 면접", "who": "지민"},
                 {"date": "다음 주", "time": "", "title": "날짜 모름", "who": ""}],
    "time_use": [{"start": "00:00", "end": "05:00", "kind": "대기·준비", "note": "사람 기다림"},
                 {"start": "05:00", "end": "40:00", "kind": "본론", "note": "주제 논의"},
                 {"start": "40:00", "end": "50:00", "kind": "잡담", "note": "연봉 이야기"},
                 {"start": "50:00", "end": "50:30", "kind": "반복", "note": "짧음"},
                 {"start": "bad", "end": "51:00", "kind": "잡담", "note": ""}],
    "time_tips": ["시작 시간을 정확히 지키기"],
    "private": [{"category": "면접 후기", "company": "넥슨", "content": "PM 직무 면접에서 지표 질문"},
                {"category": "이상한 분류", "company": "", "content": "기타 내용"}],
}


def test_split_routes_sensitive_to_private():
    p = m.split(RESULT)
    pub = json.dumps({k: v for k, v in p.items() if k != "private"}, ensure_ascii=False)
    for word in ("면접", "연봉", "경력"):
        assert word not in pub
    assert p["summary"] == ["케이스 스터디 주제를 퍼스트 디센던트 BM으로 정함"]
    assert [t["what"] for t in p["todos"]] == ["BM 자료 조사"]
    assert [s["title"] for s in p["schedule"]] == ["케이스 스터디 발표"]   # 면접 일정, 날짜 모름 일정 제외
    cats = {x["category"] for x in p["private"]}
    assert cats == {"면접 후기", "기타 비공개"}
    assert any("넥슨 2차 면접" in x["content"] for x in p["private"])


def test_time_report():
    tr = m.time_report(m.split(RESULT))
    assert tr["total_min"] == 50 and tr["focus_pct"] == 69   # 35분 / 50.5분
    assert tr["by_min"]["잡담"] == 10
    assert tr["waste"][0].startswith("00:00~05:00 대기·준비 5분")
    assert any("(비공개 이야기)" in w for w in tr["waste"])   # 민감한 메모는 가린다
    assert all("반복" not in w for w in tr["waste"])          # 1분 미만은 빼기


def test_outputs_have_no_private_text():
    p = m.split(RESULT)
    md = m.meeting_markdown("2026-12-22", p, "test")
    ds = m.discord_summary("2026-12-22", p, "https://x")
    for text in (md, ds):
        assert "면접" not in text.replace("채용·면접·경력", "") and "넥슨" not in text
        assert "회의 시간 점검" in text
    docs = m.private_docs("2026-12-22", p)
    assert ("면접 후기", "2026-12-22 넥슨") in docs
    assert "지표 질문" in docs[("면접 후기", "2026-12-22 넥슨")]


def test_add_schedule_dedupes(tmp_path):
    path = tmp_path / "s.json"
    items = [{"date": "2026-12-29", "time": "21:00", "title": "발표", "who": ""}]
    assert len(m.add_schedule(str(path), items, "2026-12-22")) == 1
    assert m.add_schedule(str(path), items, "2026-12-23") == []
    assert len(json.loads(path.read_text(encoding="utf-8"))["items"]) == 1


def test_meeting_date_from_name_or_created():
    assert m.meeting_date({"name": "craig-2026-12-22-lounge.flac", "createdTime": "2026-12-25T01:00:00Z"}) == "2026-12-22"
    assert m.meeting_date({"name": "a.mp3", "createdTime": "2026-12-22T16:00:00Z"}) == "2026-12-23"   # KST


def test_main_skips_without_setup(monkeypatch, capsys):
    for k in ("GEMINI_API_KEY", "GDRIVE_FOLDER_ID", "GDRIVE_CLIENT_ID"):
        monkeypatch.delenv(k, raising=False)
    assert m.main() == 0 and "건너뜀" in capsys.readouterr().out


def test_save_meeting_skips_without_repo(monkeypatch):
    monkeypatch.delenv("MEETINGS_REPO", raising=False)
    assert m.save_meeting("2026-12-22", "x") == ""


def test_weekly_helpers():
    w = importlib.import_module("meeting_weekly")
    today = dt.date(2026, 12, 28)
    assert w.last_week(["2026-12-20.md", "2026-12-22.md", "2026-12-27-2.md", "README.md"], today) == ["2026-12-22.md", "2026-12-27-2.md"]
    rows = [{"date": "2026-12-27", "title": "a"}, {"date": "2027-01-05", "title": "b"}, {"date": "2027-01-20", "title": "c"}]
    assert [r["title"] for r in w.upcoming(rows, today)] == ["b"]
