import datetime as dt
import importlib
import json

m = importlib.import_module("steam_games")
m.RULES["store_gap"] = 0


def _paths(tmp_path, monkeypatch):
    for k in ("ROSTER", "CCU", "RANKS", "EVENTS", "REVIEWS", "ACH", "ACH_LATEST", "YT", "DAILY", "OUT", "SEEN"):
        monkeypatch.setattr(m, k, tmp_path / getattr(m, k).name)
    kr = tmp_path / "kr.csv"
    kr.write_text("appid,search,note\n1627720,Lies of P,네오위즈\n,Blue Archive,넥슨게임즈\n", encoding="utf-8")
    monkeypatch.setattr(m, "KR_LIST", kr)


def test_rules_lifecycle():
    r = {}
    t = "2026-12-01"
    ev = m.update_status(r, t, {"10": 5}, {"20": 3}, {"30"})
    assert {e["appid"]: e["event"] for e in ev} == {"10": "진입", "20": "진입", "30": "진입"}
    assert r["10"]["tiers"] == ["top"] and r["20"]["tiers"] == ["new"] and r["30"]["tiers"] == ["kr"]
    # 처음 본 '인기 신작'인데 출시 90일이 넘었으면 추적하지 않고 사건도 남기지 않는다
    r2 = {"40": {"appid": "40", "release": "2020-12-10", "status": "", "tiers": [], "last_top": "", "last_new": ""}}
    assert m.update_status(r2, t, {}, {"40": 1}, set()) == [] and r2 == {}
    r["20"]["release"] = "2026-11-20"
    # 신작이 동접 100위에 들어오면 '안착'
    ev = m.update_status(r, "2026-12-02", {"10": 6, "20": 90}, {"20": 2}, {"30"})
    assert [e["event"] for e in ev if e["appid"] == "20"] == ["안착"]
    # 순위표에서 빠지면 관찰 → 14일 지나면 이탈, 한국 게임은 그대로
    ev = m.update_status(r, "2026-12-03", {"20": 80}, {"20": 2}, {"30"})
    assert r["10"]["status"] == "watch" and [e["event"] for e in ev if e["appid"] == "10"] == ["관찰"]
    ev = m.update_status(r, "2026-12-20", {"20": 80}, {}, {"30"})
    assert r["10"]["status"] == "dropped" and r["30"]["status"] == "active"
    # 출시 90일 지나면 신작 졸업, 동접 100위면 계속 active
    assert r["20"]["tiers"] == ["top"]
    ev = m.update_status(r, "2026-12-21", {"10": 50, "20": 80}, {}, {"30"})
    assert [e["event"] for e in ev if e["appid"] == "10"] == ["재진입"]


def test_classify():
    assert m.kr_reason(["Round8 Studio"], ["NEOWIZ"]) == "NEOWIZ"
    assert m.kr_reason(["NEXON Games Co., Ltd."], []) == "NEXON Games Co., Ltd."
    assert m.kr_reason(["Valve"], ["Valve"]) == ""
    assert m.kr_reason(["Gravityless Studio"], []) == ""
    assert m.genre_group(["Action", "RPG"]) == "액션 RPG"
    assert m.genre_group(["Action", "Free To Play"], ["Online PvP"]) == "온라인 액션"
    assert m.genre_group(["Action"]) == "싱글 액션"
    assert m.genre_group(["Action", "Adventure", "Massively Multiplayer", "Free To Play"]) == "온라인 액션"  # PUBG
    assert m.genre_group(["Action", "Massively Multiplayer", "RPG"]) == "MMORPG"  # 로스트아크
    assert m.parse_release("18 Sep, 2023") == "2023-09-18" and m.parse_release("Coming soon") == ""
    s = m.achievement_summary([{"pct": 80}, {"pct": 60}, {"pct": 20}, {"pct": 15}])
    assert s["easiest"] == 80 and s["median"] == 40 and s["depth"] == 0.5 and s["drop_at"] == 2 and s["drop"] == 40


