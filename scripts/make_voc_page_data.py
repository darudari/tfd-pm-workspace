"""VOC 챗봇 웹 프로토타입(docs/voc/)이 읽을 데이터를 만든다.

사용법:  python scripts/build_summary.py && python scripts/make_voc_page_data.py
  - docs/voc/summary.json: reports/summary.json 복사
  - docs/voc/reviews.json: 저장한 우리 게임 리뷰. 한 줄에 리뷰 하나. 작성자 정보는 넣지 않는다.
넥슨 데이터(게임 수치·리더보드·추천 모듈)는 넣지 않는다.
"""

import json
import shutil

from review_window import ROOT, load

OUT = ROOT / "docs" / "voc"


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    shutil.copy(ROOT / "reports" / "summary.json", OUT / "summary.json")
    rows = sorted(load(), key=lambda r: r["day"])
    lines = [json.dumps({"id": r["id"], "d": r["day"].isoformat(), "up": bool(r.get("voted_up")),
                         "lang": r.get("language"), "h": (r.get("playtime_at_review_min") or 0) // 60,
                         "t": r.get("review") or ""}, ensure_ascii=False) for r in rows]
    (OUT / "reviews.json").write_text("[\n" + ",\n".join(lines) + "\n]\n", encoding="utf-8")
    print(f"리뷰 {len(rows)}건 ({rows[0]['day']} ~ {rows[-1]['day']}) -> docs/voc/")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
