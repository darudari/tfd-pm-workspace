"""AI가 정리한 변경 사항 표가 실제 공지와 맞는지 검사한다.

사용법:  python scripts/check_changes.py 1.4.5

reports/changes_<버전>.csv 의 각 행에 대해
  - 원문(quote)이 공지에 글자 그대로 있는지
  - 이전 값, 이후 값이 원문 근처(앞뒤 600자)에 있는지
  - 원문이 취소선으로 지워진 문구인데 direction이 "철회"가 아닌지
문제가 하나라도 있으면 목록을 보여주고 실패(1)로 끝난다. 해석이 옳은지는 사람이 본다.
"""

import csv
import html
import json
import re
import sys

from review_window import ROOT


def clean(text):
    text = re.sub(r"\[/?[a-z][a-z0-9]*(?:[ =][^\]]*)?\]", " ", text)
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        return 1
    with (ROOT / "reports" / f"changes_{sys.argv[1]}.csv").open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    news, problems = {}, []
    for r in rows:
        gid = r["news_gid"]
        if gid not in news:
            path = next((ROOT / "data" / "steam" / "news").glob(f"*_{gid}.json"))
            raw = json.loads(path.read_text(encoding="utf-8"))["contents"]
            news[gid] = clean(raw), [clean(s) for s in re.findall(r"\[strike\](.*?)\[/strike\]", raw, re.S)]
        text, struck = news[gid]
        quote = clean(r["quote"])
        at = text.find(quote)
        if not quote or at < 0:
            problems.append(f"{r['id']}: 원문이 공지에 없음")
            continue
        near = text[max(0, at - 600):at + len(quote) + 600]
        problems += [f"{r['id']}: {name} 값 '{r[name]}' 이 원문 근처에 없음"
                     for name in ("before", "after") if r[name] and r[name] not in near]
        if any(quote in s for s in struck) and r["direction"] != "철회":
            problems.append(f"{r['id']}: 취소선으로 지워진 문구임")
    print(f"{len(rows)}행 검사, 문제 {len(problems)}건")
    print("\n".join(problems))
    return 1 if problems else 0


if __name__ == "__main__":
    raise SystemExit(main())