def test_daily_and_build(tmp_path, monkeypatch):
    _paths(tmp_path, monkeypatch)
    details = {
        "1627720": {"name": "Lies of P", "type": "game", "genres": [{"description": "Action"}, {"description": "RPG"}],
                    "developers": ["ROUND8 Studio"], "publishers": ["NEOWIZ"], "release_date": {"date": "18 Sep, 2023"}},
        "3557620": {"name": "Blue Archive", "type": "game", "is_free": True, "genres": [{"description": "RPG"}],
                    "developers": ["NEXON Games"], "publishers": ["NEXON"], "release_date": {"date": "28 Apr, 2025"}},
        "730": {"name": "Counter-Strike 2", "type": "game", "is_free": True, "genres": [{"description": "Action"}],
                "categories": [{"description": "Online PvP"}], "developers": ["Valve"], "publishers": ["Valve"],
                "release_date": {"date": "21 Aug, 2012"}},
        "999": {"name": "New Indie", "type": "game", "genres": [{"description": "Adventure"}],
                "developers": ["Someone"], "publishers": ["Someone"], "release_date": {"date": "1 Dec, 2026"}},
    }

    def fetch(url):
        if url.startswith(m.TERM_SEARCH):
            return {"items": [{"id": 3557620, "name": "Blue Archive"}]}
        if url == m.CHARTS:
            return {"response": {"ranks": [{"rank": 1, "appid": 730, "last_week_rank": 1, "peak_in_game": 1500000}]}}
        if url == m.NEW_SEARCH:
            return {"items": [{"name": "New Indie", "logo": "https://shared.cdn/store_item_assets/steam/apps/999/capsule.jpg"}]}
        if "appdetails" in url and "price_overview" in url:
            return {"1627720": {"success": True, "data": {"price_overview": {"final": 3990000, "initial": 5990000, "discount_percent": 33, "currency": "KRW"}}},
                    "999": {"success": True, "data": []}}
        if "appdetails" in url:
            a = url.rsplit("=", 1)[1]
            return {a: {"success": True, "data": details[a]}}
        if "GetWeeklyTopSellers" in url:
            return {"response": {"ranks": [{"rank": 7, "appid": 1627720}]}}
        if "GetAppReviews" in url:
            return {"response": {"query_summary": {"total_reviews": 100, "total_positive": 90, "total_negative": 10, "review_score_desc": "Very Positive"}}}
        if url.startswith(m.ACH_PCT):
            if url.endswith("730"):
                raise RuntimeError("HTTP 403")
            return {"achievementpercentages": {"achievements": [{"name": "A", "percent": "70.5"}, {"name": "B", "percent": 30}, {"name": "C", "percent": 5}]}}
        if url.startswith(m.PLAYERS):
            return {"response": {"player_count": 1000}}
        if "youtube" in url and "/search?" in url:
            return {"items": [{"id": {"videoId": "v1"}}]}
        if "youtube" in url and "/videos?" in url:
            return {"items": [{"id": "v1", "snippet": {"title": "<b>리뷰</b>", "channelTitle": "ch"},
                               "statistics": {"viewCount": "500", "likeCount": "50", "commentCount": "5"}}]}
        raise AssertionError(url)

    r = {}
    res = m.daily(r, "2026-12-19", fetch, env={"YOUTUBE_API_KEY": "x"})
    assert res["kr"] == 2 and res["top"] == 1 and res["new"] == 1
    assert r["3557620"]["tiers"] == ["kr"] and r["730"]["tiers"] == ["top"] and r["999"]["tiers"] == ["new"]
    assert r["1627720"]["price"]["final"] == 39900 and r["1627720"]["sellers"] == {"KR": 7, "US": 7}
    assert res["ach"] == 3 and res["yt"] == 4  # CS2 업적 실패해도 나머지 진행
    t = dt.datetime(2026, 12, 19, 10, tzinfo=m.KST)
    assert len(m.sample_ccu(r, "2026-12-19 10:00", lambda u: {"response": {"player_count": 1234}})) == 4
    out = m.build(r, t)
    g = {x["appid"]: x for x in out["games"]}
    assert g["1627720"]["name"] == "Lies of P" and g["1627720"]["group"] == "액션 RPG"
    assert g["1627720"]["ach"]["depth"] == round(30 / 70.5, 3) and g["1627720"]["reviews"]["pos"] == 90.0
    assert g["730"]["ach"] is None and g["730"]["ccu_now"] == 1234 and g["730"]["group"] == "온라인 액션"
    assert g["999"]["yt"]["top"][0]["title"] == "<b>리뷰</b>"  # 화면에서 escape 한다
    assert out["counts"]["kr"] == 2 and out["counts"]["new"] == 1
    assert json.loads(m.OUT.read_text(encoding="utf-8"))["built"] == "2026-12-19 10:00"


