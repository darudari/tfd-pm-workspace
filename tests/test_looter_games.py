import datetime as dt

import pytest

import looter_games as m

NAMES = {353880: "약탈 슈팅", 19: "액션", 12095: "선정적 콘텐츠"}


def row(app, name, tags, date="2024년 6월 30일", price='data-price-final="0"'):
    return (f'<a href="x" data-ds-appid="{app}" data-ds-tagids="[{tags}]"><span class="title">{name}</span>'
            f'<div class="search_released responsive_secondrow"> {date} </div><div {price}></div></a>')


def test_parse_keeps_only_released_looter_shooters():
    page = "".join([
        row(m.OURS, "퍼스트 디센던트", "12095,353880,19"),       # 우리 게임은 성인 태그가 있어도 남긴다
        row("1", "성인 게임", "12095,353880"),
        row("2", "태그 없음", "19"),
        row("3", "출시 예정", "353880", date="출시 예정"),
        row("4", "A &amp; B", "353880,19", price='class="discount_original_price">₩ 20,000</div><div data-price-final="1000000"'),
    ])
    games = m.parse(page, NAMES)
    assert [g["id"] for g in games] == [m.OURS, "4"]
    assert games[0]["price"] == 0 and games[0]["date"] == "2024-06-30"
    assert games[1]["name"] == "A & B" and games[1]["price"] == 20000   # 할인 중이면 할인 전 값


def test_search_reads_every_page():
    def fetch(url):
        return {"total_count": 150, "results_html": row("1" if "start=0&" in url else "2", "A", "353880")}

    assert [g["id"] for g in m.search(NAMES, fetch, pause=0)] == ["1", "2"]


def test_patient_waits_only_when_steam_says_too_many():
    calls = []

    def fetch(url, error="HTTP 429 x"):
        calls.append(url)
        if len(calls) < 3:
            raise RuntimeError(error)
        return "ok"

    assert m.patient("u", fetch, waits=(0, 0, 0)) == "ok" and len(calls) == 3
    calls.clear()
    with pytest.raises(RuntimeError):
        m.patient("u", lambda u: fetch(u, "HTTP 404 x"), waits=(0, 0, 0))
    assert len(calls) == 1


def test_english_name_is_optional():
    games = [{"id": "1", "name": "보더랜드"}, {"id": "2", "name": "Warframe"}]
    m.english(games, lambda u: {"response": {"store_items": [{"appid": 1, "name": "Borderlands"}, {"appid": 2, "name": "Warframe"}]}})
    assert games[0]["en"] == "Borderlands" and "en" not in games[1]

    def broken(url):
        raise RuntimeError("HTTP 500")
    m.english([{"id": "3", "name": "C"}], broken)


def test_medians_use_1000_reviews_and_skip_missing_ccu():
    rows = [(10, 50, 1000), (None, 70, 5000), (30, 90, 2000), (0, 10, 999)]    # 마지막은 고를 수만 있고 중앙값에는 안 들어간다
    g = [{"id": str(i), "ccu": c, "pos": p, "reviews": r} for i, (c, p, r) in enumerate(rows)]
    out = m.build(g, 9, dt.datetime(2026, 12, 22, 21, 23))
    assert out["median"] == {"ccu": 20, "pos": 70, "reviews": 2000}
    assert out["ccu_n"] == 2 and out["rated"] == 3 and len(out["games"]) == 4 and out["games"][0]["reviews"] == 5000
