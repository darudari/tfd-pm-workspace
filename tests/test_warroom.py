"""라이브 이벤트 작전방 테스트.  실행: python -m pytest tests -q"""
import datetime as dt
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import warroom as W  # noqa: E402

TODAY = dt.date(2026, 12, 16)
FULL = "복귀 유저 대상 패스, 9,900원, 2/4부터 7일, 목표는 복귀 유저 동접 +10%"


def test_parse_brief_fills_fields():
    b = W.parse_brief("@AI 설 연휴 복귀 유저 패키지", today=TODAY)
    assert b["title"] == "설 연휴 복귀 유저 패키지"
    assert (b["kind"], b["target"], b["season_tag"]) == ("번들", "복귀", "설")
    b = W.parse_brief(FULL, b, today=TODAY)
    assert b["kind"] == "패스" and b["title"] == "설 연휴 복귀 유저 패스"  # 형식을 바꾸면 이름도
    assert (b["price"], b["start"], b["days"]) == (9900, "2027-02-04", 7)
    assert b["goal"] == "복귀 유저 동접 +10%"
    assert W.missing(b) == []


def test_clarify_asks_missing_in_order_max_three():
    q = W.clarify(W.parse_brief("설 연휴 이벤트"))
    assert len(q) == 3 and q[0].startswith("상품 형식")


def test_find_cases_cites_source_and_date():
    r = W.find_cases(W.parse_brief("복귀 유저 번들"))
    assert r["found"] and len(r["cases"]) == 3
    assert all(c["kind"] == "번들" and c["lessons"] for c in r["cases"])
    assert r["as_of"] and r["source"]
    assert "패스" in r["insight"]  # 번들은 동접이 줄었다 -> 패스형 제안 (판단)


def test_find_cases_says_none_instead_of_guessing():
    r = W.find_cases(W.parse_brief("설 연휴 이벤트"))
    assert not r["found"] and "없음" in r["note"]


def test_go_no_go_blocks_without_info_and_warns_on_risks():
    assert W.go_no_go(W.parse_brief("설 연휴 이벤트"), today=TODAY)["verdict"] == "보류"
    b = W.parse_brief("복귀 유저 번들 성장 재료 부스트, 9,900원, 2/4부터 7일, 목표는 동접 +10%", today=TODAY)
    g = W.go_no_go(b, today=TODAY)
    assert g["verdict"] == "조건부 출시"
    names = {c["name"] for c in g["checks"] if c["status"] == "주의"}
    assert {"상품 형식", "성능 상품"} <= names
    assert "사업PM" in g["decider"]


def test_go_no_go_finds_schedule_conflict():
    b = W.parse_brief("기존 유저 패스, 9,900원, 12/15부터 7일, 목표는 동접 +5%", today=dt.date(2026, 12, 1))
    g = W.go_no_go(b, today=dt.date(2026, 12, 1))
    c = next(c for c in g["checks"] if c["name"] == "일정 충돌")
    assert c["status"] == "주의" and "1.4.12" in c["why"]


def test_dept_views_and_price_change_sends_only_delta():
    b = W.parse_brief(FULL, today=TODAY)
    v = W.dept_views(b)
    assert set(v) == set(W.DEPTS)
    assert any("D-7" in x for x in v["개발"]["items"])
    d = W.dept_views(b, {"field": "price", "old": 9900, "new": 14900})
    assert all("14,900" in " ".join(d[k]["items"]) for k in W.DEPTS)
    assert "가격 변경 승인" in d["경영진"]["approval"]
    assert len(d["개발"]["items"]) <= 2  # 바뀐 부분만


