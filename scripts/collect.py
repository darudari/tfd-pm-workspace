"""퍼스트 디센던트 업데이트 검증용 데이터 수집기.

매일 GitHub Actions에서 실행되어 아래 데이터를 data/ 폴더에 저장한다.
  1) 넥슨 오픈 API 메타데이터 (ko, en)  -> data/meta/        (덮어쓰기, git 기록 = 버전 이력)
  2) 넥슨 오픈 API 리더보드              -> data/leaderboard/ (날짜별, API Key 필요)
  3) Steam 리뷰                          -> data/steam/reviews/ (월별, 리뷰 원문 최초본 보존)
  4) Steam 리뷰 요약·동시접속자          -> data/steam/daily_summary.csv
  5) Steam 공지(패치노트)                -> data/steam/news/
  6) 넥슨 오픈 API 추천 모듈             -> data/recommendation/ (날짜별, API Key 필요)

표준 라이브러리만 사용한다.
"""

import csv
import datetime as dt
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"

NEXON = "https://open.api.nexon.com"
API_KEY = os.environ.get("NEXON_API_KEY", "").strip()
STEAM_APP_ID = "2074920"  # The First Descendant
LANGS = ["ko", "en"]
REVIEW_LOOKBACK_DAYS = 3  # 매일 돌지만 하루 실패해도 빈틈이 없도록 3일치를 다시 확인

KST = dt.timezone(dt.timedelta(hours=9))
NOW = dt.datetime.now(KST)
TODAY = NOW.strftime("%Y-%m-%d")

META_PATHS = [
    "{lang}/descendant.json", "{lang}/weapon.json", "{lang}/module.json",
    "{lang}/reactor.json", "{lang}/external-component.json", "{lang}/reward.json",
    "{lang}/stat.json", "{lang}/void-battle.json", "{lang}/title.json",
    "descendant-level-detail.json", "mastery-rank-level-detail.json",
    "{lang}/consumable-material.json", "{lang}/research.json",
    "amorphous-reward.json", "{lang}/acquisition-detail.json",
    "{lang}/weapon-type.json", "{lang}/fellow.json", "fellow-level-detail.json",
    "{lang}/tier.json", "core-slot.json", "{lang}/core-type.json",
    "{lang}/descendant-group.json", "adapt-level.json",
    "arche-tuning-board-group.json", "arche-tuning-board.json",
    "{lang}/arche-tuning-node.json", "{lang}/customizing-item.json",
    "{lang}/medal.json", "{lang}/vehicle.json", "{lang}/collectible-item.json",
    "{lang}/node-item.json", "{lang}/node-socket-type.json",
]

# 추천 모듈을 모을 대상. 날짜끼리 비교해야 하므로 순위가 바뀌어도 목록은 고정해 둔다.
# 계승자: 2026-12-11~12 보이드 요격전 상위 파티에 많이 들어간 5명 / 무기: 최고 등급(Tier4) 전부
RECO_DESCENDANTS = {
    "101000020": "얼티밋 글레이", "101000027": "세레나", "101000037": "모네",
    "101000034": "얼티밋 에시모", "101000035": "레이븐",
}
# 보스: 현재 시즌 "보이드 요격전: 임계점 돌파" 리더보드 보스 (2026-11-17 ~ 2027-02-18 KST). 시즌이 바뀌면 새 보스를 추가한다
RECO_BATTLES = {"653000004": "아이스 메이든"}

errors = []


def get_json(url, headers=None, retries=3):
    req = urllib.request.Request(url, headers={"User-Agent": "tfd-update-tracker/1.0", **(headers or {})})
    for attempt in range(retries):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", "replace")[:200]
            if e.code in (429, 500, 502, 503) and attempt < retries - 1:
                time.sleep(2 * (attempt + 1))
                continue
            raise RuntimeError(f"HTTP {e.code} {url} {body}")
        except (urllib.error.URLError, TimeoutError) as e:
            if attempt < retries - 1:
                time.sleep(2 * (attempt + 1))
                continue
            raise RuntimeError(f"{e} {url}")


