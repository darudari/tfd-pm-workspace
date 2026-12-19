"""Steam 게임 트래커: 한국 게임 → 동접 100위 → 인기 신작 100위 순으로 게임을 모으고,
동접 · 업적 달성률 · 리뷰 · 가격 · 유튜브 반응을 쌓아 '개인 화면(#me)'의 게임 분석 데이터를 만든다.

사용법:  python scripts/steam_games.py            (3시간마다: 동접 표본 + 하루 1번 일일 수집 + 화면 데이터)
         python scripts/steam_games.py --build    (수집 없이 화면 데이터만 다시 만들기)

누구를 추적하나 (우선순위)
  1) 한국 회사 게임: config/steam_kr_games.csv (항상) + 배급·개발사가 config/steam_kr_companies.txt 에 있으면 자동
  2) 인기 100: Steam 동접 순위 상위 100 (ISteamChartsService/GetMostPlayedGames)
  3) 신규 100: Steam '인기 신작' 상위 100 중 출시 90일 이내 (스토어 검색 popularnew)
  + 한국 회사 신작·출시 예정은 인기와 상관없이 꼭: 한국 회사 이름별 스토어 검색(출시순·출시 예정)과
    매일 새로 나온 Steam 게임 전부(최신 출시순)를 훑어 배급·개발사로 판별한다 (discover_kr_new).
순위표는 매일 바뀌므로 규칙(RULES)으로 상태를 정한다: 진입 · 신작→인기 안착 · 관찰(유예 14일) · 이탈 · 재진입.
이탈해도 기록은 지우지 않고 수집만 멈춘다. 한국 게임은 이탈하지 않는다.

키 없이 되는 공개 API만 쓴다 (비용 0). 있으면 쓰는 것:
  STEAM_API_KEY   업적 이름 (없으면 업적 id만)       - Steam Web API 키, 무료
  YOUTUBE_API_KEY 유튜브 반응 (없으면 건너뜀)         - 무료 할당량 안에서 하루 최대 YT_MAX 검색
저장: data/steam_games/*  ·  화면: docs/pm-dashboard/steam_games.json
"""
import csv
import datetime as dt
import json
import os
import re
import statistics as st
import sys
import time
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from collect import get_json  # noqa: E402  (재시도 규칙 공유)
from common import read_csv  # noqa: E402

KST = dt.timezone(dt.timedelta(hours=9))
D = ROOT / "data" / "steam_games"
ROSTER = D / "roster.json"
CCU = D / "ccu.csv"
RANKS = D / "ranks.csv"
EVENTS = D / "events.csv"
REVIEWS = D / "reviews.csv"
ACH = D / "achievements.csv"
ACH_LATEST = D / "achievements_latest.json"
YT = D / "youtube.csv"
SEEN = D / "seen.json"  # 한 번 판별한 게임 {appid: [출시일, 한국 회사 or ""]} → 다시 묻지 않는다
DAILY = D / "daily_done.txt"
OUT = ROOT / "docs" / "pm-dashboard" / "steam_games.json"
KR_LIST = ROOT / "config" / "steam_kr_games.csv"
KR_COMP = ROOT / "config" / "steam_kr_companies.txt"

RULES = {
    "top_n": 100,          # 동접 순위 몇 위까지
    "new_n": 100,          # 인기 신작 몇 위까지
    "new_days": 90,        # 출시 며칠까지 '신작'
    "grace_days": 14,      # 순위표에서 빠진 뒤 며칠 더 지켜보나
    "details_days": 7,     # 게임 정보(장르·출시일) 다시 받는 주기
    "yt_max": 25,          # 하루 유튜브 검색 최대 (검색 1번 = 100 단위, 무료 10,000 단위 중 2,500)
    "yt_days": 7,          # 유튜브는 최근 며칠 영상
    "kr_scan_pages": 3,    # 최신 출시 훑기: 이미 본 게임이 나올 때까지 최대 몇 쪽(100개씩)
    "kr_per_company": 15,  # 회사별 출시순 최근 몇 개
    "store_gap": 1.6,      # 스토어 appdetails 호출 간격(초). 5분에 약 200번 제한을 넘지 않게
}
API = "https://api.steampowered.com/"
STORE = "https://store.steampowered.com/"
PLAYERS = API + "ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid="
CHARTS = API + "ISteamChartsService/GetMostPlayedGames/v1/"
SELLERS = API + "IStoreTopSellersService/GetWeeklyTopSellers/v1/?input_json="
ACH_PCT = API + "ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid="
SCHEMA = API + "ISteamUserStats/GetSchemaForGame/v2/?l=korean&key={key}&appid={appid}"
NEW_SEARCH = STORE + "search/results/?filter=popularnew&category1=998&json=1&cc=KR&l=korean&count=100&start=0"
TERM_SEARCH = STORE + "api/storesearch/?cc=KR&l=english&term="
DETAILS = STORE + "api/appdetails?cc={cc}&l={lang}&appids={appid}"  # 한국 스토어에 없는 게임(로스트아크 등)은 US
PRICES = STORE + "api/appdetails?cc=KR&filters=price_overview&appids="
# 2026-10-22부터 store 의 appreviews 는 막혀서 WebAPI 를 쓴다 (키 불필요, collect.py 와 같은 방식)
REVIEW_SUM = API + "IUserReviewsService/GetAppReviews/v1/?input_json="
YT_API = "https://www.googleapis.com/youtube/v3/"
ROWS = STORE + "search/results/?infinite=1&category1=998&cc=KR&l=english"

