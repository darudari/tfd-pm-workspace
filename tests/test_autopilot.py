"""사람이 안 봐도 굴러가야 하는 자동 작업들의 회귀 테스트 (네트워크·AI 호출 없음).

- 패치 일정 공지 -> 달력 자동 등록, 연기·실제 배포일 바로잡기, 중복 줄 정리
- 큰 업데이트 패치노트 -> 업데이트 목록에 덧붙이기 (지우지 않음)
- 새 방송 채팅 자동 번역: 가짜 AI 응답으로 분(minute) 검증·길이 자르기·이미 옮긴 방송 건너뛰기
- 에이전트: 오래된 라이브 값은 '지금'으로 쓰지 않음, 화면에 넘치는 글은 다시 쓰게 함, 새 패치노트가 오면 같은 날도 다시 씀
- 워크플로: 주간 리포트가 화면 파일을 직접 올리지 않음(동시 커밋 충돌 원인), 매일 수집이 달력·위험도를 갱신
"""
import datetime as dt
import json
from pathlib import Path

import patch_calendar as pc
import pm_agent
import stream_translate as st

ROOT = Path(__file__).resolve().parent.parent
UTC = dt.timezone.utc


def posted(s):
    return dt.datetime.fromisoformat(s).replace(tzinfo=UTC)


def item(title, when, body=""):
    return {"title": title, "_posted": posted(when), "contents": body, "gid": "g" + when}


# ---------- 패치 달력
def test_schedule_date_wednesday_is_next_day_in_korea():
    assert pc.schedule_date("Patch 1.4.12 Schedule for December 16 (Wed)", posted("2026-12-15T07:02")) == \
        ("1.4.12", dt.date(2026, 12, 17))


def test_schedule_date_thursday_stays():
    assert pc.schedule_date("Patch 1.4.4 Schedule for October 1 (Thu)", posted("2026-09-29T07:00")) == \
        ("1.4.4", dt.date(2026, 10, 1))


def test_schedule_date_january_posted_in_december_is_next_year():
    v, d = pc.schedule_date("Update 1.5.0 Schedule for January 13 (Wed)", posted("2026-12-30T07:00"))
    assert (v, d) == ("1.5.0", dt.date(2027, 1, 14))


def test_schedule_date_ignores_other_titles():
    assert pc.schedule_date("(Updated) Server Maintenance Notice (12.09(Wed) 21:00 – 12.10(Thu) 07:00 PST)",
                            posted("2026-12-08T05:00")) is None


def test_calendar_adds_new_patch_and_removes_duplicates():
    cal = [{"date": "2026-12-24", "name": "크리스마스 이브", "kind": "holiday", "source": "달력"},
           {"date": "2026-12-24", "name": "크리스마스 이브", "kind": "holiday", "source": "달력"}]
    rows, notes = pc.update_calendar([item("Patch 1.4.13 Schedule for December 30 (Wed)", "2026-12-28T07:00")], cal)
    assert [r["name"] for r in rows] == ["크리스마스 이브", "1.4.13 패치 (KST)"]
    assert rows[1]["date"] == "2026-12-31" and rows[1]["kind"] == "patch"
    assert notes == ["달력 추가 1.4.13 2026-12-31"]


def test_calendar_moves_delayed_patch_to_real_release_day():
    cal = [{"date": "2026-12-31", "name": "1.4.13 패치 (KST)", "kind": "patch", "source": "Steam 일정 공지 'x'"}]
    rows, notes = pc.update_calendar(
        [item("The First Descendant Patch 1.4.13", "2027-01-07T07:05", "x" * 4000)], cal)
    assert rows[0]["date"] == "2027-01-07"
    assert "수정" in notes[0]


def test_calendar_keeps_release_day_when_old_schedule_seen_again():
    cal = []
    rows, _ = pc.update_calendar([item("Patch 1.4.10 Schedule for November 25 (Wed)", "2026-11-24T07:00"),
                                  item("The First Descendant Patch 1.4.10", "2026-11-26T07:05", "x" * 4000)], cal)
    assert [(r["date"], r["name"]) for r in rows] == [("2026-11-26", "1.4.10 패치 (KST)")]


def test_short_hotfix_and_schedule_are_not_releases():
    assert pc.release("The First Descendant Hotfix 1.4.11b", "x" * 4000) is None
    assert pc.release("The First Descendant Patch 1.4.12", "short") is None
    assert pc.release("Patch 1.4.12 Schedule for December 16 (Wed)", "x" * 4000) is None


