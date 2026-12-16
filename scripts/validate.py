"""수집 품질 검증: collect.py 실행 직후 이번 실행에서 무엇이 얼마나 들어왔는지 센다.

API 호출이 성공해도 데이터가 비었거나 일부만 저장될 수 있어서, 건수와 빠진 값을 기록한다.
  - data/last_run.json  : collect.py 가 남긴 실행 시각·오류에 건수와 상태를 덧붙인다
  - data/run_log.csv    : 실행마다 한 줄씩 쌓아 추이를 볼 수 있게 한다

비교 기준은 마지막 커밋(HEAD)이다. 아직 커밋 전인 작업 폴더와 비교해 '이번에 새로 들어온 것'을 센다.
표준 라이브러리만 사용한다. 검증 결과가 나빠도 수집 데이터 커밋을 막지 않도록 항상 0으로 끝난다.
"""

import csv
import datetime as dt
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
KST = dt.timezone(dt.timedelta(hours=9))
TODAY = dt.datetime.now(KST).strftime("%Y-%m-%d")

REVIEW_REQUIRED = ["review", "voted_up", "created", "language"]
LOG_FIELDS = [
    "run_at_kst", "status", "steam_reviews_new", "steam_reviews_total",
    "steam_reviews_edited", "metadata_files", "metadata_changed", "metadata_invalid",
    "steam_news_new", "leaderboard_files_today", "daily_summary_today",
    "missing_fields", "collect_errors", "warnings",
]


def git(*args):
    r = subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True)
    return r.stdout if r.returncode == 0 else ""


def committed_json(path):
    """마지막 커밋에 있던 파일 내용. 없으면 빈 dict."""
    rel = path.relative_to(ROOT).as_posix()
    text = git("show", f"HEAD:{rel}")
    try:
        return json.loads(text) if text else {}
    except ValueError:
        return {}


def load_json(path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def check_reviews(warnings):
    total = new = edited = missing = 0
    for path in sorted((DATA / "steam" / "reviews").glob("*.json")):
        now = load_json(path)
        if not isinstance(now, dict):
            warnings.append(f"리뷰 파일을 읽을 수 없음: {path.name}")
            continue
        before = committed_json(path)
        total += len(now)
        new += len(set(now) - set(before))
        for rid, r in now.items():
            # 빠진 값은 이번에 새로 들어온 리뷰만 센다 (예전 리뷰 몇 건 때문에 매일 경고가 뜨지 않도록)
            if rid not in before and (not isinstance(r, dict)
                                      or any(r.get(k) in (None, "") for k in REVIEW_REQUIRED)):
                missing += 1
            # 이전 커밋보다 수정본(edits)이 늘었으면 이번에 새로 발견한 수정
            old_edits = len((before.get(rid) or {}).get("edits") or [])
            if len((r or {}).get("edits") or []) > old_edits:
                edited += 1
    if total == 0:
        warnings.append("저장된 리뷰가 0건")
    return total, new, edited, missing


def check_meta(warnings):
    files = [p for p in (DATA / "meta").rglob("*.json")]
    invalid = [p.name for p in files if load_json(p) in (None, [], {})]
    if invalid:
        warnings.append("비었거나 깨진 메타데이터: " + ", ".join(invalid[:5]))
    if not files:
        warnings.append("메타데이터 파일이 0개")
    changed = [l for l in git("status", "--porcelain", "--", "data/meta").splitlines() if l.strip()]
    return len(files), len(changed), len(invalid)


def check_news():
    lines = git("status", "--porcelain", "--untracked-files=all", "--", "data/steam/news").splitlines()
    return sum(1 for l in lines if l.startswith("??"))


def check_leaderboard():
    day = load_json(DATA / "leaderboard" / f"{TODAY}.json")  # 하루치를 묶은 파일. 항목 수를 센다
    return len(day) if isinstance(day, dict) else 0


def check_summary(warnings):
    path = DATA / "steam" / "daily_summary.csv"
    if not path.exists():
        warnings.append("daily_summary.csv 없음")
        return 0, 0
    with path.open(encoding="utf-8-sig", newline="") as f:
        rows = [r for r in csv.DictReader(f) if r.get("date") == TODAY]
    if not rows:
        warnings.append("오늘 날짜의 리뷰 요약·동접 행이 없음")
        return 0, 0
    blank = sum(1 for r in rows for v in r.values() if v in (None, ""))
    if blank:
        warnings.append(f"오늘 요약 행에 빈 값 {blank}개")
    return 1, blank


def main():
    warnings = []
    last = load_json(DATA / "last_run.json") or {}
    errors = last.get("errors") or []

    total, new, edited, missing = check_reviews(warnings)
    meta_files, meta_changed, meta_invalid = check_meta(warnings)
    news_new = check_news()
    lb_files = check_leaderboard()
    summary_today, summary_blank = check_summary(warnings)
    missing += summary_blank
    if missing:
        warnings.append(f"필수 값이 빠진 항목 {missing}개")

    if errors or meta_files == 0 or total == 0:
        status = "failed" if (meta_files == 0 and total == 0) else "warning"
    else:
        status = "warning" if warnings else "success"

    result = {
        "run_at_kst": last.get("run_at_kst") or dt.datetime.now(KST).isoformat(timespec="seconds"),
        "status": status,
        "steam_reviews_new": new,
        "steam_reviews_total": total,
        "steam_reviews_edited": edited,
        "metadata_files": meta_files,
        "metadata_changed": meta_changed,
        "metadata_invalid": meta_invalid,
        "steam_news_new": news_new,
        "leaderboard_files_today": lb_files,
        "daily_summary_today": bool(summary_today),
        "missing_fields": missing,
        "errors": errors,
        "warnings": warnings,
    }
    (DATA / "last_run.json").write_text(json.dumps(result, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    log = DATA / "run_log.csv"
    is_new = not log.exists()
    with log.open("a", encoding="utf-8-sig" if is_new else "utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=LOG_FIELDS)
        if is_new:
            w.writeheader()
        w.writerow({**{k: result.get(k, "") for k in LOG_FIELDS},
                    "collect_errors": len(errors), "warnings": " / ".join(warnings)})

    print(json.dumps(result, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
