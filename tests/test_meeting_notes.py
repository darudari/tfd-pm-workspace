import base64
import datetime as dt
import importlib
import json
import pathlib
import shutil
import subprocess

import pytest

m = importlib.import_module("meeting_notes")
GS = pathlib.Path(__file__).resolve().parent.parent / "apps_script" / "meeting_notes.gs"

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
                 {"start": "bad", "end": "51:00", "kind": "잡담", "note": ""}],
    "time_tips": ["시작 시간을 정확히 지키기"],
    "company": [{"회사": "넥슨", "분석": "라이브 서비스 강점", "비고": "..."}],
    "question": [{"날짜": "2026-12-22", "회사": "넥슨", "질문": "지표 하나만 본다면?"}],
}
HEADERS = {"company": ["회사", "분석", "비고"], "question": ["날짜", "회사", "질문", "메모"]}


def run_gs(expr):
    """apps_script/meeting_notes.gs 의 순수 함수를 node로 실행해 JSON 결과를 받는다."""
    code = f"const g=require({json.dumps(str(GS))});const R={json.dumps(RESULT, ensure_ascii=False)};" \
           f"const H={json.dumps(HEADERS, ensure_ascii=False)};process.stdout.write(JSON.stringify({expr}));"
    out = subprocess.run(["node", "-e", code], capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


needs_node = pytest.mark.skipif(not shutil.which("node"), reason="node 없음")


@needs_node
def test_gs_split_keeps_sensitive_out_of_public():
    p = run_gs("g.splitResult(R,H)")
    public = json.dumps({k: p[k] for k in ("title", "summary", "decisions", "todos", "schedule", "time_use", "time_tips")},
                        ensure_ascii=False)
    for word in ("면접", "연봉", "경력"):
        assert word not in public
    assert p["summary"] == ["케이스 스터디 주제를 퍼스트 디센던트 BM으로 정함"]
    assert [s["title"] for s in p["schedule"]] == ["케이스 스터디 발표"]
    assert p["company"] == [{"회사": "넥슨", "분석": "라이브 서비스 강점"}]   # '...' 칸은 비움
    moved = p["question"][-1]["메모"]
    assert "넥슨 면접에서" in moved and "넥슨 2차 면접" in moved and "이력서 경력" in moved


@needs_node
def test_gs_time_report_and_texts():
    tr = run_gs("g.timeReport(g.splitResult(R,H))")
    assert tr["totalMin"] == 50 and tr["focusPct"] == 70
    assert tr["waste"][0].startswith("00:00~05:00 대기·준비 5분")
    assert any("(비공개 이야기)" in w for w in tr["waste"])
    md, ds = run_gs("[g.meetingMarkdown('2026-12-22', g.splitResult(R,H)), g.discordSummary('2026-12-22', g.splitResult(R,H), 'https://x')]")
    for text in (md, ds):
        assert "넥슨" not in text and "회의 시간 점검" in text


@needs_node
def test_gs_merge_schedule_dedupes():
    out = run_gs("g.mergeSchedule({items:[{date:'2026-12-29',title:'발표'}]}, "
                 "[{date:'2026-12-29',time:'',title:'발표',who:''},{date:'2026-12-24',time:'',title:'모임',who:''}], '2026-12-22', 'now')")
    assert [a["title"] for a in out["added"]] == ["모임"]
    assert [i["title"] for i in out["data"]["items"]] == ["모임", "발표"]
    assert all(len(c) <= 1900 for c in run_gs("g.chunks('가'.repeat(5000), 1900)"))


def test_public_items_filters():
    items = [{"date": "2026-12-29", "time": "21:00", "title": "발표", "who": "전원", "meeting": "x"},
             {"date": "2026-12-30", "title": "넥슨 면접"}, {"date": "모름", "title": "a"}, "bad"]
    assert m.public_items(items) == [{"date": "2026-12-29", "time": "21:00", "title": "발표", "who": "전원"}]


def test_public_items_hides_names_not_in_members():
    items = [{"date": "2026-12-27", "time": "20:00", "title": "정기 회의", "who": "홍길동, 정이, 김철수"},
             {"date": "2026-12-28", "title": "정리", "who": "홍길동"}]
    out = m.public_items(items, nicks={"정이", "일지매"})
    assert [i["who"] for i in out] == ["정이", ""]
    assert "홍길동" not in json.dumps(out, ensure_ascii=False)


def test_sync_schedule(monkeypatch, tmp_path):
    path = tmp_path / "s.json"
    monkeypatch.setattr(m, "SCHEDULE_JSON", str(path))
    monkeypatch.setenv("MEETINGS_REPO_TOKEN", "t")
    data = {"updated": "2026-12-22 23:00", "items": [{"date": "2026-12-29", "time": "", "title": "발표", "who": ""}]}
    monkeypatch.setattr(m, "_gh", lambda p, t, r: {"content": base64.b64encode(json.dumps(data).encode()).decode()})
    assert m.sync_schedule() == 0
    assert json.loads(path.read_text(encoding="utf-8"))["items"][0]["title"] == "발표"


def test_sync_skips_without_token(monkeypatch, capsys):
    monkeypatch.delenv("MEETINGS_REPO_TOKEN", raising=False)
    assert m.sync_schedule() == 0 and "건너뜀" in capsys.readouterr().out


def test_weekly_helpers():
    w = importlib.import_module("meeting_weekly")
    today = dt.date(2026, 12, 28)
    assert w.last_week(["2026-12-20.md", "2026-12-22.md", "2026-12-27-2.md", "README.md"], today) == ["2026-12-22.md", "2026-12-27-2.md"]
    rows = [{"date": "2026-12-27", "title": "a"}, {"date": "2027-01-05", "title": "b"}, {"date": "2027-01-20", "title": "c"}]
    assert [r["title"] for r in w.upcoming(rows, today)] == ["b"]


@needs_node
def test_gs_craig_link_and_track_names():
    out = run_gs("[g.parseCraigLink('녹음 https://craig.horse/rec/AbC12?key=Zz9&delete=qq'),"
                 " g.parseCraigLink('https://evil.example/rec/a?key=b'), g.parseCraigLink('그냥 글'),"
                 " g.trackLabel('1-jimin_0.opus'), g.trackLabel('2-pm.lee.flac')]")
    assert out[0] == {"host": "craig.horse", "id": "AbC12", "key": "Zz9"}   # 삭제 키는 버림
    assert out[1] is None and out[2] is None                                # Craig 주소만
    assert out[3:] == ["jimin", "pm.lee"]
