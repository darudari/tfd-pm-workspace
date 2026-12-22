"""넥슨 오픈 API로 다른 넥슨 게임의 운영 정보를 모아 docs/pm-dashboard/nexon_games.json을 만든다 (넥슨 탭이 읽는다).

  - 메이플스토리 · 메이플스토리M · 마비노기 영웅전: 업데이트·이벤트·캐시샵 공지의 제목·주소·날짜 (최근 20개씩, 본문은 받지 않음)
  - 마비노기: 공지 API가 없어서 경매장 최근 1시간 거래를 카테고리·아이템별로 합친 숫자만
유저 정보가 담긴 API(캐릭터·길드·랭킹·뿔피리 대화)는 부르지 않는다. 공개 저장소라 개인정보를 남기지 않기 위해서다.
열쇠는 게임마다 따로 필요하다(GAMES의 key). 열쇠가 없는 게임은 건너뛴다. 하루 한 번 (.github/workflows/nexon_games.yml)

사용법:  python scripts/nexon_games.py
"""

import datetime as dt
import html
import json
import os
import re
import statistics
import sys
import time
import urllib.parse
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from collect import NEXON, get_json  # noqa: E402  (재시도 규칙을 같이 쓴다)
from common import KST, ROOT  # noqa: E402

OUT = ROOT / "docs" / "pm-dashboard" / "nexon_games.json"
KEEP_DAYS = 30     # 넥슨 오픈 API 고지: 받은 데이터는 30일 안에 갱신해야 한다. 그보다 오래된 것은 지운다
MAX_PAGES = 200    # 경매장 한 쪽 500건. 개발 단계 한도(하루 1,000번)를 넘지 않게 막는다
TOP = 10
# paths: 화면 종류 -> (API 주소, 응답에서 목록이 든 칸)
GAMES = [
    {"id": "maplestory", "name": "메이플스토리", "key": "NEXON_KEY_MAPLESTORY", "paths": {
        "update": ("notice-update", "update_notice"), "event": ("notice-event", "event_notice"), "shop": ("notice-cashshop", "cashshop_notice")}},
    {"id": "maplestorym", "name": "메이플스토리M", "key": "NEXON_KEY_MAPLESTORYM", "paths": {
        "update": ("notice-patch", "patch_notice"), "event": ("notice-event", "event_notice")}},
    {"id": "heroes", "name": "마비노기 영웅전", "key": "NEXON_KEY_HEROES", "paths": {
        "update": ("notice-patch", "patch_notice"), "event": ("notice-event", "event_notice")}},
    {"id": "mabinogi", "name": "마비노기", "key": "NEXON_KEY_MABINOGI"},
]


def day(text):
    """API 날짜(메이플은 KST, 나머지는 UTC) -> 한국 날짜"""
    try:
        return dt.datetime.fromisoformat(text.replace("Z", "+00:00")).astimezone(KST).date().isoformat()
    except (AttributeError, ValueError):
        return ""


def safe_url(url):
    u = urllib.parse.urlsplit(url or "")
    host = u.hostname or ""
    return url if u.scheme == "https" and (host == "nexon.com" or host.endswith(".nexon.com")) else ""


def near(month, date, base):
    """제목 속 '12/17'에는 연도가 없다 -> 글이 올라온 날과 가장 가까운 해로 정한다"""
    base = dt.date.fromisoformat(base)
    days = []
    for y in (base.year - 1, base.year, base.year + 1):
        try:
            days.append(dt.date(y, int(month), int(date)))
        except ValueError:
            pass
    return min(days, key=lambda d: abs(d - base)).isoformat() if days else ""


