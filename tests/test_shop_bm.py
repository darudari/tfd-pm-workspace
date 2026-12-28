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
