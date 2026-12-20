import json
import pathlib
import subprocess

import meeting_notes as m

ROOT = pathlib.Path(__file__).resolve().parent.parent
GS = ROOT / "apps_script" / "study_board.gs"
D = {
    "members": [{"id": "m1", "nick": "민트", "robot": "mint", "discord": "123", "mail": "a@example.com"}, {"id": "m2", "nick": "푸딩", "robot": "pudding", "discord": "", "mail": "b@example.com"}],
    "tasks": [{"id": "t1", "who": "m1", "nick": "민트", "title": "기획서 초안", "start": "2026-12-21", "due": "2026-12-27", "status": "doing", "done_at": ""},
              {"id": "t2", "who": "m2", "nick": "푸딩", "title": "레퍼런스 조사", "start": "", "due": "2026-12-19", "status": "todo", "done_at": ""},
              {"id": "t3", "who": "m2", "nick": "푸딩", "title": "툴 비교", "start": "", "due": "2026-12-21", "status": "todo", "done_at": ""}],
    "events": [{"date": "2026-12-20", "time": "22:00", "title": "스터디 방향성 단체 회의", "where": "디스코드"}],
    "roadmap": [{"name": "게임 개발", "note": "", "status": "now"}],
    "absences": [{"who": "m2", "nick": "푸딩", "date": "2026-12-20", "title": "스터디 방향성 단체 회의", "reason": "야근"}],
}


def gs(expr):
    code = f"global.AGENT='사업PM될래용';const g=require({json.dumps(str(GS))});const D={json.dumps(D, ensure_ascii=False)};" \
           f"process.stdout.write(JSON.stringify({expr}));"
    return json.loads(subprocess.run(["node", "-e", code], capture_output=True, text=True, check=True).stdout)


def test_study_json_drops_private_fields():
    out = json.loads(gs("g.studyJson(D,'https://docs.google.com/forms/d/x/viewform','entry.1','https://docs.google.com/spreadsheets/d/y','2026-12-20 20:00')"))
    assert "discord" not in out["members"][0]
    assert out["absences"] == [{"who": "m2", "date": "2026-12-20", "title": "스터디 방향성 단체 회의"}]
    assert out["tasks"][0]["status"] == "doing" and "nick" not in out["tasks"][0]


def test_due_lines():
    lines = gs("g.studyDueLines(D,'2026-12-20','2026-12-21')")
    assert len(lines) == 2 and "마감(2026-12-19)이 지났어요" in lines[0] and "내일 마감" in lines[1]


def test_public_study_filters():
    raw = dict(D, form_url="https://evil.example/x", form_name_entry="entry.5; x", admin_sheet_url="https://docs.google.com/spreadsheets/d/y",
               tasks=D["tasks"] + [{"id": "t9", "who": "zz", "title": "이상한 날짜", "due": "내일"}],
               events=D["events"] + [{"date": "2026-12-30", "title": "넥슨 면접"}])
    out = m.public_study(raw)
    assert out["form_url"] == "" and out["form_name_entry"] == ""
    assert "admin_sheet_url" not in out   # 관리 시트 주소는 공개하지 않는다
    assert all("reason" not in a for a in out["absences"]) and "discord" not in out["members"][0]
    assert [t["id"] for t in out["tasks"]] == ["t1", "t2", "t3"]
    assert [e["title"] for e in out["events"]] == ["스터디 방향성 단체 회의"]


def test_public_study_no_personal_info():
    raw = dict(D, members=D["members"] + [{"id": "m9", "nick": "kim@gmail.com", "robot": "coco"}],
               tasks=D["tasks"] + [{"id": "t8", "who": "m1", "title": "자소서 첨삭", "due": "2026-12-25"},
                                   {"id": "t7", "who": "m1", "title": "010-1234-5678 연락", "due": "2026-12-25"}])
    out = m.public_study(raw)
    assert all("@" not in x["nick"] for x in out["members"])
    assert [t["id"] for t in out["tasks"]] == ["t1", "t2", "t3"]


