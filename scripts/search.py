"""저장한 리뷰·패치노트·비교 게임 근거·리포트에서 낱말로 근거를 찾는다. 챗봇(/voc)이 원문 근거를 찾을 때 쓴다.

사용법:  python scripts/search.py 낱말 [낱말 ...] [--from 2026-10-01] [--to 2026-10-31] [--neg] [--lang korean] [--limit 10]
  낱말은 하나라도 들어 있으면 찾고, 많이 들어 있을수록 위에 보여준다. 대소문자는 구분하지 않는다.
  --neg: 비추천 리뷰만 / --lang: 리뷰 언어(Steam 표기: korean, english, schinese ...)
  날짜는 리뷰 작성일(한국 시간), 패치노트는 게시일.
출력: 찾은 건수와 비추천 비율, 그리고 근거마다 날짜·추천 여부·출처(파일#id)·원문 일부
"""

import argparse
import csv
import datetime as dt
import json

from review_window import KST, ROOT, load


def snippet(text, words, width=220):
    low = text.lower()
    pos = min((low.find(w) for w in words if w in low), default=0)
    start = max(0, pos - width // 3)
    return ("…" if start else "") + " ".join(text[start:start + width].split()) + ("…" if start + width < len(text) else "")


def sources():
    for r in load():
        yield {"kind": "리뷰", "date": r["day"], "up": r.get("voted_up"), "lang": r.get("language"),
               "hours": (r.get("playtime_at_review_min") or 0) // 60, "text": r.get("review") or "",
               "src": f"data/steam/reviews/{r['day']:%Y-%m}.json#{r['id']}"}
    for p in sorted((ROOT / "data" / "tfd_history" / "text").glob("*.txt")):
        meta = ROOT / "data" / "tfd_history" / "notes" / f"{p.stem}.json"
        day = dt.datetime.fromtimestamp(json.loads(meta.read_text(encoding="utf-8"))["date"], KST).date() if meta.exists() else None
        yield {"kind": "패치노트", "date": day, "text": p.read_text(encoding="utf-8"), "src": f"{p.relative_to(ROOT).as_posix()} (Update {p.stem})"}
    for p in sorted((ROOT / "data" / "competitors" / "evidence").glob("*.csv")):
        with p.open(encoding="utf-8-sig", newline="") as f:
            for r in csv.DictReader(f):
                yield {"kind": "비교 게임 리뷰", "date": dt.date.fromisoformat(r["date_utc"]), "up": r["voted_up"] == "True",
                       "lang": r["language"], "hours": r["playtime_h"], "text": r["review"],
                       "src": f"{p.relative_to(ROOT).as_posix()}#{r['review_id']}"}
    for p in sorted((ROOT / "reports").glob("*.md")):
        for i, line in enumerate(p.read_text(encoding="utf-8").splitlines(), 1):
            yield {"kind": "리포트", "date": None, "text": line, "src": f"{p.relative_to(ROOT).as_posix()}:{i}"}


def main():
    ap = argparse.ArgumentParser(description="낱말 중 하나라도 들어 있으면 찾는다(OR). 많이 들어 있을수록 위에 보인다.")
    ap.add_argument("words", nargs="+")
    ap.add_argument("--ours", action="store_true", help="우리 게임 리뷰만 (패치노트·비교 게임·리포트 제외)")
    ap.add_argument("--from", dest="start", type=dt.date.fromisoformat)
    ap.add_argument("--to", dest="end", type=dt.date.fromisoformat)
    ap.add_argument("--neg", action="store_true")
    ap.add_argument("--lang")
    ap.add_argument("--limit", type=int, default=10)
    a = ap.parse_args()
    words = [w.lower() for w in a.words]

    hits, period = [], [0, 0]  # period: 조건(기간·언어)에 맞는 우리 게임 리뷰 전체 수, 그중 비추천 수
    for s in sources():
        if a.ours and s["kind"] != "리뷰":
            continue
        if (a.start or a.end) and s["date"] is None:
            continue
        if (a.start and s["date"] < a.start) or (a.end and s["date"] > a.end):
            continue
        if "up" in s and a.lang and s["lang"] != a.lang:  # 리뷰에만 적용
            continue
        if s["kind"] == "리뷰":
            period[0] += 1
            period[1] += s["up"] is False
        if "up" in s and a.neg and s["up"]:
            continue
        score = sum(w in s["text"].lower() for w in words)
        if score:
            hits.append((score, s))
    hits.sort(key=lambda h: (-h[0], -(h[1]["date"] or dt.date.min).toordinal()))

    reviews = [s for _, s in hits if s["kind"] == "리뷰"]
    neg = sum(s["up"] is False for s in reviews)
    if period[0]:
        print(f"조건에 맞는 우리 게임 리뷰 전체 {period[0]}건, 그중 비추천 {period[1]}건 = {100 * period[1] / period[0]:.1f}%")
    print(f"찾은 근거 {len(hits)}건 (우리 게임 리뷰 {len(reviews)}건"
          + (f", 그중 비추천 {neg}건 = {100 * neg / len(reviews):.0f}%" if reviews else "") + ")")
    for score, s in hits[:a.limit]:
        vote = "" if s.get("up") is None else ("추천" if s["up"] else "비추천")
        extra = " | ".join(str(x) for x in (vote, s.get("lang"), f"{s['hours']}시간" if "hours" in s else "") if x)
        print(f"\n[{s['kind']}] {s['date'] or '-'} {('| ' + extra) if extra else ''}\n  출처: {s['src']}\n  {snippet(s['text'], words)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