def test_rules_speak_approve_share():
    assert W.should_speak("mention") and W.should_speak("price_change") and W.should_speak("deadline_eve")
    assert W.should_speak("breakdown")
    assert not W.should_speak("message")
    room = W.Room(today=TODAY)
    assert room.post("개발", "일정 다음 주에 볼게요", mentioned=False) is None  # 안 부르면 조용히
    out = room.post("사업PM", "설 연휴 " + FULL)
    assert out["views"] and len(out["pending"]) == 2
    assert not room.can_send("price") and not room.can_send("external_notice")
    with pytest.raises(PermissionError):
        room.approve(out["pending"][0]["id"], "AI")
    ch = room.post("사업PM", "가격 14,900원으로", mentioned=False)  # 가격 변경은 부르지 않아도 말한다
    assert ch["event"] == "price_change"
    pid = next(p["id"] for p in ch["pending"] if p["kind"] == "price_change")
    room.approve(pid, "사업PM")
    assert room.can_send("price") and not room.can_send("external_notice")
    room.post("사업PM", "확인")  # 다시 불러도 승인된 것을 또 묻지 않는다
    assert room.can_send("price")
    ok, why = W.can_share({"name": "경영진 방", "private": True}, {"name": "tfd-warroom"})
    assert not ok and "비공개" in why
    assert room.log and all({"at", "who", "what"} <= set(x) for x in room.log)


def test_deadline_eve_only_on_that_day():
    room = W.Room(today=TODAY)
    room.post("사업PM", FULL)
    assert room.tick(dt.date(2027, 1, 27))["event"] == "deadline_eve"
    assert room.tick(dt.date(2027, 1, 26)) is None


def test_register_case_then_found(tmp_path, monkeypatch):
    monkeypatch.setattr(W, "REGISTERED", tmp_path)
    room = W.Room(today=TODAY)
    room.post("사업PM", "설 연휴 " + FULL)
    d = room.register_case("사업PM", "복귀 유저 동접 +12%", ["복귀 조건은 30일이 적당"])
    assert (tmp_path / f"{d['id']}.json").exists()
    r = W.find_cases(W.parse_brief("추석 복귀 유저 패스"))
    assert r["cases"][0]["origin"] == "registered"


def test_room_roundtrip_json():
    room = W.Room(today=TODAY)
    room.post("사업PM", FULL)
    r2 = W.Room.from_json(room.to_json())
    assert r2.brief == room.brief and r2.pending == room.pending


def test_demo_runs():
    d = W.demo()
    assert d["steps"][1]["silent"] and d["steps"][1]["out"] is None
    assert any(s["out"] and s["out"].get("event") == "price_change" for s in d["steps"])
    assert "예시" in d["note"]


# ---- 어긋남 감지 (ProACT 축소 구현)

def test_breakdown_eval_all_pass():
    r = W.eval_breakdowns()
    assert r["speak"]["n"] == r["silent"]["n"] == 8  # 말할 때 · 조용할 때 반반
    bad = [x for x in r["rows"] if not x["ok"]]
    assert not bad, bad


def test_breakdown_message_has_no_labels_and_is_logged():
    room = W.Room(today=TODAY)
    room.post("사업PM", "설 연휴 " + FULL)
    out = room.post("마케팅", "번들로 바꾸죠", mentioned=False)
    assert out["event"] == "breakdown" and out["type"] == "conflict"
    text = W.render(out)
    assert text == out["text"] and out["label"] not in text and out["skill"] not in text  # 화면 글엔 진단 이름 없음
    assert "패스" in text and "번들" in text  # 근거(누가 무엇을)가 글 안에 있다
    assert any(x["what"] == "어긋남 감지" for x in room.log)
    assert room.post("사업PM", "아니요 패스요", mentioned=False) is None  # 같은 충돌은 두 번 말하지 않는다
    r2 = W.Room.from_json(room.to_json())
    assert r2.said == room.said and r2.turns == room.turns


def test_slack_quiet_thread_message(tmp_path, monkeypatch):
    import slack_agent as A
    monkeypatch.setattr(W, "STATE", tmp_path)
    A.warroom_handle("C1", "t1", "U1", "작전방 설 연휴 " + FULL, is_root=True)
    assert A.warroom_handle("C1", "t1", "U2", "일정 다음 주에 볼게요", is_root=False, mentioned=False)[0] == ""
    said = A.warroom_handle("C1", "t1", "U2", "그대로 확정하고 공지 올리죠", is_root=False, mentioned=False)[0]
    assert "승인" in said


# ---- 부서 문서 · 변경 파급 · 역할 화면

def _ready_room():
    room = W.Room(today=TODAY)
    room.post("사업PM", "설 연휴 " + FULL)
    return room


def test_docs_made_on_confirm_and_all_match():
    room = _ready_room()
    assert set(room.docs) == {d[0] for d in W.DOCS}
    assert all(d["status"] == "ok" and not d["issues"] for d in room.docs.values())


