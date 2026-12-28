"""유료 상품 읽기: 네트워크와 제미나이 없이 표 읽기·검증·합치기를 확인한다."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import shop_bm  # noqa: E402


def table(rows):
    return "[table]" + "".join("[tr]" + "".join(f"[td][p]{c}[/p][/td]" for c in r) + "[/tr]" for r in rows) + "[/table]"


BODY = ("[h3][b]배틀패스[/b][/h3][p]- 이벤트 패스 '봄 패스'가 추가됩니다.[/p][p]ㄴ (KST) 2027.03.04(목) 16:00 ~ 2027.04.01(목) 15:59까지[/p]"
        "[p]프리미엄 업그레이드 1,000 칼리버[/p]"
        "[h3][b]상점[/b][/h3][p]ㄴ 아래 상품은 (KST) 2027.03.04(목) 17:00부터 판매합니다.[/p]"
        + table([["대분류", "소분류", "상품명"], ["특가 번들", "한정 번들", "\\[라운지] 봄 번들"]])
        + "[p]ㄴ 아래 상품은 (KST) 2027.03.11(목) 16:00부터 판매합니다.[/p]"
        + table([["대분류", "소분류", "상품명"], ["테마 스킨", "한정 스킨", "모네의 봄 세트"]]))
N = [{"id": "1", "title": "퍼스트 디센던트 패치 1.5.0", "date": "2027-03-04", "body": BODY}]
GOOD = {"passes": [{"name": "봄 패스", "start": "2027-03-04", "end": "2027-04-01", "tiers": [{"name": "프리미엄 업그레이드", "price": 1000}],
                    "rewards": ["없는 스킨"], "quote": "프리미엄 업그레이드 1,000 칼리버"}], "offers": []}


def test_rules_only():
    d = shop_bm.build(N, {}, {}, "2027-03-05")
    assert {x["name"]: x["start"] for x in d["items"]} == {"[라운지] 봄 번들": "2027-03-04", "모네의 봄 세트": "2027-03-11"}
    assert d["passes"][0]["name"] == "봄 패스" and d["passes"][0]["end"] == "2027-04-01"
    assert all("price" not in x for x in d["items"])  # 모르는 가격은 만들지 않는다


def test_ai_checked_and_called_once():
    calls = []
    ask = lambda p: calls.append(p) or GOOD  # noqa: E731
    d = shop_bm.build(N, {}, {}, "2027-03-05", ask)
    assert d["passes"][0]["tiers"] == [{"name": "프리미엄 업그레이드", "price": 1000}]
    assert "rewards" not in d["passes"][0] or not d["passes"][0]["rewards"]  # 원문에 없는 보상은 버린다
    shop_bm.build(N, d, {}, "2027-03-06", ask)
    assert len(calls) == 1  # 같은 공지는 다시 부르지 않는다


def test_ai_invented_price_dropped():
    bad = {"passes": [{**GOOD["passes"][0], "tiers": [{"name": "프리미엄 업그레이드", "price": 990}]}],
           "offers": [{"name": "없는 이벤트", "benefit": "쿠폰", "quote": "없는 문장"}]}
    d = shop_bm.build(N, {}, {}, "2027-03-05", lambda p: bad)
    assert not d["passes"][0].get("tiers") and d["offers"] == []


def test_ai_failure_keeps_rules_and_retries():
    def boom(p):
        raise RuntimeError("HTTP 429")
    d = shop_bm.build(N, {}, {}, "2027-03-05", boom)
    assert len(d["items"]) == 2 and d["read"] == {}


def test_known_price_and_end_notice():
    end = {"id": "2", "title": "일부 상품 판매 종료 및 변경 안내", "date": "2027-03-06", "body": table(
        [["카테고리", "상품명", "기존 판매 종료 일정", "연장 후 판매 종료 일정"], ["번들", "모네의 봄 세트", "KST 2027-04-01", "KST 2027-04-15(목) 15:59"]])}
    d = shop_bm.build(N + [end], {}, {"items": {"[라운지] 봄 번들": {"price": 700, "end": "2027-04-01"}}}, "2027-03-07")
    by = {x["name"]: x for x in d["items"]}
    assert by["[라운지] 봄 번들"]["price"] == 700 and by["모네의 봄 세트"]["end"] == "2027-04-15"


def test_same_pass_other_name():
    d = shop_bm.merge_passes([{"name": "시즌 배틀패스", "start": "2027-03-04"}], [{"name": "유산", "start": "2027-03-04", "end": "2027-06-01"}])
    assert d == [{"name": "시즌 배틀패스", "start": "2027-03-04", "end": "2027-06-01"}]


SHOP = {"items": [{"name": "겨울 번들", "cat": "특가 번들", "sub": "한정 번들", "start": "2026-12-24", "end": "2027-01-02", "price": 1750},
                  {"name": "옛 번들", "cat": "특가 번들", "sub": "한정 번들", "start": "2026-11-17", "end": "2026-12-17", "price": 1000},
                  {"name": "종료일 모르는 옛 번들", "cat": "특가 번들", "sub": "한정 번들", "start": "2026-10-01"}],
        "passes": [{"name": "윈터 패스", "start": "2026-12-17", "end": "2027-01-21", "tiers": [{"name": "프리미엄", "price": 1000}]}], "offers": []}


def test_on_sale_only_live():
    got = shop_bm.on_sale(SHOP, "2026-12-28")
    assert [x["name"] for x in got["bundles"]] == ["겨울 번들"] and len(got["passes"]) == 1


def test_weekly_report_mentions_sale():
    import datetime as dt

    import weekly_pm_report as w
    s = w.shop_summary(SHOP, dt.date(2026, 12, 28))
    m = {"tfd_ccu_7d": {}, "tfd_ccu_monthly_recent": [], "shop_on_sale": s}
    text = w.rule_summary(m)
    assert "윈터 패스(12/17~1/21), 한정 번들 1종" in text and "12/24 겨울 번들 판매 시작 (1,750칼리버)" in text
    assert "판매 종료(1/2)" in text and "옛 번들" not in text
    assert not w.numbers_ok(text, m)


def test_agent_reads_shop_but_not_as_only_basis(monkeypatch, tmp_path):
    import json

    import pm_agent
    (tmp_path / "shop.json").write_text(json.dumps(SHOP), encoding="utf-8")
    monkeypatch.setattr(pm_agent, "DASH", tmp_path)
    monkeypatch.setattr(pm_agent, "today", lambda: "2026-12-28")
    ev = {"shop": pm_agent.t_shop({}, {}), "bm_reaction": {}}
    assert ev["shop"]["패스"][0]["가격"] == {"프리미엄": 1000}
    r = {"title": "윈터 패스 가격", "basis": ["shop"]}
    assert pm_agent.weak({"risks": [r]}, ev) == ["근거 부족: 윈터 패스 가격"]
    assert pm_agent.weak({"risks": [{**r, "basis": ["shop", "bm_reaction"]}]}, ev) == []


def test_rule_result_saved_before_ai(monkeypatch, tmp_path):
    import json
    out = tmp_path / "shop.json"
    monkeypatch.setattr(shop_bm, "OUT", out)
    monkeypatch.setattr(shop_bm, "PRICES", tmp_path / "none.json")
    monkeypatch.setattr(shop_bm, "fetch", lambda: [{**N[0], "date": shop_bm.datetime.now(shop_bm.KST).strftime("%Y-%m-%d")}])
    monkeypatch.setattr(shop_bm.gemini, "available", lambda: True)
    monkeypatch.setattr(shop_bm.gemini, "DEADLINE", None)
    seen = []

    def ask(*a):
        seen.append(len(json.loads(out.read_text(encoding="utf-8"))["items"]))  # AI를 부르는 순간 이미 저장돼 있다
        assert shop_bm.gemini.DEADLINE
        return "fake", GOOD
    monkeypatch.setattr(shop_bm.gemini, "ask_json", ask)
    assert shop_bm.main() == 0 and seen == [2]