def write_json(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    # 정렬 + 들여쓰기로 저장해야 git diff가 '무엇이 바뀌었는지' 깔끔하게 보여준다
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")


# 1) 메타데이터 ---------------------------------------------------------------
def collect_meta():
    seen = set()
    for lang in LANGS:
        for p in META_PATHS:
            rel = p.format(lang=lang)
            if rel in seen:  # 언어 구분 없는 파일은 한 번만
                continue
            seen.add(rel)
            try:
                data = get_json(f"{NEXON}/static/tfd/meta/{rel}")
                write_json(DATA / "meta" / rel, data)
            except Exception as e:
                errors.append(f"meta {rel}: {e}")
            time.sleep(0.3)
    print(f"meta: {len(seen)} files")


# 2) 리더보드 (API Key 필요) --------------------------------------------------
def collect_leaderboards():
    if not API_KEY:
        print("leaderboard: NEXON_API_KEY 없음 -> 건너뜀")
        return
    headers = {"x-nxopen-api-key": API_KEY}
    boards = {
        "void-intercept-battle": {"contents_type": "RiskMode"},
        "void-erosion-purge-challenge": {},
    }
    # 솔로 리더보드는 계승자별로만 조회됨 -> 메타데이터의 계승자 목록으로 반복 (하루 약 100건, 한도 1,000건)
    desc_file = DATA / "meta" / "ko" / "descendant.json"
    desc_ids = [d["descendant_id"] for d in json.loads(desc_file.read_text(encoding="utf-8"))] if desc_file.exists() else []
    variants = [{"leaderboard_type": "Squad", "squad_user_count": n} for n in (2, 3, 4)] + [
        {"leaderboard_type": "Solo", "descendant_id": d} for d in desc_ids
    ]
    # 하루치(약 80개)를 한 파일에 묶는다. 작은 파일이 매일 80개씩 늘어나는 것을 막기 위해서다.
    # 오늘 파일이 이미 있으면 받은 항목은 건너뛰고(재수집 방지), 10개마다 중간 저장해 끊겨도 그 지점부터 이어받는다.
    out = DATA / "leaderboard" / f"{TODAY}.json"
    saved = json.loads(out.read_text(encoding="utf-8")) if out.exists() else {}
    n = 0
    for board, extra in boards.items():
        for v in variants:
            params = {**extra, **v, "platform_type": "All"}
            suffix = v.get("squad_user_count") or v.get("descendant_id")
            name = f"{board}_{v['leaderboard_type']}_{suffix}"
            if name in saved:
                continue
            try:
                got = get_json(f"{NEXON}/tfd/v1/leaderboard/{board}?{urllib.parse.urlencode(params)}", headers)
                for row in got.get("leaderboard", []):   # 공개 저장소라 유저 닉네임은 저장하지 않는다
                    for m in row.get("member", []):
                        m.pop("user_name", None)
                saved[name] = got
                n += 1
                if n % 10 == 0:
                    write_json(out, saved)
            except Exception as e:
                errors.append(f"leaderboard {name}: {e}")
            time.sleep(0.5)
    if saved:
        write_json(out, saved)
    print(f"leaderboard: {n} new, {len(saved)} total")


# 3) Steam 리뷰 ---------------------------------------------------------------
def collect_reviews():
    # 첫 실행이면 업데이트 전 기준선을 위해 90일치를 한 번에 받는다
    first_run = not (DATA / "steam" / "reviews").exists()
    cutoff = time.time() - (90 if first_run else REVIEW_LOOKBACK_DAYS) * 86400
    fetched, cursor, summary = [], "*", None
    for _ in range(200):  # 안전장치: 최대 2만 건
        # 2026-10-22부터 store.steampowered.com/appreviews 는 막혔고 아래 WebAPI로 바뀜 (키 불필요)
        # filter 1=Recent, review_type 0=All, purchase_type 1=All
        # filter_offtopic_activity=False: 리뷰 폭탄도 포함 (업데이트 반응 분석에서는 그것도 반응이므로)
        inp = {
            "appid": int(STEAM_APP_ID), "filter": 1, "languages": ["all"], "review_type": 0,
            "purchase_type": 1, "num_per_page": 100, "cursor": cursor, "filter_offtopic_activity": False,
        }
        data = get_json(
            "https://api.steampowered.com/IUserReviewsService/GetAppReviews/v1/?"
            + urllib.parse.urlencode({"input_json": json.dumps(inp)})
        ).get("response", {})
        if summary is None:
            summary = data.get("query_summary", {})
        batch = data.get("reviews", [])
        fetched.extend(batch)
        if not batch or batch[-1]["timestamp_created"] < cutoff or data.get("cursor") in (None, cursor):
            break
        cursor = data["cursor"]
        time.sleep(1)

    # 월별 파일에 리뷰 id 기준으로 저장. 이미 있는 리뷰가 수정됐으면 원문은 두고 수정본을 edits에 추가.
    by_month = {}
    for r in fetched:
        month = dt.datetime.fromtimestamp(r["timestamp_created"], KST).strftime("%Y-%m")
        by_month.setdefault(month, []).append(r)
    new_count = edit_count = 0
    for month, reviews in by_month.items():
        path = DATA / "steam" / "reviews" / f"{month}.json"
        store = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
        for r in reviews:
            rid = r["recommendationid"]
            slim = {
                "created": r["timestamp_created"],
                "updated": r["timestamp_updated"],
                "language": r.get("language"),
                "voted_up": r.get("voted_up"),
                "review": r.get("review"),
                "playtime_at_review_min": r.get("author", {}).get("playtime_at_review"),
                "playtime_forever_min": r.get("author", {}).get("playtime_forever"),
                "votes_up": r.get("votes_up"),
                "first_seen": TODAY,
            }
            if rid not in store:
                store[rid] = slim
                new_count += 1
            else:
                old = store[rid]
                if r["timestamp_updated"] != old["updated"] and all(
                    e["updated"] != r["timestamp_updated"] for e in old.get("edits", [])
                ):
                    old.setdefault("edits", []).append(
                        {"updated": r["timestamp_updated"], "voted_up": r.get("voted_up"), "review": r.get("review")}
                    )
                    edit_count += 1
                old["votes_up"] = r.get("votes_up")
        write_json(path, store)
    print(f"reviews: fetched {len(fetched)}, new {new_count}, edited {edit_count}")
    return summary or {}


# 4) 일별 요약 ----------------------------------------------------------------
def write_daily_summary(review_summary):
    players = None
    try:
        players = get_json(
            f"https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid={STEAM_APP_ID}"
        )["response"].get("player_count")
    except Exception as e:
        errors.append(f"players: {e}")
    path = DATA / "steam" / "daily_summary.csv"
    path.parent.mkdir(parents=True, exist_ok=True)
    rows = []
    if path.exists():
        with path.open(encoding="utf-8") as f:
            rows = [r for r in csv.DictReader(f) if r["date"] != TODAY]
    rows.append({
        "date": TODAY,
        "collected_at_kst": NOW.strftime("%Y-%m-%d %H:%M"),
        "current_players": players,
        "total_reviews": review_summary.get("total_reviews"),
        "total_positive": review_summary.get("total_positive"),
        "total_negative": review_summary.get("total_negative"),
        "review_score_desc": review_summary.get("review_score_desc"),
    })
    with path.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[-1].keys()))
        w.writeheader()
        w.writerows(rows)


