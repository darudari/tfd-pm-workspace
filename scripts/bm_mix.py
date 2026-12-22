"""게임마다 최근 Steam 리뷰가 '전투'와 '외형' 중 무엇을 더 이야기하는지 센다 → docs/pm-dashboard/bm_mix.json
대시보드 첫 화면(BM 반응 비교)의 "왜 게임마다 다를까" 칸이 읽는다.

- 게임마다 최근 리뷰 1,000건(모든 언어)을 Steam WebAPI로 읽는다. 열쇠 없음, AI 없음, 비용 0.
- 15자 이상인 리뷰에서 키워드가 한 번이라도 나온 리뷰 비율(%)만 남긴다. 리뷰 글·아이디는 저장하지 않는다.
- 하루 한 번 (.github/workflows/looter_games.yml 안에서 같이 돈다)

사용법:  python scripts/bm_mix.py
"""

import datetime as dt
import json
import re
import sys
import time
import urllib.parse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from collect import get_json  # noqa: E402  (재시도 규칙을 같이 쓴다)
from common import KST, ROOT  # noqa: E402

GAMES = [  # [appid, 화면 이름] — summary.json competitors 와 같은 게임 + 원스 휴먼
    ["2074920", "퍼스트 디센던트"], ["2139460", "원스 휴먼"], ["578080", "배틀그라운드"],
    ["2073850", "더 파이널스"], ["230410", "워프레임"], ["1172470", "에이펙스 레전드"],
]
WANT = 1000
MIN_LEN = 15
# 여러 언어 키워드 (영어·러시아어·중국어·한국어·포르투갈어·스페인어·독일어)
COMBAT = re.compile(r"gunplay|combat|shoot|\bguns?\b|weapon|\bbuilds?\b|\bboss|fight|стрельб|\bбо[йия]|оруж|билд|босс|"
                    r"战斗|枪|射击|手感|武器|打击|전투|타격|사격|손맛|무기|보스|빌드|\b총|combate|\btiro|armas|kampf|waffe", re.I)
COSMETIC = re.compile(r"\bskins?\b|cosmetic|outfit|costume|fashion|waifu|character design|скин|косметик|костюм|наряд|"
                      r"皮肤|外观|时装|服装|颜值|老婆|스킨|코스튬|외형|치장|\b옷|예쁘|이쁘|cosmético|roupa|aparência", re.I)


def reviews(appid):
    out, cursor = [], "*"
    while len(out) < WANT:
        inp = {"appid": int(appid), "filter": 1, "languages": ["all"], "review_type": 0, "purchase_type": 1,
               "num_per_page": 100, "cursor": cursor, "filter_offtopic_activity": False}
        data = get_json("https://api.steampowered.com/IUserReviewsService/GetAppReviews/v1/?"
                        + urllib.parse.urlencode({"input_json": json.dumps(inp)})).get("response", {})
        batch = data.get("reviews", [])
        out += batch
        if not batch or data.get("cursor") in (None, cursor):
            break
        cursor = data["cursor"]
        time.sleep(0.7)
    return out[:WANT]


def main():
    rows = []
    for appid, name in GAMES:
        rs = [r for r in reviews(appid) if len((r.get("review") or "").strip()) >= MIN_LEN]
        if not rs:
            continue
        c = sum(1 for r in rs if COMBAT.search(r["review"]))
        k = sum(1 for r in rs if COSMETIC.search(r["review"]))
        first = min(r["timestamp_created"] for r in rs)
        rows.append({"appid": appid, "name": name, "n": len(rs), "combat_pct": round(c * 100 / len(rs), 1),
                     "cosmetic_pct": round(k * 100 / len(rs), 1),
                     "from": dt.datetime.fromtimestamp(first, KST).strftime("%Y-%m-%d")})
        print(name, rows[-1])
    if not rows:
        sys.exit("리뷰를 하나도 못 받았어요")
    out = {"built_kst": dt.datetime.now(KST).strftime("%Y-%m-%d %H:%M"),
           "how": f"게임마다 최근 Steam 리뷰 {WANT}건 중 {MIN_LEN}자 이상인 리뷰에서 키워드가 나온 비율(%). 여러 언어 키워드.",
           "games": sorted(rows, key=lambda r: -r["cosmetic_pct"])}
    (ROOT / "docs" / "pm-dashboard" / "bm_mix.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
