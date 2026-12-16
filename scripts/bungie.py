"""Destiny 2 공식 API(Bungie)로 '메타 집중도'를 모은다 (시험판).

사용법:  python scripts/bungie.py          (하루 한 번, 약 3~5분)

API 키: 환경 변수 BUNGIE_API_KEY 에서만 읽는다. 파일에 적거나 커밋하지 않는다.
  - 내 컴퓨터(Windows):  setx BUNGIE_API_KEY "발급받은키"   (새 터미널부터 적용)
  - GitHub Actions:      저장소 Settings -> Secrets and variables -> Actions -> BUNGIE_API_KEY
키가 없으면 아무것도 안 하고 끝난다.

무엇을 재나 (TFD '상위 파티 계승자 사용 비율'과 같은 모양)
  Bungie에는 리더보드가 없어서, 최근 끝난 게임 기록(PGCR)을 무작위로 뽑아 본다.
  - 활동 묶음: 엔드게임 PvE(레이드·던전·그랜드마스터/점수 나이트폴), PvP(시련 포함)
  - 묶음마다: 클래스 비율(타이탄·헌터·워록), 무기 사용 비율(그 무기로 처치한 플레이어 비율), 집중도(1등·상위 3개 비율)
  개인 기록(닉네임, 계정 id)은 저장하지 않고 묶음 숫자만 저장한다.
저장: data/rivals/1085660/bungie/<날짜>.json, 무기 이름 캐시 data/rivals/1085660/bungie/names.json
표준 라이브러리만 사용한다.
"""

import datetime as dt
import json
import os
import random
import time
import urllib.error
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "rivals" / "1085660" / "bungie"
KEY = os.environ.get("BUNGIE_API_KEY", "").strip()
API = "https://www.bungie.net/Platform"
STATS = "https://stats.bungie.net/Platform"  # PGCR 은 이 주소에서만 준다
GROUPS = {  # DestinyActivityModeType 번호
    "엔드게임 PvE": {4, 82, 46},   # Raid, Dungeon, ScoredNightfall
    "PvP": {5, 84},                # AllPvP, TrialsOfOsiris
}
WANT = 150          # 묶음마다 모을 게임 수
MAX_TRIES = 1000    # 하루 요청 상한 (Actions 30분 제한 안에 끝나게. 못 채우면 모은 만큼 저장)
WINDOW = 3_000_000  # 최신 기록 id 에서 이만큼 아래까지만 뽑는다 (대략 최근 하루치)
CLASSES = {"Titan": "타이탄", "Hunter": "헌터", "Warlock": "워록"}