def _row(a, t):
    return f'<a href="x" data-ds-appid="{a}" class="search_result_row"><div class="search_released responsive_secondrow">\n  {t}  </div></a>'


def test_kr_new_releases(tmp_path, monkeypatch):
    """한국 회사 신작·출시 예정은 인기 순위와 상관없이 잡는다."""
    _paths(tmp_path, monkeypatch)
    monkeypatch.setattr(m, "SEEN", tmp_path / "seen.json")
    info = {
        "501": ("Tiny KR Indie", ["NEOWIZ"], "10 Dec, 2026", False),     # 최신 출시 훑기에서 발견 (인기 없음)
        "502": ("Foreign Indie", ["Someone"], "11 Dec, 2026", False),    # 한국 회사 아님
        "503": ("KR Upcoming", ["NEOWIZ"], "Q2 2027", True),             # 회사 검색 · 출시 예정
        "504": ("Old KR", ["NEOWIZ"], "1 Jan, 2020", False),             # 오래된 게임 → 안 넣음
    }
    calls = []

    def fetch(url):
        calls.append(url)
        if url.startswith(m.ROWS):
            if "publisher=NEOWIZ" in url and "comingsoon" in url:
                return {"results_html": _row("503", "Q2 2027")}
            if "publisher=NEOWIZ" in url:
                return {"results_html": _row("501", "10 Dec, 2026") + _row("504", "1 Jan, 2020")}
            if "start=0" in url:
                return {"results_html": _row("501", "10 Dec, 2026") + _row("502", "11 Dec, 2026")}
            return {"results_html": ""}
        if "appdetails" in url:
            a = url.rsplit("=", 1)[1]
            n, pubs, rel, soon = info[a]
            return {a: {"success": True, "data": {"name": n, "type": "game", "publishers": pubs, "developers": pubs,
                                                   "release_date": {"date": rel, "coming_soon": soon}}}}
        raise AssertionError(url)

    r = {"1627720": {"appid": "1627720", "tiers": ["kr"], "status": "active", "publishers": ["NEOWIZ"], "developers": ["ROUND8 Studio"]}}
    found = m.discover_kr_new(r, "2026-12-19", fetch)
    assert found == {"501", "503", "1627720"} or found == {"501", "503"}
    assert "504" not in r and "502" not in r and r["503"]["coming_soon"] and r["501"]["kr_auto"] == "NEOWIZ"
    seen = json.loads(m.SEEN.read_text(encoding="utf-8"))
    assert "502" in seen and "503" not in seen  # 출시 예정은 매일 다시 본다
    # 다음 날: 이미 본 게임은 정보를 다시 묻지 않는다
    calls.clear()
    m.discover_kr_new(r, "2026-12-20", fetch)
    assert not any("appdetails" in u and u.endswith("=502") for u in calls)
    # 상태: 출시 예정 발견 → 출시
    ev = m.update_status(r, "2026-12-20", {}, {}, {"501", "503", "1627720"})
    assert {e["appid"]: e["detail"] for e in ev}["503"] == "한국 회사 출시 예정 발견"
    info["503"] = ("KR Upcoming", ["NEOWIZ"], "21 Dec, 2026", False)
    r["503"]["details_at"] = "2026-12-20"
    m.fetch_details(r["503"], "2026-12-21", fetch)
    ev = m.update_status(r, "2026-12-21", {}, {}, {"501", "503", "1627720"})
    assert [e["event"] for e in ev if e["appid"] == "503"] == ["출시"]
