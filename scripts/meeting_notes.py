"""라운지 회의 정리의 GitHub 쪽. 녹음 정리 자체는 드라이브 안의 Apps Script가 한다 (apps_script/meeting_notes.gs).

Apps Script가 비공개 저장소 pm-meetings 에 schedule.json(일정)과 meetings/날짜.md(회의 정리)를 올리면,
이 스크립트가 일정만 가져와 홈페이지(docs/pm-dashboard/study_schedule.json)에 반영한다.
개인·채용 정보는 드라이브 시트에만 있고 여기로 오지 않는다. 제미나이를 부르지 않는다 (비용 0).

환경 변수: MEETINGS_REPO (기본 darudari/pm-meetings), MEETINGS_REPO_TOKEN
사용: python scripts/meeting_notes.py
"""
import base64
import datetime as dt
import json
import os
import re
import sys
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCHEDULE_JSON = os.path.join(ROOT, "docs", "pm-dashboard", "study_schedule.json")
KST = dt.timezone(dt.timedelta(hours=9))
AGENT = "사업PM될래용"
SUMMARY_HOOK = "DISCORD_PM_SUMMARY_WEBHOOK_URL"
SCHEDULE_HOOK = "DISCORD_PM_SCHEDULE_WEBHOOK_URL"
HOMEPAGE = "https://darudari.github.io/tfd-pm-workspace/schedule.html"
# 홈페이지는 공개라 한 번 더 거른다 (Apps Script도 거르지만 이중 안전장치)
SENSITIVE = re.compile(r"면접|채용|합격|불합격|자소서|자기소개서|연봉|처우|오퍼|이직|퇴사|코테|코딩\s?테스트|인적성")


def meetings_repo():
    repo = os.environ.get("MEETINGS_REPO") or "darudari/pm-meetings"
    tok = os.environ.get("MEETINGS_REPO_TOKEN")
    return (repo, tok) if tok else (None, None)


def _gh(path, tok, repo):
    req = urllib.request.Request(f"https://api.github.com/repos/{repo}/contents/{path}",
                                 headers={"Authorization": f"Bearer {tok}", "Accept": "application/vnd.github+json",
                                          "User-Agent": "tfd-pm-workspace"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def repo_files(prefix="meetings"):
    repo, tok = meetings_repo()
    if not repo:
        return []
    try:
        return [f["name"] for f in _gh(prefix, tok, repo)]
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return []
        raise


def sched_line(s):
    return f"{s['date']}{' ' + s['time'] if s.get('time') else ''} {s['title']}{' · ' + s['who'] if s.get('who') else ''}"


def public_items(items):
    """홈페이지에 올릴 일정만: 날짜 형식이 맞고 민감한 말이 없는 것, 필요한 칸만."""
    out = []
    for r in items or []:
        if not isinstance(r, dict):
            continue
        r = {k: str(r.get(k) or "").strip() for k in ("date", "time", "title", "who")}
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", r["date"]) and r["title"] and not SENSITIVE.search(" ".join(r.values())):
            out.append(r)
    return sorted(out, key=lambda r: (r["date"], r["time"]))


def sync_schedule():
    repo, tok = meetings_repo()
    if not repo:
        print("건너뜀 (MEETINGS_REPO_TOKEN 없음)")
        return 0
    try:
        j = _gh("schedule.json", tok, repo)
    except urllib.error.HTTPError as e:
        if e.code == 404:
            print("아직 일정 없음")
            return 0
        print(f"일정 읽기 실패: HTTP {e.code}")
        return 1
    data = json.loads(base64.b64decode(j["content"]).decode("utf-8"))
    items = public_items(data.get("items"))
    old = []
    if os.path.exists(SCHEDULE_JSON):
        with open(SCHEDULE_JSON, encoding="utf-8") as f:
            old = json.load(f).get("items", [])
    if old == items:
        print(f"일정 변화 없음 ({len(items)}개)")
        return 0
    with open(SCHEDULE_JSON, "w", encoding="utf-8") as f:
        json.dump({"updated": data.get("updated") or dt.datetime.now(KST).strftime("%Y-%m-%d %H:%M"), "items": items},
                  f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"홈페이지 일정 갱신: {len(items)}개")
    return 0


if __name__ == "__main__":
    sys.exit(sync_schedule())