def call(url):
    req = urllib.request.Request(url, headers={"X-API-Key": KEY, "User-Agent": "tfd-update-tracker/1.0"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                body = json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503) and attempt < 2:
                time.sleep(2 * (attempt + 1))
                continue
            try:
                body = json.loads(e.read().decode("utf-8"))
            except Exception:
                return None
        except (urllib.error.URLError, TimeoutError):
            if attempt < 2:
                time.sleep(2)
                continue
            return None
        if body.get("ErrorCode") == 1:
            return body.get("Response")
        if body.get("ThrottleSeconds"):
            time.sleep(body["ThrottleSeconds"])
            continue
        return None  # 없는 기록(PGCRNotFound 등)
    return None


def pgcr(i):
    return call(f"{STATS}/Destiny2/Stats/PostGameCarnageReport/{i}/")


def latest_id(seed):
    """가장 최근 기록 id 찾기: 있는 id 에서 두 배씩 올라가며 없는 곳을 찾고, 그 사이를 반씩 좁힌다.
    id 사이에 빈칸이 있어서 근처 몇 개를 같이 확인한다."""
    exists = lambda i: any(pgcr(i + k) for k in (0, 1, 7, 31))
    lo, step = seed, 1_000_000
    while lo > 1000 and not exists(lo):  # 시작점이 너무 높으면 내려간다
        lo = int(lo * 0.9)
    while exists(lo + step):
        lo, step = lo + step, step * 2
    hi = lo + step
    while hi - lo > 2000:
        mid = (lo + hi) // 2
        lo, hi = (mid, hi) if exists(mid) else (lo, mid)
    return lo


def group_of(report):
    modes = set(report.get("activityDetails", {}).get("modes", []))
    for name, want in GROUPS.items():
        if modes & want:
            return name
    return None


def names_for(hashes):
    path = OUT / "names.json"
    cache = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    for h in hashes:
        if cache.get(str(h), str(h)) != str(h):  # 이름을 못 찾아 번호로 남은 것은 다시 조회
            continue
        for _ in range(2):  # 실패하면 한 번 더
            d = call(f"{API}/Destiny2/Manifest/DestinyInventoryItemDefinition/{h}/?lc=ko")
            if d:
                break
            time.sleep(1)
        cache[str(h)] = (d or {}).get("displayProperties", {}).get("name") or str(h)
        time.sleep(0.1)
    path.write_text(json.dumps(cache, ensure_ascii=False, indent=1), encoding="utf-8")
    return cache


def share(counter, total, top=15):
    return [[k, round(v * 100 / total, 1)] for k, v in counter.most_common(top)] if total else []


def main():
    if not KEY:
        print("bungie: BUNGIE_API_KEY 없음 -> 건너뜀")
        return 0
    OUT.mkdir(parents=True, exist_ok=True)
    state_path = OUT / "state.json"
    state = json.loads(state_path.read_text(encoding="utf-8")) if state_path.exists() else {"last_id": 14_000_000_000}
    top = latest_id(state["last_id"])
    print(f"bungie: 최신 기록 id 약 {top}")
    games = defaultdict(int)
    players = defaultdict(int)
    cls = defaultdict(Counter)
    weap = defaultdict(Counter)
    tries = 0
    seen = set()
    while tries < MAX_TRIES and any(games[g] < WANT for g in GROUPS):
        i = random.randint(top - WINDOW, top)
        if i in seen:
            continue
        seen.add(i)
        tries += 1
        r = pgcr(i)
        time.sleep(0.05)
        if not r:
            continue
        g = group_of(r)
        if not g or games[g] >= WANT:
            continue
        games[g] += 1
        for e in r.get("entries", []):
            p = e.get("player", {})
            players[g] += 1
            cls[g][CLASSES.get(p.get("characterClass"), p.get("characterClass") or "?")] += 1
            used = {w.get("referenceId") for w in (e.get("extended") or {}).get("weapons", []) or [] if w.get("referenceId")}
            for h in used:
                weap[g][h] += 1
    tops = {h for g in weap for h, _ in weap[g].most_common(15)}
    names = names_for(tops)
    day = dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).date().isoformat()
    out = {"date_kst": day, "latest_pgcr_id": top, "requests": tries, "groups": {}}
    for g in GROUPS:
        w = Counter({names.get(str(h), str(h)): n for h, n in weap[g].items()})
        ws = share(w, players[g])
        out["groups"][g] = {
            "games": games[g], "players": players[g],
            "class_share": share(cls[g], players[g], 3),
            "weapon_share": ws,  # 그 무기로 1명 이상 처치한 플레이어 비율(%)
            "top1": ws[0][1] if ws else None, "top3_avg": round(sum(x[1] for x in ws[:3]) / 3, 1) if len(ws) >= 3 else None,
        }
        print(f"  {g}: 게임 {games[g]}판, 플레이어 {players[g]}명, 1등 무기 {ws[0] if ws else '-'}")
    (OUT / f"{day}.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    state_path.write_text(json.dumps({"last_id": top}), encoding="utf-8")
    print(f"-> {(OUT / f'{day}.json').relative_to(ROOT)} (요청 {tries}번)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
