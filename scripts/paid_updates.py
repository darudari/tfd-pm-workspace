"""업데이트별 유료 상품(배틀패스·콜라보·번들)과 그 달 동접 변화를 한 표로 만든다.

사용법:  python scripts/paid_updates.py

입력: data/tfd_history/tags/<버전>.json  AI가 패치노트만 읽고 붙인 변경 유형 중 '과금 추가·변경' + 핵심(major)
      reports/tfd_history.csv              업데이트 날짜
      data/external/tfd_ccu_monthly.csv    월 평균 동접(외부 집계)
결과: reports/paid_updates.csv  version, date, kind(패스/콜라보/번들/기타), items, ccu_month, ccu_prev, ccu_change_pct
표준 라이브러리만 사용한다.
"""

import csv
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from common import read_csv  # noqa: E402

KINDS = [("콜라보", "콜라보"), ("패스", "패스"), ("번들", "번들")]


def prev_month(m):
    y, mo = map(int, m.split("-"))
    return f"{y - 1}-12" if mo == 1 else f"{y}-{mo - 1:02d}"


def main():
    dates = {r["version"]: r["date"] for r in read_csv(ROOT / "reports" / "tfd_history.csv")}
    ccu = {r["month"]: int(r["avg"]) for r in read_csv(ROOT / "data" / "external" / "tfd_ccu_monthly.csv")}
    rows = []
    for path in (ROOT / "data" / "tfd_history" / "tags").glob("*.json"):
        d = json.loads(path.read_text(encoding="utf-8"))
        v = d["version"]
        items = [t["target"] for t in d.get("tags", []) if t["type"] == "과금 추가·변경" and t.get("major")]
        if not items or v not in dates:
            continue
        text = " ".join(items)
        kind = next((k for key, k in KINDS if key in text), "기타")
        m = dates[v][:7]
        cur, prev = ccu.get(m), ccu.get(prev_month(m))
        chg = round((cur / prev - 1) * 100) if cur and prev else ""
        rows.append({"version": v, "date": dates[v], "season_start": "Y" if d.get("season_start") else "",
                     "kind": kind, "items": " / ".join(items[:3]), "ccu_month": cur or "", "ccu_prev": prev or "",
                     "ccu_change_pct": chg})
    rows.sort(key=lambda r: r["date"])
    out = ROOT / "reports" / "paid_updates.csv"
    with out.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)
    print(f"{len(rows)}개 업데이트 -> {out.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