def notice(row):
    """공지 한 건에서 화면에 쓸 칸만 남긴다.
    메이플스토리M은 이벤트 기간을 제목에만 적고(12/17 ~ 2/4), 패치노트를 하루 전에 올린다(12/3(목) 패치노트). 그래서 제목의 날짜를 읽는다"""
    title = " ".join(html.unescape(str(row.get("title") or "")).split())
    n = {"title": title[:120], "url": safe_url(row.get("url")), "date": day(row.get("date")),
         "start": day(row.get("date_event_start") or row.get("date_sale_start")),
         "end": day(row.get("date_event_end") or row.get("date_sale_end")),
         "always": str(row.get("ongoing_flag")).lower() == "true"}
    if not n["date"]:
        return n
    term = re.search(r"\s*\((\d{1,2})/(\d{1,2})\s*~\s*(?:(\d{1,2})/(\d{1,2}))?\s*\)$", title)
    if term and not n["start"] and not n["end"]:
        n["title"] = title[:term.start()][:120]
        n["start"] = near(term[1], term[2], n["date"])
        n["end"] = near(term[3], term[4], n["start"]) if term[3] and n["start"] else ""
    told = re.match(r"(?:\([^)]*\)\s*)?(\d{1,2})/(\d{1,2})\([월화수목금토일]\)", title)
    if told:
        real = near(told[1], told[2], n["date"])
        if real and abs((dt.date.fromisoformat(real) - dt.date.fromisoformat(n["date"])).days) <= 14:
            n["date"] = real
    return n


def notices(game, call):
    out = {}
    for kind, (path, field) in game["paths"].items():
        rows = [notice(r) for r in call(f"/{game['id']}/v1/{path}")[field]]
        # 마비노기 영웅전은 테스트 서버 글도 같은 목록에 올린다. 업데이트 간격에는 정식 서버만 센다
        out[kind] = [n for n in rows if kind != "update" or "테스트 서버" not in n["title"]]
    return out


def auction(call, old, today, pause=0.25):
    """경매장 최근 1시간 거래 -> 합계·카테고리·아이템 숫자. 거래 한 건 한 건은 저장하지 않는다"""
    rows, cursor = [], ""
    for _ in range(MAX_PAGES):
        d = call("/mabinogi/v1/auction/history" + (f"?cursor={urllib.parse.quote(cursor)}" if cursor else ""))
        rows += d["auction_history"]
        cursor = d.get("next_cursor") or ""
        if not cursor:
            break
        time.sleep(pause)
    if not rows:
        raise RuntimeError("경매장 거래가 0건")
    cats, items = defaultdict(lambda: [0, 0]), defaultdict(list)
    for r in rows:
        c = cats[r["auction_item_category"]]
        c[0] += 1
        c[1] += r["auction_price_per_unit"] * r["item_count"]
        items[r["item_name"]].append(r["auction_price_per_unit"])
    gold = sum(c[1] for c in cats.values())
    since = (dt.date.fromisoformat(today) - dt.timedelta(days=KEEP_DAYS)).isoformat()
    days = [d for d in old.get("days", []) if since < d[0] != today] + [[today, len(rows), gold]]
    return {"trades": len(rows), "gold": gold, "partial": bool(cursor), "days": days,
            "cats": [[k, *v] for k, v in sorted(cats.items(), key=lambda x: -x[1][1])[:TOP]],
            "items": [[k, len(v), round(statistics.median(v))] for k, v in sorted(items.items(), key=lambda x: -len(x[1]))[:TOP]]}


def build(old, keys, now, fetch=get_json, pause=0.25):
    """열쇠가 있는 게임만 새로 받는다. 실패한 게임은 30일까지 지난 데이터를 그대로 둔다 -> (결과, 오류 목록)"""
    before, today = {g["id"]: g for g in old.get("games", [])}, now.date().isoformat()
    oldest = (now.date() - dt.timedelta(days=KEEP_DAYS)).isoformat()
    games, errors = [], []
    for g in GAMES:
        prev, key = before.get(g["id"], {}), keys.get(g["key"], "").strip()
        if key:
            def call(path, key=key):
                return fetch(NEXON + path, headers={"x-nxopen-api-key": key})
            try:
                data = notices(g, call) if "paths" in g else auction(call, prev, today, pause)
                games.append({"id": g["id"], "name": g["name"], "at": now.strftime("%Y-%m-%d %H:%M"), **data})
                continue
            except (RuntimeError, KeyError, TypeError, ValueError) as e:
                errors.append(f"{g['name']}: {type(e).__name__} {e}")
        if prev.get("at", "")[:10] > oldest:
            games.append(prev)
    return {"games": games}, errors


def main():
    old = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    out, errors = build(old, os.environ, dt.datetime.now(KST))
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print("넥슨 게임:", ", ".join(f"{g['name']}({g['at']})" for g in out["games"]) or "등록된 열쇠 없음")
    if errors:
        raise SystemExit("못 받은 게임이 있음\n" + "\n".join(errors))


if __name__ == "__main__":
    main()
