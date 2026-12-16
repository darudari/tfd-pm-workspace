"""사람 분류와 AI 분류가 얼마나 일치하는지 계산한다.

사용법:  python scripts/score_labels.py a     (b 묶음은 b)

eval/human_labels_a.csv (사람) 와 eval/ai_labels_a.csv (AI) 를 비교한다.
  - 일치율: 주된 주제가 같은 비율과 오차 범위(95%)
  - 비교 기준: 가장 많은 주제 하나만 계속 찍었을 때의 일치율. 이보다 높아야 의미가 있다
  - 주제별 일치 수, 서로 다르게 본 리뷰 목록 -> eval/mismatch_a.csv
"""

import csv
import sys
from collections import Counter

from make_label_page import EVAL, topics


def read(name):
    with (EVAL / name).open(encoding="utf-8-sig", newline="") as f:
        return {r["review_id"]: r for r in csv.DictReader(f)}


def interval(k, n, z=1.96):
    """윌슨 구간: 표본이 작을 때도 쓸 수 있는 비율의 오차 범위."""
    p, d = k / n, 1 + z * z / n
    mid = (p + z * z / (2 * n)) / d
    half = z * (p * (1 - p) / n + z * z / (4 * n * n)) ** 0.5 / d
    return 100 * (mid - half), 100 * (mid + half)


def main():
    s = sys.argv[1] if len(sys.argv) > 1 else ""
    if s not in ("a", "b"):
        print(__doc__)
        return 1
    if not (EVAL / f"human_labels_{s}.csv").exists():
        print(f"eval/human_labels_{s}.csv 가 없습니다. eval/label_{s}.html 에서 먼저 분류하세요.")
        return 1
    reviews, human, ai = (read(f"{n}_{s}.csv") for n in ("set", "human_labels", "ai_labels"))
    names = [t[1] for t in topics()]
    todo = [i for i in reviews if human.get(i, {}).get("main") not in names]
    bad = [i for i in reviews if ai.get(i, {}).get("main") not in names]
    if todo or bad:
        print(f"채점하지 않았습니다. 사람 미분류 {len(todo)}건, AI 미분류 {len(bad)}건")
        return 1

    n = len(reviews)
    miss = [i for i in reviews if human[i]["main"] != ai[i]["main"]]
    hit = n - len(miss)
    near = sum(ai[i]["main"] == human[i]["second"] or ai[i]["second"] == human[i]["main"] for i in miss)
    low, high = interval(hit, n)
    top, top_n = Counter(human[i]["main"] for i in reviews).most_common(1)[0]
    print(f"주된 주제 일치: {hit}/{n}건 = {100 * hit / n:.0f}% (오차 범위 {low:.0f}~{high:.0f}%)")
    print(f"보조 주제까지 인정하면: {hit + near}/{n}건 = {100 * (hit + near) / n:.0f}%")
    print(f"비교 기준('{top}'만 찍을 때): {100 * top_n / n:.0f}%")
    for t in names:
        mine = [i for i in reviews if human[i]["main"] == t]
        print(f"- {t}: 사람 {len(mine)}건 중 AI도 같은 것 {sum(ai[i]['main'] == t for i in mine)}건, "
              f"AI가 고른 것 {sum(ai[i]['main'] == t for i in reviews)}건")
    with (EVAL / f"mismatch_{s}.csv").open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(["no", "review_id", "사람", "AI", "AI 이유", "review"])
        for i in miss:
            w.writerow([reviews[i]["no"], i, human[i]["main"], ai[i]["main"], ai[i]["reason"], reviews[i]["review"]])
    print(f"다르게 본 {len(miss)}건 -> eval/mismatch_{s}.csv")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
