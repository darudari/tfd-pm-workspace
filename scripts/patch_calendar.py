"""매일 수집한 Steam 공지(data/steam/news)로 패치 일정과 업데이트 목록을 사람 손 없이 채운다.

1) 'Patch 1.4.12 Schedule for December 16 (Wed)' 같은 일정 공지 -> config/warroom_calendar.csv 에 패치 날짜 추가.
   패치는 한국 목요일 오후에 열린다. 공지 날짜가 수요일이면 미국 서부(PST) 기준이라 한국은 다음 날,
   목요일이면 한국 날짜 그대로다 (과거 공지 1.4.4~1.4.12로 확인).
2) 패치노트가 실제로 올라오면 그 날(KST)로 패치 날짜를 맞춘다 (일정이 밀린 경우 바로잡기).
3) 제목에 'Update x.y.z'가 붙은 패치노트는 config/tfd_updates.csv 에 덧붙인다 (지우지 않고 추가만).
4) 달력에 똑같은 줄이 두 번 있으면 하나만 남긴다.

네트워크를 쓰지 않는다. 사용법: python scripts/patch_calendar.py
"""

import csv
import datetime as dt
import json
import re

from review_window import ROOT

NEWS = ROOT / "data" / "steam" / "news"
CAL = ROOT / "config" / "warroom_calendar.csv"
UPD = ROOT / "config" / "tfd_updates.csv"
NOTES = ROOT / "data" / "tfd_history" / "notes"
KST = dt.timezone(dt.timedelta(hours=9))
MONTHS = {m: i + 1 for i, m in enumerate(
    ["january", "february", "march", "april", "may", "june", "july",
     "august", "september", "october", "november", "december"])}
SCHEDULE = re.compile(r"\b(?:Patch|Update) (\d+\.\d+\.\d+) Schedule for ([A-Za-z]+)\.? (\d{1,2})\b", re.I)
RELEASE = re.compile(r"\b(Update|Patch) (\d+\.\d+\.\d+)$")
SKIP = re.compile(r"schedule|maintenance|notice|preview", re.I)
PATCH_NAME = re.compile(r"^(\d+\.\d+\.\d+) 패치")


def vkey(v):
    return tuple(int(x) for x in v.split("."))


def schedule_date(title, posted):
    """일정 공지 제목 -> (버전, 한국 적용일). posted = 공지를 올린 시각(UTC datetime)."""
    m = SCHEDULE.search(title)
    if not m or m.group(2).lower() not in MONTHS:
        return None
    month, day = MONTHS[m.group(2).lower()], int(m.group(3))
    year = posted.year
    try:
        d = dt.date(year, month, day)
        if d < posted.date() - dt.timedelta(days=60):  # 12월에 올린 1월 일정
            d = dt.date(year + 1, month, day)
    except ValueError:
        return None
    return m.group(1), d + dt.timedelta(days=1 if d.weekday() == 2 else 0)


def release(title, body):
    """패치노트 제목 -> ('Update'|'Patch', 버전). 일정·점검 공지와 짧은 글은 제외."""
    t = title.strip()
    m = RELEASE.search(t)
    if not m or SKIP.search(t) or len(body or "") < 3000:
        return None
    return m.group(1), m.group(2)


def read(path):
    with path.open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def write(path, fields, rows):
    with path.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fields, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)


def news():
    out = []
    for p in sorted(NEWS.glob("*.json")):
        try:
            it = json.loads(p.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        it["_posted"] = dt.datetime.fromtimestamp(int(it.get("date", 0)), dt.timezone.utc)
        out.append(it)
    return sorted(out, key=lambda x: x["_posted"])


def update_calendar(items, cal):
    """cal(달력 줄 목록)을 고쳐서 돌려준다. 바뀐 내용 설명 목록도 함께."""
    seen, rows = set(), []
    for r in cal:  # 4) 완전히 같은 줄은 하나만
        k = (r["date"], r["name"], r["kind"])
        if k not in seen:
            seen.add(k)
            rows.append(r)
    patch = {m.group(1): r for r in rows if r["kind"] == "patch" for m in [PATCH_NAME.match(r["name"])] if m}
    notes = []
    for it in items:
        title = it.get("title", "").strip()
        s = schedule_date(title, it["_posted"])
        rel = release(title, it.get("contents", ""))
        if s:
            ver, day = s
            src = f"Steam 일정 공지 '{title}'"
        elif rel:
            ver, day = rel[1], it["_posted"].astimezone(KST).date()
            src = f"Steam 공지 '{title}'"
        else:
            continue
        r = patch.get(ver)
        if r is None:
            r = {"date": day.isoformat(), "name": f"{ver} 패치 (KST)", "kind": "patch", "source": src}
            rows.append(r)
            patch[ver] = r
            notes.append(f"달력 추가 {ver} {day}")
        elif r["date"] != day.isoformat() and (rel or not r["source"].startswith("Steam 공지 'The First")):
            # 일정 공지가 다시 나오면(연기) 그 날짜로, 패치노트가 올라오면 실제 날짜로
            notes.append(f"달력 날짜 수정 {ver} {r['date']} -> {day}")
            r["date"], r["source"] = day.isoformat(), src
    rows.sort(key=lambda r: r["date"])
    return rows, notes


def update_updates(items, ups):
    have = {u["version"] for u in ups}
    notes = []
    for it in items:
        title = it.get("title", "").strip()
        rel = release(title, it.get("contents", ""))
        if not rel or rel[0] != "Update" or rel[1] in have:
            continue
        ver = rel[1]
        posted = it["_posted"].date().isoformat()
        ups.append({"version": ver, "posted_utc": posted, "date": posted, "title": title, "gid": it.get("gid", "")})
        have.add(ver)
        notes.append(f"업데이트 추가 {ver} {posted}")
        p = NOTES / f"{ver}.json"
        if not p.exists():
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(json.dumps({k: v for k, v in it.items() if not k.startswith("_")},
                                    ensure_ascii=False, indent=1), encoding="utf-8")
    ups.sort(key=lambda u: vkey(u["version"]))
    return ups, notes


def main():
    items = news()
    cal, n1 = update_calendar(items, read(CAL))
    write(CAL, ["date", "name", "kind", "source"], cal)
    ups, n2 = update_updates(items, read(UPD))
    write(UPD, ["version", "posted_utc", "date", "title", "gid"], ups)
    print("\n".join(n1 + n2) or "달력·업데이트 목록 변경 없음")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
