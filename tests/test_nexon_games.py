import datetime as dt
import json

import nexon_games as m

NOW = dt.datetime(2026, 12, 22, 21, 43, tzinfo=m.KST)
KEYS = {g["key"]: "k" for g in m.GAMES}


def fake(url, headers):
    assert headers == {"x-nxopen-api-key": "k"}
    if "auction" in url:
        row = {"item_name": "켈틱 원석", "item_display_name": "비밀 이름", "auction_item_category": "보석", "item_count": 2,
               "auction_price_per_unit": 100, "auction_buy_id": "거래번호", "date_auction_buy": "2026-12-22T12:00:00Z"}
        return {"auction_history": [row], "next_cursor": None if "cursor=" in url else "다음"}
    field = {"update": "update_notice", "patch": "patch_notice", "event": "event_notice", "cashshop": "cashshop_notice"}[url.rsplit("-", 1)[1]]
    return {field: [{"title": " 겨울  업데이트 ", "url": "https://maplestory.nexon.com/1", "notice_id": 1, "date": "2026-12-17T20:00:00Z",
                     "date_event_end": "2027-01-20T23:59+09:00", "contents": "본문"}]}


def test_collects_four_games_without_raw_rows():
    out, errors = m.build({}, KEYS, NOW, fake, pause=0)
    assert not errors and [g["id"] for g in out["games"]] == ["maplestory", "maplestorym", "heroes", "mabinogi"]
    n = out["games"][0]["event"][0]
    assert n["title"] == "겨울 업데이트" and n["date"] == "2026-12-18" and n["end"] == "2027-01-20"   # UTC는 한국 날짜로 바꾼다
    a = out["games"][3]
    assert (a["trades"], a["gold"], a["partial"]) == (2, 400, False)
    assert a["cats"] == [["보석", 2, 400]] and a["items"] == [["켈틱 원석", 2, 100]] and a["days"] == [["2026-12-22", 2, 400]]
    text = json.dumps(out, ensure_ascii=False)
    assert not any(w in text for w in ("거래번호", "비밀 이름", "본문"))


def test_never_calls_user_data_apis():
    urls = []
    m.build({}, KEYS, NOW, lambda url, headers: urls.append(url) or fake(url, headers), pause=0)
    assert urls and not any(w in u for u in urls for w in ("character", "guild", "ranking", "union", "horn-bugle", "user", "/id"))


def test_missing_key_skips_and_failure_keeps_recent_data_only():
    def broken(url, headers):
        raise RuntimeError("HTTP 400")
    old = {"games": [{"id": "maplestory", "at": "2026-12-20 21:43"}, {"id": "heroes", "at": "2026-11-20 21:43"}]}
    out, errors = m.build(old, KEYS, NOW, broken)
    assert [g["id"] for g in out["games"]] == ["maplestory"] and len(errors) == 4
    assert m.build({}, {}, NOW, broken) == ({"games": []}, [])


def test_only_nexon_links():
    assert m.safe_url("https://maplestory.nexon.com/a")
    assert not m.safe_url("javascript:alert(1)") and not m.safe_url("https://evilnexon.com/a")


def test_auction_days_keep_30_days_and_one_row_per_day():
    old = {"days": [["2026-11-22", 1, 1], ["2026-11-23", 2, 2], ["2026-12-22", 9, 9]]}
    days = m.auction(lambda p: fake(p, {"x-nxopen-api-key": "k"}), old, "2026-12-22", pause=0)["days"]
    assert days == [["2026-11-23", 2, 2], ["2026-12-22", 2, 400]]


def test_reads_dates_written_only_in_titles():
    n = m.notice({"title": "로얄 헤어&amp;성형 (12/10 ~ 1/7)", "date": "2026-12-09T03:00:00Z"})
    assert (n["title"], n["start"], n["end"]) == ("로얄 헤어&성형", "2026-12-10", "2027-01-07")
    n = m.notice({"title": "루나 쁘띠 펫 안내 (12/10 ~ )", "date": "2026-12-09T03:00:00Z"})
    assert (n["start"], n["end"]) == ("2026-12-10", "")
    assert m.notice({"title": "(수정)7/9(목) 패치노트", "date": "2026-07-08T03:00:00Z"})["date"] == "2026-07-09"
    assert m.notice({"title": "1/1(금) 패치노트", "date": "2026-12-31T03:00:00Z"})["date"] == "2027-01-01"
    assert m.notice({"title": "행사 (12/3 ~ 1/6)", "date": "2026-12-03T03:00:00Z", "date_event_end": "2027-02-01T00:00+09:00"})["end"] == "2027-02-01"   # API 값이 먼저


def test_test_server_posts_are_not_updates():
    rows = [{"title": "12/17(목) 정식 서버 변경점 안내", "date": "2026-12-17T03:00:00Z"}, {"title": "12/4(금) 테스트 서버 업데이트 변경점 안내", "date": "2026-12-04T03:00:00Z"}]
    game = {"id": "heroes", "paths": {"update": ("notice-patch", "patch_notice")}}
    assert len(m.notices(game, lambda p: {"patch_notice": rows})["update"]) == 1
