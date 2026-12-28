"""챗봇(/voc)이 먼저 읽을 요약을 미리 계산해 한 파일에 모은다.

사용법:  python scripts/build_summary.py

원본(리뷰 원문, 패치노트, 리더보드 등)은 수십 MB라 질문마다 전부 읽으면 느리고 비싸다.
그래서 이미 계산해 둔 결과만 모아 작은 파일 하나로 만든다. 근거 원문이 필요할 때만 search.py로 찾는다.
  - updates: 업데이트별 전후 비추천 비율·평소 대비 순위 + 패치노트 요약·핵심 변경 3개
  - competitors: 비교 게임 업데이트 결과
  - cards: 판단 카드 제목·판정·등급
  - reviews_by_month: 저장한 리뷰의 월별 건수·비추천 비율·많이 쓴 언어
  - achievements: 업적 달성률 상위·하위와 비교 게임 순위
분석 결과를 다시 만들면(tfd_history.py, compare_games.py, achievements.py) 이것도 다시 실행한다.
결과: reports/summary.json
"""

import collections
import csv
import datetime as dt
import json

from compare_games import EXCLUDE
from review_window import KST, ROOT, load

R = ROOT / "reports"
TAGS = ROOT / "data" / "tfd_history" / "tags"


def rows(name):
    path = R / name
    if not path.exists():
        return []
    with path.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def excluded(date, days=14):
    """직전 14일이나 직후 14일이 '비교하지 않는 기간'(스팀 어워드 등)과 겹치면 True. 기다려도 결과가 나오지 않는다."""
    day, w = dt.date.fromisoformat(date), dt.timedelta(days=days)
    return any(a in ("*", "2074920") and s <= day + w and e >= day - w for a, s, e in EXCLUDE)


def main():
    updates = []
    for r in rows("tfd_history.csv"):
        tag = TAGS / f"{r['version']}.json"
        t = json.loads(tag.read_text(encoding="utf-8")) if tag.exists() else {}
        updates.append({**r, "season_start": t.get("season_start"),
                        "excluded": not r["change7_pp"] and excluded(r["date"]), "summary": t.get("summary"),
                        "top3": t.get("top3"), "source": f"reports/tfd_history.csv, data/tfd_history/tags/{r['version']}.json"})

    cards = [{k: c[k] for k in ("id", "verdict", "grade", "bm", "title")} | {"source": "reports/cards.json"}
             for c in json.loads((R / "cards.json").read_text(encoding="utf-8"))]

    months = collections.defaultdict(lambda: [0, 0, collections.Counter()])
    for rv in load():
        m = months[rv["day"].strftime("%Y-%m")]
        m[0] += 1
        m[1] += not rv.get("voted_up")
        m[2][rv.get("language")] += 1
    by_month = [{"month": k, "reviews": n, "negative_pct": round(100 * neg / n, 1),
                 "top_languages": [l for l, _ in lang.most_common(3)]} for k, (n, neg, lang) in sorted(months.items())]

    ach = rows("achievements_tfd.csv")
    comp = rows("achievements_compare.csv")
    summary = {
        "built_at_kst": dt.datetime.now(KST).isoformat(timespec="seconds"),
        "how_to_read": "비추천 비율 단위는 %, change는 %p. rank7/rank14는 같은 게임 평소 날짜 대비 순위(0~100), "
                       "둘 다 90 이상이면 '평소보다 나빠짐'. 적용일 당일은 전후 양쪽에서 뺌. "
                       "우리 게임은 updates 값을 쓴다(앞뒤 182일과 비교). competitors 안의 우리 게임 행은 "
                       "2026-06 이후 날짜와 비교해 순위가 조금 다르다.",
        "updates": updates,
        "update_types": rows("tfd_update_types.csv"),
        "competitors": rows("competitors.csv"),
        "cards": cards,
        "reviews_by_month": by_month,
        "achievements": {"tfd_top5": ach[:5], "tfd_bottom5": ach[-5:],
                         "compare": [r for r in comp if r["group"]], "games_compared": len(comp),
                         "source": "reports/achievements_tfd.csv, reports/achievements_compare.csv"},
    }
    out = R / "summary.json"
    out.write_text(json.dumps(summary, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"업데이트 {len(updates)}건, 카드 {len(cards)}장, 리뷰 {sum(m['reviews'] for m in by_month)}건 요약 "
          f"-> {out.relative_to(ROOT)} ({out.stat().st_size // 1024}KB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