def test_mismatch_detects_price_date_target():
    b = W.parse_brief("설 연휴 " + FULL, today=TODAY)
    assert W.doc_mismatches("notice", "복귀 유저 대상 2/4~2/10 판매. 가격 9,900원", b) == []
    assert W.doc_mismatches("notice", "복귀 유저 대상 2/4~2/10 판매. 가격 14,900원", b)[0]["field"] == "가격"
    assert W.doc_mismatches("patch", "2/5 업데이트 (2/5~2/11)", b)[0]["found"] == "2/5"
    assert W.doc_mismatches("macro", "신규 유저 대상, 가격 9,900원", b)[0]["field"] == "대상"
    assert W.doc_mismatches("settle", "정산 단가 미정", b)[0]["found"] == "없음"


def test_price_change_impact_then_fix_silently_then_gate():
    room = _ready_room()
    out = room.post("사업PM", "가격 14,900원으로", mentioned=False)
    hit = {h["id"] for h in out["impact"]}
    assert hit == {"shop", "notice", "macro", "creative", "settle"}  # 패치노트는 가격이 없어 영향 없음
    assert room.edit_doc("개발", "shop", "가격 14,900원 · 판매 2/4~2/10 · 대상 복귀 유저") is None  # 맞으면 조용히
    assert room.docs["shop"]["status"] == "done"
    m = room.edit_doc("운영/CS", "notice", "복귀 유저 2/4~2/10 판매, 가격 9,900원")
    assert m["event"] == "doc_mismatch" and "9,900원" in m["text"] and "14,900원" in m["text"]
    assert W.should_speak(m["event"])
    assert not room.gate()["open"] and room.check_gate() is None
    for doc, txt in [("notice", "복귀 유저 2/4~2/10 판매, 가격 14,900원"), ("macro", "복귀 유저 대상, 가격 14,900원"),
                     ("creative", "2/4 오픈 14,900원"), ("settle", "정산 단가 14,900원")]:
        assert room.edit_doc("x", doc, txt) is None
    assert room.gate()["docs_left"] == [] and room.gate()["approvals_left"]
    for p in [p for p in room.pending if p["status"] == "승인 대기"]:
        room.approve(p["id"], "사업PM")
    g = room.check_gate()
    assert g["event"] == "gate_open" and room.check_gate() is None  # 열리는 순간 한 번만


def test_role_views_differ():
    room = _ready_room()
    room.post("사업PM", "가격 14,900원으로", mentioned=False)
    v = {r: room.role_view(r) for r in W.ROLES}
    assert v["개발"]["docs"] == ["shop", "patch"] and any("수정 필요" in x for x in v["개발"]["items"])
    assert v["경영진"]["approvals"] and any("예상 영향" in x for x in v["경영진"]["items"])
    assert not v["마케팅"]["approvals"]
    with pytest.raises(ValueError):
        room.role_view("인사")


def test_demo_change_frames():
    d = W.demo_change()
    ev = [f["out"]["event"] for f in d["frames"] if f["out"]]
    assert ev.count("doc_mismatch") == 2 and ev[-1] == "gate_open" and "price_change" in ev
    assert d["frames"][-1]["board"]["gate"]["open"]
    assert set(d["frames"][-1]["roles"]) == set(W.ROLES)


def test_room_json_keeps_docs():
    room = _ready_room()
    assert W.Room.from_json(room.to_json()).docs == room.docs


def test_demo_room_depts_change_differently():
    r = W.demo_room()
    f = r["frames"]
    assert set(r["agents"]) == {"case", "plan", "check"}
    assert r["depts"] == ["개발", "운영/CS", "마케팅", "경영진"]
    k = next(i for i, x in enumerate(f) if x["label"] == "가격 변경")
    items = [tuple(f[k]["panels"][d]["items"]) for d in r["depts"]]
    assert len(set(items)) == 4 and all(f[k]["panels"][d]["kind"] == "change" for d in r["depts"])
    assert any(a.get("alert") for x in f for a in x["ai"] if a["agent"] == "check")
    assert f[-1]["gate"]["open"] and not f[k]["gate"]["open"]
