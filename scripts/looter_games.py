"""Steam '루터 슈터' 게임을 모아 docs/pm-dashboard/looter_games.json을 만든다 (대시보드 탭의 경쟁작 비교가 읽는다).

pm-workspace 저장소의 scripts/defense_games.py를 루터 슈터용으로 바꾼 것. 다른 점:
  - 퍼스트 디센던트가 무료 게임이라 정가 중앙값 대신 동접·긍정률·리뷰 수의 중앙값을 낸다
  - 동접 중앙값이 한쪽으로 쏠리지 않게, 고를 수 있는 게임 '전부'의 동접을 같은 때에 읽는다
공개 Steam 페이지만 읽는다. 열쇠 없음, AI 없음, 비용 0. 하루 한 번 (.github/workflows/looter_games.yml)

사용법:  python scripts/looter_games.py
"""

import datetime as dt
import html
import json
import re
import statistics
import sys
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from collect import get_json  # noqa: E402  (재시도 규칙을 같이 쓴다)
from common import CONFIG, KST, ROOT, read_csv  # noqa: E402

TAG = 353880          # Steam 태그 'Looter Shooter' (한국어 화면 이름은 '약탈 슈팅'). 2026-12-22 Steam 태그 목록에서 확인
OURS = "2074920"      # 퍼스트 디센던트
PICK_REVIEWS = 50     # 화면에서 고를 수 있는 기준
MIN_REVIEWS = 1000    # 중앙값·순위에 넣는 기준. 50개로 하면 하는 사람이 거의 없는 게임이 많아 동접 중앙값이 2명이 된다
PAGE = 100
STORE = "https://store.steampowered.com/"
TAGS = STORE + "tagdata/populartags/koreana"
SEARCH = STORE + "search/results/?query&start={}&count=" + str(PAGE) + "&tags=" + str(TAG) + "&category1=998&infinite=1&l=koreana&cc=kr"
ITEMS = "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json="
REVIEWS = "https://api.steampowered.com/IUserReviewsService/GetAppReviews/v1/?input_json="
CCU = "https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid="
REVIEW_Q = {"filter": 1, "languages": ["all"], "review_type": 0, "purchase_type": 1, "num_per_page": 0,
            "cursor": "*", "filter_offtopic_activity": False}
ADULT = {"선정적 콘텐츠", "헨타이", "신체 노출", "성인"}   # 화면에 띄우지 않는다
RIVALS = [r["appid"] for r in read_csv(CONFIG / "rivals.csv")]   # 이미 분석 중인 경쟁작. 화면에서 처음 고르는 순서이기도 하다
KEEP = {OURS, *RIVALS}   # 퍼스트 디센던트도 Steam에 '선정적 콘텐츠' 태그가 붙어 있어서, 이 게임들은 ADULT로 거르지 않는다
OUT = ROOT / "docs" / "pm-dashboard" / "looter_games.json"


def date_iso(text):
    m = re.search(r"(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일", text)
    return f"{m[1]}-{int(m[2]):02d}-{int(m[3]):02d}" if m else ""


def rows(page):
    """검색 결과 한 쪽 → (appid, 이름, 그 게임 부분의 HTML)"""
    for r in page.split("<a href=")[1:]:
        app = re.search(r'data-ds-appid="(\d+)"', r)
        name = re.search(r'<span class="title">(.*?)</span>', r)
        if app and name:
            yield app[1], html.unescape(name[1]).strip(), r


def parse(page, names):
    """대표 태그 7개 안에 루터 슈터가 있고 이미 출시된 게임만 남긴다"""
    out = []
    for app, name, r in rows(page):
        ids = re.search(r'data-ds-tagids="\[([^\]]*)', r)
        ids = [int(x) for x in ids[1].split(",") if x] if ids else []
        tags = [names[i] for i in ids if i != TAG and i in names]
        rel = re.search(r'search_released[^>]*>(.*?)</div>', r, re.S)
        date = date_iso(rel[1]) if rel else ""
        if TAG not in ids or not date or (ADULT & set(tags) and app not in KEEP):
            continue
        price = re.search(r'data-price-final="(\d+)"', r)
        orig = re.search(r'discount_original_price">₩\s*([\d,]+)', r)
        out.append({"id": app, "name": name, "date": date,
                    "price": int(orig[1].replace(",", "")) if orig else int(price[1]) // 100 if price else None,
                    "tags": tags})
    return out


def patient(url, fetch=get_json, waits=(30, 60, 120, 180)):
    """Steam 상점은 짧은 때에 많이 물으면 잠깐 막는다(HTTP 429). 넉넉히 쉬었다가 같은 쪽을 다시 묻는다"""
    for w in waits:
        try:
            return fetch(url)
        except RuntimeError as e:
            if not str(e).startswith("HTTP 429"):
                raise
            time.sleep(w)
    return fetch(url)


