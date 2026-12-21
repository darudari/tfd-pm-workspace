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
STUDY_JSON = os.path.join(ROOT, "docs", "pm-dashboard", "study.json")
KST = dt.timezone(dt.timedelta(hours=9))
AGENT = "사업PM될래용"
SUMMARY_HOOK = "DISCORD_PM_SUMMARY_WEBHOOK_URL"
SCHEDULE_HOOK = "DISCORD_PM_SCHEDULE_WEBHOOK_URL"
HOMEPAGE = "https://darudari.github.io/pm-workspace/?tab=study#me"
# 홈페이지는 공개라 한 번 더 거른다 (Apps Script도 거르지만 이중 안전장치)
SENSITIVE = re.compile(r"면접|채용|합격|불합격|자소서|자기소개서|연봉|처우|오퍼|이직|퇴사|코테|코딩\s?테스트|인적성")
PERSONAL = re.compile(r"@|\d{3,4}[- .]?\d{3,4}[- .]?\d{4}")   # 메일 주소·전화번호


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


GROUP_WHO = {"전원", "모두", "다같이", "다 같이", "멤버 전원"}


def known_nicks():
    """공개해도 되는 이름 = study.json에 올라간 닉네임 + 사업PM될래용."""
    nicks = {AGENT}
    try:
        with open(STUDY_JSON, encoding="utf-8") as f:
            nicks |= {str(x.get("nick") or "").strip() for x in json.load(f).get("members") or [] if isinstance(x, dict)}
    except (OSError, ValueError):
        pass
    return nicks - {""}


def public_who(who, nicks):
    """담당자 칸은 닉네임과 '전원' 같은 말만 남긴다. 회의록에서 뽑힌 실명은 홈페이지에 내보내지 않는다."""
    keep = [w for w in (x.strip() for x in re.split(r"[,·/、]", who or "")) if w in nicks or w in GROUP_WHO]
    return ", ".join(dict.fromkeys(keep))


def public_items(items, nicks=None):
    """홈페이지에 올릴 일정만: 날짜 형식이 맞고 민감한 말이 없는 것, 필요한 칸만."""
    nicks = known_nicks() if nicks is None else set(nicks)
    out = []
    for r in items or []:
        if not isinstance(r, dict):
            continue
        r = {k: str(r.get(k) or "").strip() for k in ("date", "time", "title", "who")}
        r["who"] = public_who(r["who"], nicks)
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


DATE = re.compile(r"\d{4}-\d{2}-\d{2}")


def public_study(d):
    """스터디 관리(study.json)에서 홈페이지에 올릴 칸만 남긴다. 불참 사유·디스코드 ID 같은 건 여기서 한 번 더 뺀다."""
    def pick(r, keys):
        return {k: str(r.get(k) or "").strip() for k in keys} if isinstance(r, dict) else None
    def dates_ok(r, keys):
        return all(not r[k] or DATE.fullmatch(r[k]) for k in keys)
    # 개인정보 금지: 닉네임만 (메일·전화번호처럼 보이면 뺀다). 일감·일정 제목도 민감한 말이 있으면 뺀다
    members = [m for m in (pick(r, ("id", "nick", "robot")) for r in d.get("members") or [])
               if m and m["id"] and m["nick"] and not PERSONAL.search(m["nick"])]
    ids = {m["id"] for m in members}
    tasks = [t for t in (pick(r, ("id", "who", "title", "start", "due", "status", "done_at")) for r in d.get("tasks") or [])
             if t and t["title"] and dates_ok(t, ("start", "due", "done_at")) and not SENSITIVE.search(t["title"]) and not PERSONAL.search(t["title"])]
    for t in tasks:
        t["status"] = t["status"] if t["status"] in ("todo", "doing", "done") else "todo"
        t["who"] = t["who"] if t["who"] in ids or t["who"] == "admin" else ""   # admin = 사업PM될래용
    events = [e for e in (pick(r, ("date", "time", "title", "where")) for r in d.get("events") or [])
              if e and e["title"] and DATE.fullmatch(e["date"]) and not SENSITIVE.search(e["title"])]
    absences = [a for a in (pick(r, ("who", "date", "title")) for r in d.get("absences") or [])
                if a and a["who"] in ids and DATE.fullmatch(a["date"])]
    for a in absences:
        a["title"] = "" if SENSITIVE.search(a["title"]) else a["title"]
    roadmap = [r for r in (pick(r, ("name", "note", "status")) for r in d.get("roadmap") or []) if r and r["name"]]
    form = str(d.get("form_url") or "")
    return {"updated": str(d.get("updated") or ""),
            "form_url": form if form.startswith("https://docs.google.com/forms/") else "",
            "form_name_entry": str(d.get("form_name_entry") or "") if re.fullmatch(r"entry\.\d+", str(d.get("form_name_entry") or "")) else "",
            "roadmap": roadmap, "admin": {"nick": AGENT, "robot": "luda"},
            "members": members, "events": events, "tasks": tasks, "absences": absences}


def sync_study():
    repo, tok = meetings_repo()
    if not repo:
        return 0
    try:
        j = _gh("study.json", tok, repo)
    except urllib.error.HTTPError as e:
        print("아직 스터디 관리 없음" if e.code == 404 else f"스터디 관리 읽기 실패: HTTP {e.code}")
        return 0 if e.code == 404 else 1
    new = public_study(json.loads(base64.b64decode(j["content"]).decode("utf-8")))
    old = {}
    if os.path.exists(STUDY_JSON):
        with open(STUDY_JSON, encoding="utf-8") as f:
            old = json.load(f)
    if {k: v for k, v in old.items() if k != "updated"} == {k: v for k, v in new.items() if k != "updated"}:
        print("스터디 관리 변화 없음")
        return 0
    with open(STUDY_JSON, "w", encoding="utf-8") as f:
        json.dump(new, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"홈페이지 스터디 관리 갱신: 일감 {len(new['tasks'])}개")
    return 0


if __name__ == "__main__":
    sys.exit(sync_schedule() or sync_study())