def test_updates_list_only_appends_big_updates(tmp_path, monkeypatch):
    monkeypatch.setattr(pc, "NOTES", tmp_path)
    ups = [{"version": "1.4.11", "posted_utc": "2026-12-10", "date": "2026-12-10", "title": "t", "gid": "1"}]
    items = [item("The First Descendant Patch 1.4.12", "2026-12-17T07:05", "x" * 4000),
             item("The First Descendant Update 1.5.0", "2027-01-14T05:00", "x" * 4000),
             item("(Revised) The First Descendant Update 1.5.0", "2027-01-15T05:00", "x" * 4000)]
    out, notes = pc.update_updates(items, ups)
    assert [u["version"] for u in out] == ["1.4.11", "1.5.0"]
    assert out[1]["date"] == "2027-01-14"
    assert (tmp_path / "1.5.0.json").exists()


def test_real_calendar_has_no_duplicate_rows():
    rows = pc.read(pc.CAL)
    keys = [(r["date"], r["name"], r["kind"]) for r in rows]
    assert len(keys) == len(set(keys))


# ---------- 방송 번역
def stream(vid, samples):
    return {"summary": {"video_id": vid, "title": "Live " + vid},
            "timeline": [{"minute": m, "samples": [t]} for m, t in samples]}


def fake(answer):
    calls = []

    def ask(prompt, system=None, temperature=0.3):
        calls.append(prompt)
        return "fake", answer
    ask.calls = calls
    return ask


def test_translate_keeps_only_real_minutes_and_trims():
    ask = fake({"lang": "영어", "title_ko": "테스트 방송",
                "pos": [[3, "좋아요"], [99, "없는 분"], ["x", "깨진 값"]], "neg": [[5, "가" * 200]]})
    r = st.translate(stream("a", [(3, "nice"), (5, "bad")]), ask)
    assert r["pos"] == [[3, "좋아요"]]
    assert r["neg"][0][0] == 5 and len(r["neg"][0][1]) == 80
    assert r["n"] == 2 and r["lang"] == "영어"
    assert "<chat>" in ask.calls[0] and "[3] nice" in ask.calls[0]


def test_translate_main_only_new_streams(tmp_path, monkeypatch):
    rep = tmp_path / "reports" / "20261218-120000"
    rep.mkdir(parents=True)
    (rep / "data.json").write_text(json.dumps({"generated": "20261218-120000", "streams": [
        stream("old", [(1, "a")]), stream("new", [(2, "b"), (4, "c")])]}), encoding="utf-8")
    out = tmp_path / "stream_tr.json"
    out.write_text(json.dumps({"streams": {"old": {"lang": "영어", "title_ko": "옛", "n": 1, "pos": [], "neg": []}}}),
                   encoding="utf-8")
    monkeypatch.setattr(st, "REPORTS", tmp_path / "reports")
    monkeypatch.setattr(st, "OUT", out)
    monkeypatch.setattr(st, "ROOT", tmp_path)
    ask = fake({"lang": "일본어", "title_ko": "새 방송", "pos": [[2, "재밌어요"]], "neg": []})
    assert st.main(ask=ask) == 0
    j = json.loads(out.read_text(encoding="utf-8"))
    assert len(ask.calls) == 1
    assert set(j["streams"]) == {"old", "new"} and j["streams"]["new"]["pos"] == [[2, "재밌어요"]]
    assert j["method"].startswith("AI가")


