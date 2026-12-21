import json
import pathlib
import subprocess

ROOT = pathlib.Path(__file__).resolve().parent.parent
GS = ROOT / "apps_script" / "notion_tasks.gs"


def page(pid, title, status="제안", people=(), due=None, start=None, stype="status", **kw):
    props = {
        "업무명": {"type": "title", "title": [{"plain_text": title}]},
        "상태": {"type": stype, stype: {"name": status}},
        "담당자": {"type": "people", "people": list(people)},
        "마감일": {"type": "date", "date": due},
    }
    if start:
        props["시작일"] = {"type": "date", "date": start}
    return dict({"id": pid, "properties": props, "last_edited_time": "2026-12-22T03:00:00.000Z"}, **kw)


def rows(pages, people, by_nick):
    code = f"const g=require({json.dumps(str(GS))});process.stdout.write(JSON.stringify(g.notionTaskRows(" \
           f"{json.dumps(pages, ensure_ascii=False)},{json.dumps(people, ensure_ascii=False)},{json.dumps(by_nick, ensure_ascii=False)})));"
    return json.loads(subprocess.run(["node", "-e", code], capture_output=True, text=True, check=True).stdout)


BY_NICK = {"정이": "m2", "일지매": "m5", "사업PM될래용": "admin"}
PEOPLE = {"홍길동": "정이", "user-5": "일지매"}


def test_maps_people_to_nick_and_drops_real_name():
    out = rows([page("aaaa-bbbb-1111-2222-333344445555", "시장 조사", "진행", [{"id": "u1", "name": "홍길동"}], {"start": "2026-12-27"})], PEOPLE, BY_NICK)
    t = out[0]
    assert t["who"] == "m2" and t["nick"] == "정이" and t["status"] == "doing" and t["due"] == "2026-12-27"
    assert "홍길동" not in json.dumps(out, ensure_ascii=False)
    assert t["id"].startswith("n") and len(t["id"]) == 11


def test_unknown_person_is_unassigned():
    out = rows([page("p2", "QA 기준", people=[{"id": "zz", "name": "모르는 사람"}])], PEOPLE, BY_NICK)
    assert out[0]["who"] == "" and out[0]["nick"] == "" and out[0]["status"] == "todo"


def test_status_select_dates_and_trash():
    pages = [page("p3", "킥오프", "완료", [{"id": "user-5"}], {"start": "2026-12-21", "end": "2026-12-24"}, stype="select"),
             page("p4", "지운 일감", in_trash=True),
             page("p5", "", "제안")]
    out = rows(pages, PEOPLE, BY_NICK)
    assert len(out) == 1
    t = out[0]
    assert t["who"] == "m5" and t["status"] == "done" and t["start"] == "2026-12-21" and t["due"] == "2026-12-24" and t["done_at"] == "2026-12-22"
