"""정확도 측정용 비추천 리뷰를 무작위로 뽑는다.

사용법:  python scripts/sample_reviews.py

A, B 두 묶음을 겹치지 않게 뽑는다 (묶음마다 한국어 16건 + 영어 34건).
  - A: 사람이 먼저 분류하고 AI와 비교한다. 틀린 유형을 보고 지시문을 고친다.
  - B: 고친 지시문을 처음 보는 리뷰로 다시 잰다. 그 전에는 열어 보지 않는다.
이미 AI가 분류해 본 1.4.5 직후 7일(10/15~10/21)과 10자 미만 리뷰는 뺀다.
결과: eval/set_a.csv, eval/set_b.csv (이미 있으면 덮어쓰지 않고 멈춘다)
"""

import csv
import datetime as dt
import random

from review_window import ROOT, load

PER_SET = {"koreana": 16, "english": 34}
LAST_DAY = dt.date(2026, 12, 12)  # 나중에 다시 실행해도 같은 표본이 나오도록 고정
SEEN = (dt.date(2026, 10, 15), dt.date(2026, 10, 21))


def main():
    out = {s: ROOT / "eval" / f"set_{s}.csv" for s in "ab"}
    if any(p.exists() for p in out.values()):
        print("이미 표본이 있어서 멈췄습니다.")
        return 1
    rng = random.Random(20261213)
    sets = {"a": [], "b": []}
    for lang, n in PER_SET.items():
        pool = sorted((r for r in load() if r["language"] == lang and not r["voted_up"]
                       and r["day"] <= LAST_DAY and not SEEN[0] <= r["day"] <= SEEN[1]
                       and len(" ".join(r["review"].split())) >= 10), key=lambda r: r["id"])
        picked = rng.sample(pool, 2 * n)
        sets["a"] += picked[:n]
        sets["b"] += picked[n:]
    out["a"].parent.mkdir(exist_ok=True)
    for s, rows in sets.items():
        rng.shuffle(rows)
        with out[s].open("w", encoding="utf-8-sig", newline="") as f:
            w = csv.writer(f)
            w.writerow(["no", "review_id", "date", "language", "playtime_h", "review"])
            for i, r in enumerate(rows, 1):
                w.writerow([i, r["id"], r["day"], r["language"],
                            round((r["playtime_at_review_min"] or 0) / 60), " ".join(r["review"].split())])
        print(f"{out[s].relative_to(ROOT)}: {len(rows)}건")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