# 5) Steam 공지(패치노트) -----------------------------------------------------
def collect_news():
    data = get_json(
        f"https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid={STEAM_APP_ID}&count=50&maxlength=0"
    )
    n = 0
    for item in data.get("appnews", {}).get("newsitems", []):
        date = dt.datetime.fromtimestamp(item["date"], KST).strftime("%Y-%m-%d")
        path = DATA / "steam" / "news" / f"{date}_{item['gid']}.json"
        if not path.exists():
            write_json(path, item)
            n += 1
    print(f"news: {n} new")


# 6) 추천 모듈 (API Key 필요) -------------------------------------------------
def collect_recommendations():
    if not API_KEY:
        print("recommendation: NEXON_API_KEY 없음 -> 건너뜀")
        return
    weapons = json.loads((DATA / "meta" / "ko" / "weapon.json").read_text(encoding="utf-8"))
    weapon_ids = sorted(w["weapon_id"] for w in weapons if w["weapon_tier_id"] == "Tier4")
    modules = lambda part: [m["module_id"] for m in (part or {}).get("recommendation") or []]
    rows = []
    for battle in RECO_BATTLES:
        for desc in RECO_DESCENDANTS:
            for weapon in weapon_ids:
                # period 0 = 최근 7일. 보이드 요격전 성공 기록이 부족한 조합은 빈 값으로 온다
                ids = {"descendant_id": desc, "weapon_id": weapon, "void_battle_id": battle}
                try:
                    data = get_json(
                        f"{NEXON}/tfd/v1/recommendation/module?{urllib.parse.urlencode({**ids, 'period': 0})}",
                        {"x-nxopen-api-key": API_KEY},
                    )
                    rows.append({**ids, "descendant_modules": modules(data.get("descendant")),
                                 "weapon_modules": modules(data.get("weapon"))})
                except Exception as e:
                    errors.append(f"recommendation {desc}/{weapon}/{battle}: {e}")
                time.sleep(0.5)
    if rows:
        write_json(DATA / "recommendation" / f"{TODAY}.json", rows)
    empty = sum(not r["descendant_modules"] and not r["weapon_modules"] for r in rows)
    print(f"recommendation: {len(rows)} rows, empty {empty}")


def main():
    steps = [("meta", collect_meta), ("leaderboard", collect_leaderboards),
             ("recommendation", collect_recommendations), ("news", collect_news)]
    for name, fn in steps:
        try:
            fn()
        except Exception as e:
            errors.append(f"{name}: {e}")
    try:
        summary = collect_reviews()
    except Exception as e:
        errors.append(f"reviews: {e}")
        summary = {}
    write_daily_summary(summary)

    (DATA / "last_run.json").write_text(
        json.dumps({"run_at_kst": NOW.isoformat(timespec="seconds"), "errors": errors}, ensure_ascii=False, indent=1)
        + "\n",
        encoding="utf-8",
    )
    if errors:
        print("ERRORS:\n  " + "\n  ".join(errors))
    # 일부 실패해도 받은 데이터는 커밋되도록 0으로 종료. 메타데이터가 통째로 실패했을 때만 실패 처리.
    sys.exit(1 if any(e.startswith("meta") for e in errors) and not (DATA / "meta").exists() else 0)


if __name__ == "__main__":
    main()
