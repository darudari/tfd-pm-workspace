"""업데이트 전후 Steam 리뷰 비교.

사용법:  python scripts/review_window.py 2026-10-16 [기간일수=14] [--skip]

업데이트 날짜 = 점검이 끝나 서버가 열린 날(한국 시간). 그 기준으로 직전 N일과 직후 N일의 리뷰를 비교한다.
  --skip: 서버가 하루 중간(예: 20시)에 열렸으면 붙인다. 그날은 전후 리뷰가 섞이므로
          직전은 전날까지, 직후는 다음 날부터 센다. (0시에 열렸으면 붙이지 않는다)
  - 리뷰 수, 비추천 수, 비추천 비율
  - 직후 3일(초기 반응)
  - 비추천 중 플레이 100시간 이상(기존 유저) 비율
  - 직후 7일 비추천 리뷰 목록 -> reports/negative_<날짜>.csv (AI 주제 분류에 사용)
표준 라이브러리만 사용한다.
"""

import csv
import datetime as dt
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REVIEWS = ROOT / "data" / "steam" / "reviews"
REPORTS = ROOT / "reports"
KST = dt.timezone(dt.timedelta(hours=9))
VETERAN_MIN = 100 * 60  # 리뷰 작성 시점 플레이 100시간 이상


def load():
    rows = []
    for path in sorted(REVIEWS.glob("*.json")):
        for rid, r in json.loads(path.read_text(encoding="utf-8")).items():
            day = dt.datetime.fromtimestamp(int(r["created"]), KST).date()
            rows.append({**r, "id": rid, "day": day})
    return rows


def window(rows, start, end):
    s = [r for r in rows if start <= r["day"] <= end]
    neg = [r for r in s if not r.get("voted_up")]
    vet = [r for r in neg if (r.get("playtime_at_review_min") or 0) >= VETERAN_MIN]
    pct = lambda a, b: round(100 * a / b, 1) if b else None
    return {"기간": f"{start} ~ {end}", "리뷰": len(s), "비추천": len(neg),
            "비추천 비율(%)": pct(len(neg), len(s)),
            "비추천 중 100시간+ 비율(%)": pct(len(vet), len(neg))}


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        return 1
    skip = "--skip" in sys.argv
    args = [a for a in sys.argv[1:] if a != "--skip"]
    day = dt.date.fromisoformat(args[0])
    n = int(args[1]) if len(args) > 1 else 14
    rows = load()
    first, last = min(r["day"] for r in rows), max(r["day"] for r in rows)
    one = dt.timedelta(days=1)
    open_day, day = day, day + one if skip else day  # day = '직후'의 첫날
    before = window(rows, open_day - n * one, open_day - one)
    after = window(rows, day, day + (n - 1) * one)
    early = window(rows, day, day + 2 * one)
    if open_day - n * one < first or day + (n - 1) * one > last:
        print(f"주의: 저장된 리뷰는 {first} ~ {last} 라서 비교 기간 일부가 비어 있습니다.")

    print(f"업데이트 {open_day} 전후 {n}일 비교" + (" (서버가 열린 날은 제외)" if skip else ""))
    for name, w in (("직전", before), ("직후", after), ("직후 3일", early)):
        print(f"- {name}: " + ", ".join(f"{k} {v}" for k, v in w.items()))
    if before["비추천 비율(%)"] is not None and after["비추천 비율(%)"] is not None:
        print(f"비추천 비율 변화: {after['비추천 비율(%)'] - before['비추천 비율(%)']:+.1f}%p "
              f"(표본 {before['리뷰']}건 → {after['리뷰']}건)")

    neg = sorted((r for r in rows if day <= r["day"] <= day + 6 * one and not r.get("voted_up")),
                 key=lambda r: r["day"])
    REPORTS.mkdir(exist_ok=True)
    out = REPORTS / f"negative_{day}.csv"
    with out.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(["date", "review_id", "language", "playtime_h", "review"])
        for r in neg:
            w.writerow([r["day"], r["id"], r.get("language", ""),
                        round((r.get("playtime_at_review_min") or 0) / 60),
                        " ".join(str(r.get("review", "")).split())])
    print(f"직후 7일 비추천 {len(neg)}건 -> {out.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