GENRE_KO = {"Action": "액션", "RPG": "RPG", "Strategy": "전략", "Simulation": "시뮬레이션", "Adventure": "어드벤처",
            "Casual": "캐주얼", "Sports": "스포츠", "Racing": "레이싱", "Massively Multiplayer": "MMO",
            "Indie": "인디", "Free To Play": "무료", "Early Access": "앞서 해보기"}


# ---------------------------------------------------------------- 저장 도우미
def now_kst():
    return dt.datetime.now(KST)


def append(path, fields, rows):
    if not rows:
        return
    new = not path.exists()
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        if new:
            w.writeheader()
        w.writerows(rows)


def load_roster():
    return json.loads(ROSTER.read_text(encoding="utf-8")) if ROSTER.exists() else {}


def save_json(path, obj, compact=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    txt = json.dumps(obj, ensure_ascii=False, separators=(",", ":")) if compact else \
        json.dumps(obj, ensure_ascii=False, indent=1, sort_keys=True)
    path.write_text(txt + "\n", encoding="utf-8")


def days_between(a, b):
    return (dt.date.fromisoformat(b) - dt.date.fromisoformat(a)).days


# ---------------------------------------------------------------- 분류 규칙
def norm_company(s):
    s = re.sub(r"[.,()]", " ", (s or "").lower())
    toks = [t for t in s.split() if t not in {"inc", "co", "ltd", "corp", "corporation", "llc", "limited"}]
    return " ".join(toks)


def kr_companies():
    if not KR_COMP.exists():
        return []
    return [ln.strip() for ln in KR_COMP.read_text(encoding="utf-8").splitlines() if ln.strip() and not ln.startswith("#")]


def kr_reason(devs, pubs, comps=None):
    """배급·개발사가 한국 회사 목록에 있으면 그 이름을, 아니면 ''."""
    comps = kr_companies() if comps is None else comps
    for who in list(pubs or []) + list(devs or []):
        n = norm_company(who)
        if any(n == c or n.startswith(c + " ") for c in comps):
            return who
    return ""


def genre_group(genres, categories=()):
    """Steam 장르 조합 → 비교용 묶음 하나. 무료·인디·앞서 해보기는 묶음이 아니라 표시로만."""
    g = set(genres or [])
    cats = set(categories or [])
    online = bool(cats & {"PvP", "Online PvP", "Online Co-op", "MMO", "Co-op"}) or "Massively Multiplayer" in g
    if "Massively Multiplayer" in g and "RPG" in g:
        return "MMORPG"
    if "RPG" in g and "Action" in g:
        return "액션 RPG"
    if "RPG" in g:
        return "RPG"
    if "Strategy" in g:
        return "전략"
    if "Simulation" in g:
        return "시뮬레이션"
    if g & {"Sports", "Racing"}:
        return "스포츠·레이싱"
    if "Action" in g:
        return "온라인 액션" if online else "싱글 액션"
    if "Massively Multiplayer" in g:
        return "MMO"
    if "Adventure" in g:
        return "어드벤처"
    if "Casual" in g:
        return "캐주얼"
    return "기타"


def parse_release(s):
    """Steam 영문 출시일 ('18 Sep, 2023' / 'Sep 18, 2023' / '2023') → 'YYYY-MM-DD' 또는 ''."""
    s = (s or "").strip()
    for fmt in ("%d %b, %Y", "%b %d, %Y", "%d %B, %Y", "%B %d, %Y"):
        try:
            return dt.datetime.strptime(s, fmt).date().isoformat()
        except ValueError:
            pass
    return ""


def update_status(roster, today, in_top, in_new, kr_ids):
    """오늘 순위표로 게임마다 상태를 정하고, 바뀐 점을 사건(event)으로 돌려준다.

    in_top / in_new: {appid: 순위}. kr_ids: 한국 게임 appid 집합.
    tiers: kr(한국) · top(동접 100) · new(인기 신작 100, 출시 new_days 이내)
    status: active(지금 순위표/한국) · watch(빠진 지 grace_days 이내) · dropped(수집 멈춤)
    """
    ev = []
    ids = set(roster) | set(in_top) | set(in_new) | set(kr_ids)
    for a in sorted(ids):
        g = roster.setdefault(a, {"appid": a, "first_seen": today, "status": "", "tiers": [], "last_top": "", "last_new": ""})
        old_status, old_tiers = g.get("status", ""), set(g.get("tiers", []))
        rel = g.get("release", "")
        is_new_age = bool(rel) and 0 <= days_between(rel, today) <= RULES["new_days"]
        tiers = set()
        if a in kr_ids:
            tiers.add("kr")
        if a in in_top:
            tiers.add("top")
            g["last_top"] = today
        if a in in_new and (is_new_age or not rel):
            tiers.add("new")
            g["last_new"] = today
        last_seen = max(g.get("last_top", ""), g.get("last_new", ""))
        if tiers:
            status = "active"
        elif last_seen and days_between(last_seen, today) <= RULES["grace_days"]:
            status = "watch"
        else:
            status = "dropped"
        name = g.get("name") or a
        if not old_status and not tiers:
            roster.pop(a)
            continue
        if not old_status:
            kr_label = "한국 회사 출시 예정 발견" if g.get("coming_soon") else "한국 회사 신작 발견" if g.get("kr_found") else "한국 게임 추가"
            label = {"kr": kr_label, "top": "동접 100위 진입", "new": "인기 신작 진입"}
            first = "kr" if "kr" in tiers else "top" if "top" in tiers else "new"
            ev.append((a, name, "진입", label[first]))
        else:
            if g.get("released_on") == today:
                ev.append((a, name, "출시", "출시 예정 → 출시"))
            if "top" in tiers and "top" not in old_tiers and "new" in old_tiers:
                ev.append((a, name, "안착", "신작 → 동접 100위"))
            elif "top" in tiers and "top" not in old_tiers:
                ev.append((a, name, "재진입" if old_status != "active" else "진입", "동접 100위"))
            if "new" in old_tiers and "new" not in tiers and is_new_age is False and rel:
                ev.append((a, name, "신작 졸업", f"출시 {RULES['new_days']}일 지남"))
            if "new" in tiers and "new" not in old_tiers:
                ev.append((a, name, "재진입" if old_status else "진입", "인기 신작"))
            if old_status == "active" and status == "watch":
                ev.append((a, name, "관찰", f"순위표 밖 · {RULES['grace_days']}일 더 수집"))
            if old_status != "dropped" and status == "dropped":
                ev.append((a, name, "이탈", "수집 멈춤 (기록 보관)"))
            if old_status in ("watch", "dropped") and status == "active" and not any(e[0] == a for e in ev):
                ev.append((a, name, "재진입", "순위표 복귀"))
        g["tiers"] = sorted(tiers, key=["kr", "top", "new"].index)
        g["status"] = status
        if a in in_top:
            g["top_rank"] = in_top[a]
        else:
            g.pop("top_rank", None)
        if a in in_new:
            g["new_rank"] = in_new[a]
        else:
            g.pop("new_rank", None)
    return [{"date": today, "appid": a, "name": n, "event": e, "detail": d} for a, n, e, d in ev]


# ---------------------------------------------------------------- 수집
def fetch_top(fetch=get_json):
    lst = fetch(CHARTS)["response"].get("ranks") or []
    return {str(r["appid"]): {"rank": r.get("rank"), "last_week_rank": r.get("last_week_rank"),
                              "peak": r.get("peak_in_game")} for r in lst[:RULES["top_n"]]}


def fetch_new(fetch=get_json):
    """스토어 '인기 신작' (json=1 은 appid 대신 로고 주소를 준다 → 주소에서 appid를 뽑는다)."""
    items = fetch(NEW_SEARCH).get("items") or []
    out = {}
    for i, it in enumerate(items, 1):
        m = re.search(r"/(?:apps|steam/apps)/(\d+)/", it.get("logo", ""))
        if m and m.group(1) not in out:
            out[m.group(1)] = i
    return dict(list(out.items())[:RULES["new_n"]])


def resolve_kr(roster, fetch=get_json):
    """config 의 한국 게임 목록 → appid 집합. appid 가 비어 있으면 Steam 검색 첫 결과(이름이 맞을 때만)."""
    ids, cache = set(), {g.get("search"): a for a, g in roster.items() if g.get("search")}
    for r in read_csv(KR_LIST):
        a = (r.get("appid") or "").strip()
        if not a:
            a = cache.get(r["search"], "")
        if not a:
            try:
                items = fetch(TERM_SEARCH + urllib.parse.quote(r["search"])).get("items") or []
            except Exception as e:
                print(f"검색 실패 {r['search']}: {e}")
                items = []
            want = re.sub(r"[^a-z0-9]", "", r["search"].lower())
            hit = next((it for it in items if want and want in re.sub(r"[^a-z0-9]", "", it.get("name", "").lower())), None)
            if not hit:
                print(f"Steam에 없음(또는 이름 다름): {r['search']}")
                continue
            a = str(hit["id"])
        ids.add(a)
        roster.setdefault(a, {"appid": a, "first_seen": "", "status": "", "tiers": [], "last_top": "", "last_new": ""})
        roster[a]["search"] = r["search"]
        roster[a]["kr_note"] = r.get("note", "")
    return ids


def fetch_details(g, today, fetch=get_json):
    """장르·출시일·회사·이름(영/한). details_days 마다 한 번."""
    every = 1 if g.get("coming_soon") else RULES["details_days"]  # 출시 예정은 매일 (출시 순간을 잡으려고)
    if g.get("details_at") and days_between(g["details_at"], today) < every:
        return False
    a = g["appid"]
    en = {}
    for cc in ("KR", "US"):
        pause()
        en = fetch(DETAILS.format(cc=cc, lang="english", appid=a)).get(a) or {}
        if en.get("success"):
            break
    if not en.get("success"):
        g["details_at"] = today
        return False
    d = en["data"]
    if g.get("coming_soon") and not (d.get("release_date") or {}).get("coming_soon"):
        g["released_on"] = today  # 출시 예정 → 출시 (사건으로 남긴다)
    g.update({
        "name": d.get("name", a),
        "type": d.get("type", ""), "is_free": bool(d.get("is_free")),
        "developers": d.get("developers") or [], "publishers": d.get("publishers") or [],
        "genres": [x["description"] for x in d.get("genres") or []],
        "categories": [x["description"] for x in d.get("categories") or []],
        "release": parse_release((d.get("release_date") or {}).get("date", "")),
        "release_text": (d.get("release_date") or {}).get("date", ""),
        "coming_soon": bool((d.get("release_date") or {}).get("coming_soon")),
        "header": d.get("header_image", ""), "details_at": today, "store_cc": cc,
    })
    g["group"] = genre_group(g["genres"], g["categories"])
    return True


_last = [0.0]


def pause():
    """스토어 호출 사이 간격을 둔다 (테스트에서는 store_gap=0)."""
    wait = RULES["store_gap"] - (time.monotonic() - _last[0])
    if wait > 0:
        time.sleep(wait)
    _last[0] = time.monotonic()


def fetch_name_ko(g, fetch=get_json):
    """한국 게임만 한국어 이름을 한 번 더 받는다 (유튜브 검색·화면 이름)."""
    if g.get("name_ko") is not None:
        return
    a = g["appid"]
    pause()
    try:
        g["name_ko"] = ((fetch(DETAILS.format(cc=g.get("store_cc") or "KR", lang="korean", appid=a)).get(a) or {}).get("data") or {}).get("name") or ""
    except Exception as e:
        print(f"{a}: 한국어 이름 실패 {e}")


def fetch_prices(roster, ids, fetch=get_json):
    ids = [a for a in ids if not roster[a].get("is_free")]
    for i in range(0, len(ids), 50):
        chunk = ids[i:i + 50]
        pause()
        try:
            res = fetch(PRICES + ",".join(chunk)) or {}
        except Exception as e:
            print(f"가격 실패 {e}")
            continue
        for a in chunk:
            p = ((res.get(a) or {}).get("data") or {})
            p = p.get("price_overview") if isinstance(p, dict) else None
            if p:
                roster[a]["price"] = {"final": p.get("final", 0) // 100, "initial": p.get("initial", 0) // 100,
                                      "discount": p.get("discount_percent", 0), "currency": p.get("currency", "KRW")}


def fetch_sellers(fetch=get_json):
    """주간 최고 판매(매출) 순위 KR·US → {appid: {KR: 순위, US: 순위}}"""
    out = {}
    for cc in ("KR", "US"):
        q = json.dumps({"context": {"language": "korean", "country_code": cc}, "page_count": 100})
        try:
            rs = fetch(SELLERS + urllib.parse.quote(q))["response"].get("ranks") or []
        except Exception as e:
            print(f"판매 순위 실패 {cc}: {e}")
            continue
        for r in rs:
            out.setdefault(str(r.get("appid")), {})[cc] = r.get("rank")
    return out


def fetch_reviews(a, fetch=get_json):
    inp = {"appid": int(a), "filter": 1, "languages": ["all"], "review_type": 0, "purchase_type": 1,
           "num_per_page": 0, "cursor": "*", "filter_offtopic_activity": False}
    q = (fetch(REVIEW_SUM + urllib.parse.quote(json.dumps(inp))).get("response") or {}).get("query_summary") or {}
    return {"total": q.get("total_reviews", 0), "positive": q.get("total_positive", 0),
            "negative": q.get("total_negative", 0), "desc": q.get("review_score_desc", "")}


def fetch_achievements(a, names, fetch=get_json):
    """전체 유저 기준 업적 달성률 (%). 개인 정보 없음."""
    lst = (fetch(ACH_PCT + a).get("achievementpercentages") or {}).get("achievements") or []
    out = []
    for x in lst:
        try:
            out.append((x["name"], round(float(x["percent"]), 2)))
        except (KeyError, ValueError, TypeError):
            pass
    out.sort(key=lambda t: -t[1])
    return [{"id": n, "name": names.get(n, ""), "pct": p} for n, p in out]


def achievement_summary(items):
    """가장 쉬운 업적 = 사실상 '시작한 비율'. 중앙값/가장 쉬운 = 시작한 유저가 어디까지 가나(깊이).
    가장 큰 낙폭 = 정렬한 업적 사이 달성률이 가장 크게 떨어지는 곳 = 많이 멈추는 구간."""
    if not items:
        return None
    ps = [x["pct"] for x in items]
    top, med = ps[0], st.median(ps)
    drop_i = max(range(len(ps) - 1), key=lambda i: ps[i] - ps[i + 1]) if len(ps) > 1 else 0
    return {"n": len(ps), "easiest": top, "median": round(med, 2), "hardest": ps[-1],
            "depth": round(med / top, 3) if top else None,
            "drop": round(ps[drop_i] - ps[drop_i + 1], 2) if len(ps) > 1 else 0, "drop_at": drop_i + 1}


def schema_names(a, key, fetch=get_json):
    if not key:
        return {}
    try:
        g = fetch(SCHEMA.format(key=key, appid=a)).get("game") or {}
        return {x["name"]: x.get("displayName", "") for x in (g.get("availableGameStats") or {}).get("achievements") or []}
    except Exception as e:
        print(f"업적 이름 실패 {a}: {e}")
        return {}


def youtube(name, key, today, fetch=get_json):
    """최근 yt_days 일 업로드 중 조회수 상위 10개 영상의 반응. 검색 100 + 영상 1 단위."""
    after = (dt.date.fromisoformat(today) - dt.timedelta(days=RULES["yt_days"])).isoformat() + "T00:00:00Z"
    q = urllib.parse.urlencode({"part": "snippet", "q": name, "type": "video", "order": "viewCount", "maxResults": 10,
                                "publishedAfter": after, "key": key})
    items = fetch(YT_API + "search?" + q).get("items") or []
    vids = [it["id"]["videoId"] for it in items if it.get("id", {}).get("videoId")]
    if not vids:
        return {"videos": 0, "views": 0, "likes": 0, "comments": 0, "top": []}
    q = urllib.parse.urlencode({"part": "statistics,snippet", "id": ",".join(vids), "key": key})
    vs = fetch(YT_API + "videos?" + q).get("items") or []
    stat = lambda v, k: int((v.get("statistics") or {}).get(k, 0) or 0)  # noqa: E731
    vs.sort(key=lambda v: -stat(v, "viewCount"))
    return {"videos": len(vs), "views": sum(stat(v, "viewCount") for v in vs),
            "likes": sum(stat(v, "likeCount") for v in vs), "comments": sum(stat(v, "commentCount") for v in vs),
            "top": [{"id": v["id"], "title": v["snippet"]["title"][:90], "channel": v["snippet"].get("channelTitle", "")[:40],
                     "views": stat(v, "viewCount")} for v in vs[:3]]}


def tracked(roster):
    return [a for a, g in roster.items() if g.get("status") in ("active", "watch")]


def search_rows(url, fetch=get_json):
    """스토어 검색 결과 HTML → [(appid, 출시일 글자)]."""
    pause()
    html = fetch(url).get("results_html") or ""
    out = []
    for m in re.finditer(r'data-ds-appid="(\d+)"(.*?)</a>', html, re.S):
        r = re.search(r'class="search_released[^"]*">\s*([^<]*?)\s*</div>', m.group(2))
        out.append((m.group(1), r.group(1) if r else ""))
    return out


def is_recent_or_soon(text, today):
    """출시 90일 이내이거나 아직 안 나왔으면(날짜 미정 포함) True."""
    d = parse_release(text)
    if not d:
        return True  # 'Coming soon', 'Q2 2027', '2027' 등
    return days_between(d, today) <= RULES["new_days"]


def kr_names(roster, seen, comps):
    """검색에 쓸 '정확한' Steam 회사 이름: 한국 회사 게임에서 본 이름 중 그 이름 자체가 한국 회사인 것."""
    pubs, devs = set(), set()
    for g in roster.values():
        for x in g.get("publishers") or []:
            if kr_reason([], [x.strip()], comps):
                pubs.add(x.strip())
        for x in g.get("developers") or []:
            if kr_reason([x.strip()], [], comps):
                devs.add(x.strip())
    return sorted(pubs), sorted(devs - pubs)


def discover_kr_new(roster, today, fetch=get_json):
    """한국 회사 신작·출시 예정을 인기와 상관없이 찾아 roster 에 넣는다. 찾은 appid 집합을 돌려준다.

    1) 회사별 스토어 검색 (출시순 최근 kr_per_company 개 + 출시 예정 전부)
    2) Steam 전체 최신 출시 (이미 본 게임이 나올 때까지 최대 kr_scan_pages 쪽)
    출시 90일 이내 · 출시 예정인 게임만 정보를 받아 배급·개발사로 판별한다.
    """
    seen = json.loads(SEEN.read_text(encoding="utf-8")) if SEEN.exists() else {}
    comps = kr_companies()
    pubs, devs = kr_names(roster, seen, comps)
    cand = {}
    for kind, names in (("publisher", pubs), ("developer", devs)):
        for nm in names:
            q = f"&{kind}=" + urllib.parse.quote(nm)
            for extra in (f"&sort_by=Released_DESC&count={RULES['kr_per_company']}", "&filter=comingsoon&count=50"):
                try:
                    for a, t in search_rows(ROWS + extra + q, fetch):
                        cand.setdefault(a, t)
                except Exception as e:
                    print(f"회사 검색 실패 {nm}: {e}")
    for page in range(RULES["kr_scan_pages"]):
        try:
            rows = search_rows(ROWS + f"&sort_by=Released_DESC&count=100&start={page * 100}", fetch)
        except Exception as e:
            print(f"최신 출시 실패 {e}")
            break
        fresh = [(a, t) for a, t in rows if a not in seen]
        for a, t in fresh:
            cand.setdefault(a, t)
        if len(fresh) < len(rows) or not rows:
            break
    found = set()
    for a, t in cand.items():
        if a in roster and "kr" in roster[a].get("tiers", []):
            found.add(a)
            continue
        if a in seen or not is_recent_or_soon(t, today):
            continue
        g = roster.get(a) or {"appid": a, "first_seen": "", "status": "", "tiers": [], "last_top": "", "last_new": ""}
        try:
            fetch_details(g, today, fetch)
        except Exception as e:
            print(f"{a}: 정보 실패 {e}")
            continue
        why = kr_reason(g.get("developers"), g.get("publishers"), comps)
        if why and g.get("type", "game") == "game" and (g.get("coming_soon") or is_recent_or_soon(g.get("release_text", ""), today)):
            g["kr_auto"] = why
            g["kr_found"] = "신작·예정 검색"
            roster[a] = g
            found.add(a)
        elif not g.get("coming_soon"):
            seen[a] = [g.get("release", ""), why]  # 다시 묻지 않는다 (출시 예정은 매일 다시)
    save_json(SEEN, seen, compact=True)
    print(f"한국 회사 신작 찾기: 후보 {len(cand)} · 한국 신작·예정 {len(found)} (회사 {len(pubs) + len(devs)}곳)")
    return found


def sample_ccu(roster, stamp, fetch=get_json):
    rows = []
    for a in tracked(roster):
        if roster[a].get("coming_soon"):
            continue  # 출시 전에는 동접이 없다
        try:
            n = fetch(PLAYERS + a)["response"].get("player_count")
        except Exception as e:  # 한 게임 실패가 나머지를 막지 않게
            print(f"{a}: 동접 실패 {e}")
            continue
        if isinstance(n, int):
            rows.append({"at": stamp, "appid": a, "players": n})
    append(CCU, ["at", "appid", "players"], rows)
    return rows


def daily(roster, today, fetch=get_json, env=os.environ):
    """하루 1번: 순위표 → 상태 → 게임 정보 → 가격 · 판매 순위 · 리뷰 · 업적 · 유튜브."""
    kr_ids = resolve_kr(roster, fetch)
    try:
        top = fetch_top(fetch)
    except Exception as e:
        print(f"동접 순위 실패 {e}")
        top = {}
    try:
        new = fetch_new(fetch)
    except Exception as e:
        print(f"인기 신작 실패 {e}")
        new = {}
    # 새로 본 게임은 정보부터 받아야 '신작(출시 90일)'·'한국 회사'를 판정할 수 있다
    for a in set(top) | set(new) | kr_ids:
        roster.setdefault(a, {"appid": a, "first_seen": "", "status": "", "tiers": [], "last_top": "", "last_new": ""})
        try:
            fetch_details(roster[a], today, fetch)
        except Exception as e:
            print(f"{a}: 정보 실패 {e}")
    try:
        kr_ids |= discover_kr_new(roster, today, fetch)
    except Exception as e:
        print(f"한국 회사 신작 찾기 실패 {e}")
    comps = kr_companies()
    for a, g in roster.items():
        why = kr_reason(g.get("developers"), g.get("publishers"), comps)
        if why and g.get("type", "game") == "game":
            g["kr_auto"] = why
            kr_ids.add(a)
    for a in kr_ids:
        fetch_name_ko(roster[a], fetch)
    for a, g in roster.items():
        if not g.get("first_seen"):
            g["first_seen"] = today
    ev = update_status(roster, today, {a: v["rank"] for a, v in top.items()}, new, kr_ids)
    for a, v in top.items():
        roster[a]["last_week_rank"] = v["last_week_rank"]
        roster[a]["peak_today"] = v["peak"]
    append(EVENTS, ["date", "appid", "name", "event", "detail"], ev)
    append(RANKS, ["date", "list", "appid", "rank"],
           [{"date": today, "list": "top", "appid": a, "rank": v["rank"]} for a, v in top.items()] +
           [{"date": today, "list": "new", "appid": a, "rank": r} for a, r in new.items()])

    ids = tracked(roster)
    fetch_prices(roster, ids, fetch)
    sellers = fetch_sellers(fetch)
    for a in ids:
        roster[a]["sellers"] = sellers.get(a, {})
    rv, ac = [], []
    latest = json.loads(ACH_LATEST.read_text(encoding="utf-8")) if ACH_LATEST.exists() else {}
    key = env.get("STEAM_API_KEY", "")
    for a in ids:
        try:
            r = fetch_reviews(a, fetch)
            rv.append({"date": today, "appid": a, **r})
        except Exception as e:
            print(f"{a}: 리뷰 실패 {e}")
        try:
            prev = latest.get(a) or {}
            names = prev.get("names") or {}
            if key and not names:
                names = schema_names(a, key, fetch)
            items = fetch_achievements(a, names, fetch)
            s = achievement_summary(items)
            if s:
                ac.append({"date": today, "appid": a, **{k: s[k] for k in ("n", "easiest", "median", "hardest", "depth", "drop", "drop_at")}})
                latest[a] = {"date": today, "names": names, "items": items}
        except Exception as e:
            print(f"{a}: 업적 없음/실패 {e}")
    append(REVIEWS, ["date", "appid", "total", "positive", "negative", "desc"], rv)
    append(ACH, ["date", "appid", "n", "easiest", "median", "hardest", "depth", "drop", "drop_at"], ac)
    save_json(ACH_LATEST, latest, compact=True)

    yk = env.get("YOUTUBE_API_KEY", "")
    yt = []
    if yk:
        for a in youtube_targets(roster, today):
            g = roster[a]
            q = (g.get("name_ko") if "kr" in g.get("tiers", []) else "") or g.get("name") or a
            try:
                yt.append({"date": today, "appid": a, "query": q, **{k: v for k, v in youtube(q, yk, today, fetch).items()}})
            except Exception as e:
                print(f"{a}: 유튜브 실패 {e}")
                break  # 할당량 초과 등은 그날 그만
        for r in yt:
            r["top"] = json.dumps(r["top"], ensure_ascii=False)
        append(YT, ["date", "appid", "query", "videos", "views", "likes", "comments", "top"], yt)
    return {"events": ev, "top": len(top), "new": len(new), "kr": len(kr_ids), "reviews": len(rv), "ach": len(ac), "yt": len(yt)}


def youtube_targets(roster, today):
    """한국 게임은 매일, 나머지는 가장 오래 안 본 순(동접 큰 게임 먼저)으로 하루 yt_max 개까지."""
    last = {}
    for r in read_csv(YT):
        last[r["appid"]] = max(last.get(r["appid"], ""), r["date"])
    act = [a for a, g in roster.items() if g.get("status") == "active"]
    kr = [a for a in act if "kr" in roster[a].get("tiers", [])]
    rest = sorted((a for a in act if a not in kr and last.get(a) != today),
                  key=lambda a: (last.get(a, ""), roster[a].get("top_rank") or 999, roster[a].get("new_rank") or 999))
    return (kr + rest)[:RULES["yt_max"]]


# ---------------------------------------------------------------- 화면 데이터
def build(roster, now):
    """docs/pm-dashboard/steam_games.json: 게임별 KPI · 동접 시계열 · 업적 곡선 · 유튜브 · 장르 묶음 · 사건."""
    today = now.date().isoformat()
    since = (now - dt.timedelta(days=30)).strftime("%Y-%m-%d")
    ccu = {}
    for r in read_csv(CCU):
        if r["at"][:10] >= since:
            ccu.setdefault(r["appid"], []).append((r["at"], int(r["players"])))
    rev = {}
    for r in read_csv(REVIEWS):
        rev.setdefault(r["appid"], []).append(r)
    ach = {}
    for r in read_csv(ACH):
        ach.setdefault(r["appid"], []).append(r)
    yt = {}
    for r in read_csv(YT):
        yt.setdefault(r["appid"], []).append(r)
    latest = json.loads(ACH_LATEST.read_text(encoding="utf-8")) if ACH_LATEST.exists() else {}
    t7 = (now - dt.timedelta(days=7)).strftime("%Y-%m-%d %H:%M")
    t14 = (now - dt.timedelta(days=14)).strftime("%Y-%m-%d %H:%M")
    t1 = (now - dt.timedelta(days=1)).strftime("%Y-%m-%d %H:%M")
    games = []
    for a, g in roster.items():
        if g.get("status") not in ("active", "watch", "dropped") or g.get("type", "game") != "game":
            continue
        s = sorted(ccu.get(a, []))
        w1 = [p for t, p in s if t >= t7]
        w0 = [p for t, p in s if t14 <= t < t7]
        avg7 = round(st.mean(w1)) if w1 else None
        prev7 = round(st.mean(w0)) if w0 else None
        r = rev.get(a, [])
        r_last = r[-1] if r else None
        r_week = next((x for x in reversed(r) if x["date"] <= (now - dt.timedelta(days=7)).date().isoformat()), None)
        new_reviews = int(r_last["total"]) - int(r_week["total"]) if r_last and r_week else None
        tot = int(r_last["total"]) if r_last else 0
        pos = round(int(r_last["positive"]) / tot * 100, 1) if tot else None
        ah = ach.get(a, [])
        a_last, a_week = (ah[-1] if ah else None), next((x for x in reversed(ah) if x["date"] <= (now - dt.timedelta(days=7)).date().isoformat()), None)
        lt = latest.get(a) or {}
        curve = [x["pct"] for x in lt.get("items", [])]
        if len(curve) > 120:  # 화면용으로 줄이기 (모양은 유지)
            step = len(curve) / 120
            curve = [curve[int(i * step)] for i in range(120)] + [curve[-1]]
        y = yt.get(a, [])
        y_last = y[-1] if y else None
        price = g.get("price") or {}
        # 추정 판매: 리뷰 1개당 판매 20~60개 (공개 추정 범위, 유료 게임만). 추정이라고 화면에 표시
        est = None
        if new_reviews is not None and not g.get("is_free") and price.get("final"):
            lo, hi = new_reviews * 20, new_reviews * 60
            est = {"units": [lo, hi], "krw": [round(lo * price["final"] * 0.7), round(hi * price["final"] * 0.7)]}
        games.append({
            "appid": a, "name": g.get("name_ko") or g.get("name") or g.get("search") or a, "name_en": g.get("name") or g.get("search", ""),
            "tiers": g.get("tiers", []), "status": g.get("status"), "kr_why": g.get("kr_note") or g.get("kr_auto", ""),
            "group": genre_group(g.get("genres"), g.get("categories")) if g.get("genres") else "기타", "genres": [GENRE_KO.get(x, x) for x in g.get("genres", [])],
            "free": g.get("is_free", False), "release": g.get("release", ""), "first_seen": g.get("first_seen", ""),
            "soon": bool(g.get("coming_soon")), "release_text": g.get("release_text", ""),
            "kr_new": "kr" in g.get("tiers", []) and (bool(g.get("coming_soon")) or bool(g.get("release")) and 0 <= days_between(g["release"], today) <= RULES["new_days"]),
            "dev": (g.get("developers") or [""])[0], "pub": (g.get("publishers") or [""])[0],
            "top_rank": g.get("top_rank"), "last_week_rank": g.get("last_week_rank"), "new_rank": g.get("new_rank"),
            "sellers": g.get("sellers", {}), "price": price,
            "ccu_now": s[-1][1] if s else None, "ccu_at": s[-1][0] if s else "",
            "peak24": max([p for t, p in s if t >= t1], default=None), "avg7": avg7, "prev7": prev7,
            "wow": round((avg7 - prev7) / prev7 * 100, 1) if avg7 is not None and prev7 else None,
            "series": [[t[5:16], p] for t, p in s][-240:],
            "reviews": {"total": tot, "pos": pos, "desc": r_last["desc"] if r_last else "", "week": new_reviews},
            "ach": None if not a_last else {
                "n": int(a_last["n"]), "easiest": float(a_last["easiest"]), "median": float(a_last["median"]),
                "depth": float(a_last["depth"]) if a_last["depth"] else None, "drop": float(a_last["drop"]),
                "drop_at": int(a_last["drop_at"]),
                "median_wow": round(float(a_last["median"]) - float(a_week["median"]), 2) if a_week else None,
                "curve": curve,
                "stuck": [{"name": x["name"] or x["id"], "pct": x["pct"]} for x in lt.get("items", [])[max(0, int(a_last["drop_at"]) - 1):int(a_last["drop_at"]) + 1]],
            },
            "yt": None if not y_last else {"date": y_last["date"], "videos": int(y_last["videos"]), "views": int(y_last["views"]),
                                           "likes": int(y_last["likes"]), "comments": int(y_last["comments"]),
                                           "top": json.loads(y_last["top"] or "[]"),
                                           "hist": [[x["date"], int(x["views"])] for x in y[-14:]]},
            "est": est,
        })
    events = read_csv(EVENTS)[-200:]
    events.reverse()
    groups = {}
    for x in games:
        if x["status"] == "dropped":
            continue
        groups.setdefault(x["group"], []).append(x)
    gsum = []
    for k, v in groups.items():
        c = [x["avg7"] or x["ccu_now"] or 0 for x in v]
        depth = [x["ach"]["depth"] for x in v if x["ach"] and x["ach"]["depth"]]
        posv = [x["reviews"]["pos"] for x in v if x["reviews"]["pos"] is not None]
        gsum.append({"group": k, "games": len(v), "kr": sum("kr" in x["tiers"] for x in v),
                     "ccu_median": round(st.median(c)) if c else 0, "ccu_total": sum(c),
                     "depth_median": round(st.median(depth), 3) if depth else None,
                     "pos_median": round(st.median(posv), 1) if posv else None})
    gsum.sort(key=lambda r: -r["ccu_total"])
    out = {"built": now.strftime("%Y-%m-%d %H:%M"), "today": today, "rules": RULES,
           "counts": {k: sum(1 for x in games if (k in x["tiers"]) and x["status"] != "dropped") for k in ("kr", "top", "new")} |
                     {"kr_new": sum(1 for x in games if x["kr_new"]), "soon": sum(1 for x in games if x["kr_new"] and x["soon"])} |
                     {s: sum(1 for x in games if x["status"] == s) for s in ("active", "watch", "dropped")},
           "games": games, "groups": gsum, "events": events,
           "sources": {"ccu": "Steam 동접 3시간마다", "rank": "Steam 동접 순위·인기 신작 (하루 1번)",
                       "ach": "Steam 전체 유저 업적 달성률", "yt": "YouTube 최근 7일 업로드 조회수 상위 10개",
                       "est": "추정: 리뷰 1개당 판매 20~60개 × 할인가 × 70%"}}
    save_json(OUT, out, compact=True)
    return out


def main(argv=sys.argv[1:]):
    now = now_kst()
    roster = load_roster()
    if "--build" not in argv:
        today = now.date().isoformat()
        done = DAILY.read_text().strip() if DAILY.exists() else ""
        if done != today:
            res = daily(roster, today)
            DAILY.parent.mkdir(parents=True, exist_ok=True)
            DAILY.write_text(today + "\n")
            print(f"일일: 한국 {res['kr']} · 동접100 {res['top']} · 신작 {res['new']} · 리뷰 {res['reviews']} · "
                  f"업적 {res['ach']} · 유튜브 {res['yt']} · 사건 {len(res['events'])}")
        rows = sample_ccu(roster, now.strftime("%Y-%m-%d %H:%M"))
        print(f"동접 {len(rows)}건 (추적 {len(tracked(roster))}개)")
        save_json(ROSTER, roster)
    out = build(roster, now)
    print(f"화면 데이터: 게임 {len(out['games'])}개 · 묶음 {len(out['groups'])}개")


if __name__ == "__main__":
    main()