def test_task_took_days():
    assert gs("g.studyTook('2026-12-20','2026-12-20')") == "1일"
    assert gs("g.studyTook('2026-12-18','2026-12-24')") == "7일"
    assert gs("g.studyTook('','2026-12-24')") == "" and gs("g.studyTook('2026-12-25','2026-12-24')") == ""


def test_task_took_never_public():
    t = dict(D["tasks"][0], took="3일", began="2026-12-21")
    out = json.loads(gs(f"g.studyJson(Object.assign({{}},D,{{tasks:[{json.dumps(t, ensure_ascii=False)}]}}),'https://docs.google.com/forms/d/x/viewform','entry.1','','2026-12-20 20:00')"))
    assert "took" not in out["tasks"][0] and "began" not in out["tasks"][0]
    pub = m.public_study(dict(D, tasks=[t]))
    assert "took" not in pub["tasks"][0] and "began" not in pub["tasks"][0]


def test_form_only_from_member_mail():
    M = [{"nick": "민트", "mail": "a@gmail.com"}, {"nick": "푸딩", "mail": ""}]
    assert gs("g.studyMemberOk(%s,'민트','A@gmail.com ')" % json.dumps(M, ensure_ascii=False)) is True
    assert gs("g.studyMemberOk(%s,'민트','b@gmail.com')" % json.dumps(M, ensure_ascii=False)) is False
    assert gs("g.studyMemberOk(%s,'푸딩','')" % json.dumps(M, ensure_ascii=False)) is False
    assert gs("[g.studyRobot('코랄'),g.studyRobot('MINT'),g.studyRobot('xx')]") == ["mochi", "mint", "coco"]


def test_member_mail_never_public():
    raw = dict(D, members=[dict(x, mail="a@gmail.com") for x in D["members"]])
    out = json.loads(gs("g.studyJson(%s,'','','','')" % json.dumps(raw, ensure_ascii=False)))
    assert "mail" not in json.dumps(out) and "@" not in json.dumps(out["members"])
    assert all("mail" not in x for x in m.public_study(raw)["members"])


def test_members_without_mail_hidden():
    raw = dict(D, members=D["members"] + [{"id": "m3", "nick": "포포", "robot": "popo", "mail": ""}],
               tasks=[{"id": "t1", "who": "m3", "title": "a", "status": "todo"}, {"id": "t2", "who": "m1", "title": "b", "status": "todo"}],
               absences=[{"who": "m3", "date": "2026-12-21", "title": ""}])
    out = json.loads(gs("g.studyJson(%s,'','','','')" % json.dumps(raw, ensure_ascii=False)))
    assert [x["nick"] for x in out["members"]] == ["민트", "푸딩"]
    assert [t["id"] for t in out["tasks"]] == ["t2"] and out["absences"] == []
    assert "@" not in json.dumps(out)


def test_meeting_todos_to_task_rows():
    todos = [{"who": "가나", "what": "시장 조사", "due": "2026-12-27"}, {"who": "정이", "what": "노션 초안", "due": ""},
             {"who": "모르는사람", "what": "기타", "due": "다음주"}, {"who": "", "what": "", "due": ""}]
    rows = gs("g.studyTodoRows(%s,{'가나':'일지매'},['정이','일지매','사업PM될래용'],'2026-12-20')" % json.dumps(todos, ensure_ascii=False))
    assert rows == [["", "일지매", "시장 조사", "2026-12-20", "2026-12-27", "할 일"],
                    ["", "정이", "노션 초안", "2026-12-20", "", "할 일"],
                    ["", "", "기타", "2026-12-20", "", "할 일"]]


def test_admin_tasks_public():
    raw = dict(D, tasks=[{"id": "t1", "who": "admin", "title": "모집", "status": "todo", "start": "", "due": "", "done_at": ""}])
    out = json.loads(gs("g.studyJson(%s,'','','','')" % json.dumps(raw, ensure_ascii=False)))
    assert out["tasks"][0]["who"] == "admin"
    assert m.public_study(raw)["tasks"][0]["who"] == "admin"
