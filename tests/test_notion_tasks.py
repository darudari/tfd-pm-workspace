import json
import pathlib
import subprocess

ROOT = pathlib.Path(__file__).resolve().parent.parent
GS = ROOT / "apps_script" / "notion_tasks.gs"
PEOPLE = {"u-1": "정이", "u-5": "일지매"}


def page(pid, title, status="제안", who=(), due=None, stype="status", **kw):
    props = {
        "업무명": {"type": "title", "title": [{"plain_text": title}]},
        "상태": {"type": stype, stype: {"name": status}},
        "담당자": {"type": "people", "people": [{"id": u, "name": "실명"} for u in who]},
        "마감일": {"type": "date", "date": due},
    }
    return dict({"id": pid, "properties": props}, **kw)


def task(tid, title, nick="", status="todo", start="", due=""):
    return {"id": tid, "who": "m1" if nick else "", "nick": nick, "title": title, "start": start, "due": due, "status": status, "done_at": ""}


def js(expr, **v):
    pre = "".join(f"const {k}={json.dumps(x, ensure_ascii=False)};" for k, x in v.items())
    code = f"const g=require({json.dumps(str(GS))});{pre}process.stdout.write(JSON.stringify({expr}));"
    return json.loads(subprocess.run(["node", "-e", code], capture_output=True, text=True, check=True).stdout)


def plan(tasks, pages, state):
    return js("g.notionPlan(T,P,S,M)", T=tasks, P=pages, S=state, M=PEOPLE)


def test_new_sheet_task_is_created_in_notion():
    out = plan([task("t1", "시장 조사", "정이", "todo", "2026-12-21", "2026-12-27")], [], {})
    c = out["creates"][0]
    assert c["id"] == "t1"
    assert c["props"]["담당자"]["people"] == [{"id": "u-1"}]
    assert c["props"]["마감일"]["date"] == {"start": "2026-12-21", "end": "2026-12-27"}
    assert c["props"]["상태"]["status"]["name"] == "제안"


def snap(page, title, nick="", start="", due="", st="todo"):
    return {"page": page, "title": title, "nick": nick, "start": start, "due": due, "st": st}


def test_notion_changes_come_back_to_office():
    pg = page("p1", "시장 조사 (3종)", "완료", ["u-5"], {"start": "2026-12-28"})
    out = plan([task("t1", "시장 조사", "정이", "todo", "", "2026-12-27")], [pg], {"t1": snap("p1", "시장 조사", "정이", "", "2026-12-27")})
    assert out["pulls"] == [{"id": "t1", "fields": {"title": "시장 조사 (3종)", "nick": "일지매", "due": "2026-12-28", "st": "done"}}]
    assert out["patches"] == [] and out["state"]["t1"]["st"] == "done" and out["state"]["t1"]["nick"] == "일지매"


def test_office_wins_when_both_changed_and_pushes_its_changes():
    pg = page("p1", "노션 제목", "진행", ["u-5"], {"start": "2026-12-27"})
    out = plan([task("t1", "오피스 제목", "정이", "done", "", "2026-12-30")], [pg], {"t1": snap("p1", "원래 제목", "정이", "", "2026-12-27")})
    # 제목·상태는 둘 다 바뀜 → 오피스, 담당은 노션에서만 바뀜 → 가져옴, 마감은 오피스에서만 바뀜 → 노션에 씀
    assert out["pulls"] == [{"id": "t1", "fields": {"nick": "일지매"}}]
    props = out["patches"][0]["props"]
    assert props["업무명"]["title"][0]["text"]["content"] == "오피스 제목"
    assert props["상태"]["status"]["name"] == "완료" and props["마감일"]["date"] == {"start": "2026-12-30"}
    assert "담당자" not in props


def test_unknown_notion_person_is_left_alone():
    pg = page("p1", "킥오프", "제안", ["u-9"])
    out = plan([task("t1", "킥오프", "정이")], [pg], {"t1": snap("p1", "킥오프", "정이")})
    assert out["pulls"] == [] and out["patches"] == []


def test_no_patch_when_same_and_select_status():
    pg = page("p1", "킥오프", "진행", ["u-5"], {"start": "2026-12-24"}, stype="select")
    out = plan([task("t1", "킥오프", "일지매", "doing", "", "2026-12-24")], [pg], {"t1": snap("p1", "킥오프", "일지매", "", "2026-12-24", "doing")})
    assert out["patches"] == [] and out["pulls"] == [] and out["creates"] == []
    out = plan([task("t1", "킥오프", "일지매", "done", "", "2026-12-24")], [pg], {"t1": snap("p1", "킥오프", "일지매", "", "2026-12-24", "doing")})
    assert out["patches"][0]["props"] == {"상태": {"select": {"name": "완료"}}}


def test_notion_only_task_is_imported_without_real_name():
    pg = page("aaaa-bbbb-cccc-dddd-eeee11112222", "QA 기준", "제안", ["u-9"])
    out = plan([], [pg, page("p9", "지운 것", in_trash=True)], {})
    assert len(out["imports"]) == 1
    imp = out["imports"][0]
    assert imp["title"] == "QA 기준" and imp["nick"] == "" and imp["id"] == "n11112222"
    assert "실명" not in json.dumps(out, ensure_ascii=False)


def test_deleted_notion_page_is_not_recreated():
    out = plan([task("t1", "시장 조사")], [], {"t1": snap("gone", "시장 조사")})
    assert out["creates"] == [] and out["patches"] == []


def test_meeting_blocks_skip_private_columns():
    p = {"summary": ["방향 합의"], "decisions": ["디펜스 장르"], "todos": [{"who": "정이", "what": "시장 조사", "due": "2026-12-27"}],
         "company": [["넥슨", "면접"]], "question": [["자소서 질문"]]}
    blocks = js("g.notionMeetingBlocks(P,'https://example.com/x')", P=p)
    s = json.dumps(blocks, ensure_ascii=False)
    assert "방향 합의" in s and "시장 조사 (~2026-12-27)" in s
    assert "넥슨" not in s and "자소서" not in s


def test_nick_without_notion_user_is_not_cleared():
    pg = page("p1", "모집 공고", "제안", [])
    out = plan([task("t1", "모집 공고", "사업PM될래용")], [pg], {"t1": snap("p1", "모집 공고", "사업PM될래용")})
    assert out["pulls"] == [] and out["patches"] == []
