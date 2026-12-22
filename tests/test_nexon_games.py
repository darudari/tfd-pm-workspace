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


def market(url, headers=None):
    row = lambda d, p: {"date_update": d, "item_name": "인챈트 스크롤", "average_price": p, "min_price": p - 1, "max_price": p + 1, "item_option": {"suffix_enchant_preset_1": "집념"}}
    if m.urllib.parse.quote("인챈트 스크롤") not in url:
        return {"item": [], "next_cursor": None}
    if "cursor=" in url:
        return {"item": [row("2026-12-16T02:00:00Z", 30)], "next_cursor": None}
    return {"item": [row("2026-12-15T14:00:00Z", 10), row("2026-12-15T16:00:00Z", 20)], "next_cursor": "다음"}


def test_heroes_market_is_one_row_per_day_and_first_day_is_not_overwritten(tmp_path):
    rows = m.market_rows(market, pause=0)
    assert rows[1:] == [["2026-12-15", "인챈트 스크롤", "", "집념", 1, 10, 9, 11], ["2026-12-16", "인챈트 스크롤", "", "집념", 2, 25, 19, 31]]   # 한국 날짜 기준
    old = [rows[0], ["2026-12-15", "인챈트 스크롤", "", "집념", 24, 99, 9, 99], ["2026-12-16", "인챈트 스크롤", "", "집념", 1, 1, 1, 1]]
    m.save(tmp_path, old, lambda d: True)
    m.save_market(rows, tmp_path)
    assert (tmp_path / "2026-12.csv").read_text(encoding="utf-8").splitlines()[1:] == ["2026-12-15,인챈트 스크롤,,집념,24,99,9,99", "2026-12-16,인챈트 스크롤,,집념,2,25,19,31"]


def test_auction_is_kept_by_month_without_raw_rows(tmp_path):
    m.save(tmp_path / "mabinogi", [["date"], ["2026-11-30"]], lambda d: True)
    out, errors = m.build({}, {"NEXON_KEY_MABINOGI": "k"}, NOW, fake, pause=0, market=tmp_path)
    text = (tmp_path / "mabinogi" / "2026-12.csv").read_text(encoding="utf-8")
    assert not errors and text.splitlines()[1:] == ["2026-12-22,21:43,종류,보석,2,4,400,100"]   # 5건이 안 되는 아이템은 빠진다
    assert "거래번호" not in text and "비밀 이름" not in text and (tmp_path / "mabinogi" / "2026-11.csv").exists()


def test_market_failure_does_not_lose_notices(tmp_path):
    def half(url, headers):
        if "marketplace" in url:
            raise RuntimeError("HTTP 500")
        return fake(url, headers)
    out, errors = m.build({}, {"NEXON_KEY_HEROES": "k"}, NOW, half, pause=0, market=tmp_path)
    assert out["games"][0]["at"] == "2026-12-22 21:43" and len(errors) == 1