def test_translate_without_key_changes_nothing(tmp_path, monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setattr(st, "OUT", tmp_path / "none.json")
    assert st.main() == 0
    assert not (tmp_path / "none.json").exists()


def test_existing_translation_file_shape():
    j = json.loads((ROOT / "docs" / "pm-dashboard" / "stream_tr.json").read_text(encoding="utf-8"))
    for v in j["streams"].values():
        assert {"lang", "title_ko", "n", "pos", "neg"} <= set(v)


# ---------- 에이전트
def test_agent_live_tool_ignores_stale_check(monkeypatch):
    old = (dt.datetime.now(pm_agent.KST) - dt.timedelta(hours=5)).strftime("%Y-%m-%dT%H:%M")
    r = pm_agent.t_live({}, {"live": {"checked_at_kst": old, "lives": [{"title": "x"}]}})
    assert "진행 중 방송 수" not in r
    now = dt.datetime.now(pm_agent.KST).strftime("%Y-%m-%dT%H:%M")
    assert pm_agent.t_live({}, {"live": {"checked_at_kst": now, "lives": [{"title": "x"}]}})["진행 중 방송 수"] == 1


def test_agent_rejects_text_too_long_for_screen():
    out = {"summary": "가" * 120, "risks": [{"title": title, "text": "b", "reason": "출시 전 검토", "action": "검토안"} for title in ("a", "b", "c")], "judgment": "c", "level": "주의"}
    ok, bad = pm_agent.check(out, {}, {})
    assert not ok and bad == []
    out["summary"] = "짧은 요약이에요."
    assert pm_agent.check(out, {}, {})[0]


def test_agent_rewrites_same_day_when_new_patch_notes_arrive(monkeypatch, tmp_path):
    B = {"risk": {"latest": {"version": "1.4.12"}}, "warroom": {"calendar": []}}
    monkeypatch.setattr(pm_agent, "blocks", lambda: (B, {}))
    monkeypatch.setattr(pm_agent, "OUT", tmp_path / "agent.json")
    monkeypatch.setenv("GEMINI_API_KEY", "test")
    (tmp_path / "agent.json").write_text(json.dumps({"status": "ok", "date": pm_agent.today(), "version": "1.4.12",
                                                     "basis": "1.4.11"}), encoding="utf-8")
    called = []
    monkeypatch.setattr(pm_agent, "plan", lambda *a: called.append(1) or (_ for _ in ()).throw(RuntimeError("stop")))
    pm_agent.main()
    assert called, "패치노트 버전이 바뀌었는데 건너뜀"
    j = json.loads((tmp_path / "agent.json").read_text(encoding="utf-8"))
    assert j["status"] == "failed" and j["basis"] == "1.4.11"  # 실패하면 이전 글 유지


# ---------- 워크플로
def wf(name):
    return (ROOT / ".github" / "workflows" / name).read_text(encoding="utf-8")


def test_weekly_report_does_not_commit_dashboard_page():
    w = wf("weekly_report.yml")
    assert "docs/pm-dashboard/index.html" not in w and "make_pm_dashboard" not in w
    assert w.count("GEMINI_API_KEY") >= 2


def test_daily_collect_updates_calendar_and_risk():
    w = wf("collect.yml")
    for s in ("patch_calendar.py", "tfd_history.py --keep", "patch_risk.py", "config/warroom_calendar.csv"):
        assert s in w


def test_dashboard_translates_streams_and_deploys_even_if_push_fails():
    w = wf("dashboard.yml")
    assert "stream_translate.py" in w
    commit = w.split("- name: Commit")[1].split("- uses:")[0]
    assert "continue-on-error: true" in commit


def test_all_commit_loops_resolve_conflicts():
    for p in (ROOT / ".github" / "workflows").glob("*.yml"):
        t = p.read_text(encoding="utf-8")
        if "git push" in t:
            assert "-X theirs" in t, p.name


# ---------- 경쟁작 차트
def test_rival_chart_line_continues_through_award_period():
    import rival
    day = dt.date(2026, 11, 20)
    rows = {day + dt.timedelta(days=i): (8, 2) for i in range(40)}
    # 스팀 어워드 기간(11/23~12/1)이 끼어도 남은 날로 계산해 값이 나옴
    for i in range(20):
        s = rival.chart_share(rows, day + dt.timedelta(days=i), 14)
        assert s is not None and round(s[0]) == 20
    # 비교 통계용 share 는 여전히 그 기간을 빼고 계산하지 않음
    assert rival.share(rows, day, 14) is None


def test_page_title_and_report_link():
    h = (ROOT / "docs" / "pm-dashboard" / "index.html").read_text(encoding="utf-8")
    assert "<title>퍼스트 디센던트 · 업데이트 의사결정 AI 에이전트</title>" in h
    assert '<h1 class="lbgoal">업데이트 의사결정 AI 에이전트</h1>' in h
    lounge = (ROOT / "docs" / "pm-dashboard" / "lounge.js").read_text(encoding="utf-8")
    assert all(link in lounge for link in ("#dash", "#biz", "#overview", "#fdpm"))
    assert 'class="ofrep" href="#report"' in h