def search(names, fetch=patient, pause=2):
    """태그가 붙은 게임을 끝까지 읽는다"""
    seen, start, total = {}, 0, 1
    while start < total:
        d = fetch(SEARCH.format(start))
        total = d["total_count"]
        for g in parse(d["results_html"], names):
            seen.setdefault(g["id"], g)
        start += PAGE
        time.sleep(pause)
    return list(seen.values())


def english(games, fetch=get_json):
    """영어 이름을 찾기용으로 붙인다 (100개씩 한 번에). 못 읽어도 한국어 이름으로는 찾을 수 있으니 그냥 넘어간다"""
    by_id = {g["id"]: g for g in games}
    ids = list(by_id)
    for i in range(0, len(ids), 100):
        q = {"ids": [{"appid": int(x)} for x in ids[i:i + 100]], "context": {"language": "english", "country_code": "KR"}}
        try:
            items = fetch(ITEMS + urllib.parse.quote(json.dumps(q)))["response"]["store_items"]
        except (RuntimeError, KeyError, ValueError):
            continue
        for it in items:
            g = by_id.get(str(it.get("appid")))
            if g and it.get("name") and it["name"] != g["name"]:
                g["en"] = it["name"]


def reviews(g, fetch=get_json):
    """검색 결과의 리뷰 수는 한국어 리뷰만일 때가 있어서, 모든 언어 합계를 따로 읽는다"""
    try:
        q = fetch(REVIEWS + urllib.parse.quote(json.dumps({**REVIEW_Q, "appid": int(g["id"])})))["response"]["query_summary"]
        g["reviews"] = q["total_reviews"]
        g["pos"] = round(100 * q["total_positive"] / q["total_reviews"]) if q["total_reviews"] else None
    except (RuntimeError, KeyError, ValueError):
        g["reviews"] = g["pos"] = None


def ccu(g, fetch=get_json):
    try:
        g["ccu"] = fetch(CCU + g["id"])["response"].get("player_count")
    except (RuntimeError, KeyError, ValueError):
        g["ccu"] = None


def median(games, key):
    v = [g[key] for g in games if g[key] is not None]
    return round(statistics.median(v)) if v else None


def each(fn, games):
    with ThreadPoolExecutor(6) as ex:
        list(ex.map(fn, games))


def build(games, scanned, now):
    """리뷰 많은 순 게임 목록 + 리뷰 MIN_REVIEWS개 이상 게임의 중앙값"""
    base = [g for g in games if g["reviews"] >= MIN_REVIEWS]
    return {"built": now.strftime("%Y-%m-%d %H:%M"), "tag": TAG, "pick_reviews": PICK_REVIEWS, "min_reviews": MIN_REVIEWS, "scanned": scanned,
            "rated": len(base), "ccu_n": sum(g["ccu"] is not None for g in base),
            "median": {k: median(base, k) for k in ("ccu", "pos", "reviews")},
            "rivals": [i for i in RIVALS if i in {g["id"] for g in games}],
            "games": sorted(games, key=lambda g: -g["reviews"])}


def main():
    names = {t["tagid"]: t["name"] for t in get_json(TAGS)}
    if TAG not in names:
        raise SystemExit("Steam 태그 목록에 루터 슈터 번호가 없음: 번호가 바뀌었는지 확인")
    games = search(names)
    # Steam 화면이 바뀌거나 막히면 빈 결과로 덮어쓰지 않고 실패로 알린다
    if len(games) < 100 or OURS not in {g["id"] for g in games}:
        raise SystemExit(f"게임을 {len(games)}개밖에 못 읽었거나 퍼스트 디센던트가 없음: Steam 검색 화면이 바뀌었는지 확인")
    each(reviews, games)
    failed = sum(g["reviews"] is None for g in games)
    rated = [g for g in games if (g["reviews"] or 0) >= PICK_REVIEWS]
    each(ccu, rated)
    english(rated)
    no_ccu = sum(g["ccu"] is None for g in rated)
    if failed > len(games) * 0.1 or no_ccu > len(rated) * 0.1:
        raise SystemExit(f"못 읽은 게임이 너무 많음: 리뷰 {failed}/{len(games)}, 동접 {no_ccu}/{len(rated)}")
    out = build(rated, len(games), dt.datetime.now(KST))
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"루터 슈터 {len(games)}개 중 고를 수 있는 게임 {len(rated)}개, 리뷰 {MIN_REVIEWS}개 이상 {out['rated']}개의 중앙값 {out['median']}")


if __name__ == "__main__":
    main()
