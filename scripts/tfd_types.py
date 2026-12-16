"""패치노트 변경 유형별로, 그 유형이 들어간 업데이트에서 리뷰 반응이 어땠는지 모은다.

사용법:  python scripts/tfd_types.py

입력: data/tfd_history/tags/<버전>.json (AI가 패치노트만 읽고 붙인 변경 유형. 반응 숫자는 모른 채 작성)
      reports/tfd_history.csv (tfd_history.py 결과)
1) 모든 인용문이 패치노트 원문(data/tfd_history/text/<버전>.txt)에 그대로 있는지 검사한다.
2) 유형마다: 그 유형이 있는 업데이트 중 '평소보다 나빠짐'(7일·14일 순위 모두 90 이상)이 몇 건인지,
   없는 업데이트와 비교한다. '핵심 변경(major)'만 센 결과도 따로 낸다.
결과: reports/tfd_update_types.csv
"""

import csv
import json
import statistics as st

from review_window import ROOT

H = ROOT / "data" / "tfd_history"
TYPES = ["보상 하향", "보상 상향", "과금 추가·변경", "성능 하향", "성능 상향", "난이도 상승", "난이도 하락",
         "신규 콘텐츠", "신규 캐릭터·무기", "시스템 개편", "편의 개선", "시즌 시작"]


def main():
    with (ROOT / "reports" / "tfd_history.csv").open(encoding="utf-8-sig") as f:
        hist = {r["version"]: r for r in csv.DictReader(f) if r["rank7"] and r["rank14"]}
    ups, bad_quotes = {}, []
    for v in hist:
        path = H / "tags" / f"{v}.json"
        if not path.exists():
            print(f"태그 없음: {v}")
            continue
        tag = json.loads(path.read_text(encoding="utf-8"))
        text = (H / "text" / f"{v}.txt").read_text(encoding="utf-8")
        bad_quotes += [(v, t["type"], t["quote"][:60]) for t in tag["tags"] if t["quote"] not in text]
        unknown = {t["type"] for t in tag["tags"]} - set(TYPES)
        assert not unknown, (v, unknown)
        any_t = {t["type"] for t in tag["tags"]} | ({"시즌 시작"} if tag["season_start"] else set())
        major = {t["type"] for t in tag["tags"] if t.get("major")} | ({"시즌 시작"} if tag["season_start"] else set())
        r = hist[v]
        ups[v] = {"any": any_t, "major": major, "bad": int(r["rank7"]) >= 90 and int(r["rank14"]) >= 90,
                  "chg": float(r["change7_pp"])}
    print(f"업데이트 {len(ups)}건, 원문에 없는 인용문 {len(bad_quotes)}건")
    for b in bad_quotes:
        print("  인용문 불일치:", *b)
    out = []
    for scope in ("any", "major"):
        for t in TYPES:
            yes = [u for u in ups.values() if t in u[scope]]
            no = [u for u in ups.values() if t not in u[scope]]
            row = {"기준": "언급된 모든 변경" if scope == "any" else "핵심 변경만", "유형": t,
                   "있는 업데이트": len(yes), "그중 나빠짐": sum(u["bad"] for u in yes),
                   "있을 때 나빠짐 비율": round(100 * sum(u["bad"] for u in yes) / len(yes)) if yes else "",
                   "없을 때 나빠짐 비율": round(100 * sum(u["bad"] for u in no) / len(no)) if no else "",
                   "있을 때 7일 변화 중앙값(%p)": round(st.median(u["chg"] for u in yes), 1) if yes else "",
                   "없을 때 7일 변화 중앙값(%p)": round(st.median(u["chg"] for u in no), 1) if no else "",
                   "해당 버전": " ".join(v for v, u in ups.items() if t in u[scope])}
            out.append(row)
    with (ROOT / "reports" / "tfd_update_types.csv").open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, out[0].keys())
        w.writeheader()
        w.writerows(out)
    for r in out:
        if r["있는 업데이트"]:
            print(r["기준"], r["유형"], f"{r['그중 나빠짐']}/{r['있는 업데이트']}",
                  f"vs 없음 {r['없을 때 나빠짐 비율']}%", f"중앙값 {r['있을 때 7일 변화 중앙값(%p)']} vs {r['없을 때 7일 변화 중앙값(%p)']}")
    return 1 if bad_quotes else 0


if __name__ == "__main__":
    raise SystemExit(main())
