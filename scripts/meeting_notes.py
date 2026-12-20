"""라운지 회의 녹음(Craig) → 녹취·요약 → 디스코드 / 홈페이지 일정 / 비공개 저장소 / 드라이브로 나눠 정리.

흐름
1. 드라이브 `회의록/원본` 폴더에 넣은 녹음 파일(Craig DM 링크에서 받은 파일)을 가져온다.
2. 제미나이에 녹음을 한 번 보내서 녹취록, 공개 요약, 일정, 회의 시간 점검, 민감 정보를 JSON으로 받는다.
3. 나눠 보낸다.
   - 녹취록 전체 → 드라이브 `회의록/녹취록`
   - 민감 정보(채용 꿀팁, 면접 후기, 경력·이직) → 드라이브 `회의록/비공개/<주제>` 폴더에 주제별 문서
   - 공개 요약 + 회의 시간 점검 → 디스코드 #pm-주간정리 + 비공개 저장소 meetings/
   - 일정 → 디스코드 #pm-일정알림 + 홈페이지 일정 (docs/pm-dashboard/study_schedule.json)
4. 처리한 녹음은 `회의록/처리됨` 으로 옮긴다. 실패하면 그대로 둬서 다음 실행 때 다시 시도한다.

안전장치
- 제미나이가 공개로 분류해도 민감 단어(면접, 채용, 연봉, 이직 …)가 있으면 드라이브로만 보낸다.
- 이 저장소는 공개라 실행 기록도 누구나 볼 수 있다. 그래서 로그에는 회의 내용을 한 글자도 찍지 않는다 (개수만).

환경 변수 (GitHub 비밀값)
  GEMINI_API_KEY
  GDRIVE_CLIENT_ID, GDRIVE_CLIENT_SECRET, GDRIVE_REFRESH_TOKEN, GDRIVE_FOLDER_ID  (드라이브 `회의록` 폴더)
  MEETINGS_REPO (예: darudari/pm-meetings), MEETINGS_REPO_TOKEN (그 저장소에만 쓰기 권한)
  DISCORD_PM_SUMMARY_WEBHOOK_URL (#pm-주간정리), DISCORD_PM_SCHEDULE_WEBHOOK_URL (#pm-일정알림)
사용: python scripts/meeting_notes.py
"""
import base64
import datetime as dt
import json
import os
import re
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.dirname(__file__))
import discord  # noqa: E402
import gdrive  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCHEDULE_JSON = os.path.join(ROOT, "docs", "pm-dashboard", "study_schedule.json")
KST = dt.timezone(dt.timedelta(hours=9))
AGENT = "사업PM될래용"
SUMMARY_HOOK = "DISCORD_PM_SUMMARY_WEBHOOK_URL"
SCHEDULE_HOOK = "DISCORD_PM_SCHEDULE_WEBHOOK_URL"
HOMEPAGE = "https://darudari.github.io/tfd-pm-workspace/schedule.html"
GEMINI = "https://generativelanguage.googleapis.com"
MIME = {".mp3": "audio/mp3", ".m4a": "audio/aac", ".aac": "audio/aac", ".flac": "audio/flac",
        ".ogg": "audio/ogg", ".oga": "audio/ogg", ".opus": "audio/ogg", ".wav": "audio/wav"}
CATEGORIES = ["채용 꿀팁", "면접 후기", "경력·이직", "기타 비공개"]
KINDS = ["본론", "잡담", "반복", "대기·준비", "기술 문제"]

# 공개 쪽에 이런 말이 있으면 드라이브로만 보낸다 (제미나이 분류를 한 번 더 거르는 안전장치)
SENSITIVE = re.compile(r"면접|채용|합격|불합격|서류\s?전형|자소서|자기소개서|포트폴리오|연봉|처우|오퍼|이직|퇴사|경력|"
                       r"레퍼런스\s?체크|코테|코딩\s?테스트|인적성|헤드헌|리크루터|지원서|지원했|지원하|공고|입사")

SYSTEM = f"""너는 사업PM 스터디 디스코드 회의(한국어)를 정리하는 서기다. 녹음을 듣고 아래 JSON 하나만 출력한다.
{{
 "title": "회의 주제 한 줄",
 "transcript": "말한 순서대로 받아쓴 전체 녹취록. 줄마다 [MM:SS] 시각과 화자(구분되면 '화자1')를 붙인다",
 "summary": ["공개해도 되는 논의 요약, 한 줄씩"],
 "decisions": ["정한 것"],
 "todos": [{{"who": "담당자 또는 빈칸", "what": "할 일", "due": "YYYY-MM-DD 또는 빈칸"}}],
 "schedule": [{{"date": "YYYY-MM-DD", "time": "HH:MM 또는 빈칸", "title": "일정 이름", "who": "관련 사람 또는 빈칸"}}],
 "time_use": [{{"start": "MM:SS", "end": "MM:SS", "kind": "{'|'.join(KINDS)} 중 하나", "note": "그 구간에서 한 일 짧게"}}],
 "time_tips": ["다음 회의 시간을 아끼는 구체적인 제안 1~3개"],
 "private": [{{"category": "{'|'.join(CATEGORIES)} 중 하나", "company": "관련 회사 이름 또는 빈칸", "content": "내용"}}]
}}
규칙
- 채용·면접·경력·이직·연봉, 특정 회사 내부 정보, 개인 사정은 summary, decisions, todos, schedule, time_use 의 note 어디에도 넣지 말고 private 에만 넣는다. 면접 일정도 private 이다.
- 공개할지 애매하면 private 에 넣는다.
- time_use 는 녹음 처음부터 끝까지 빈틈없이 나눈다. 본론=안건 논의·결정, 잡담=안건과 무관한 이야기, 반복=이미 한 이야기를 다시 함, 대기·준비=사람 기다림·화면 공유 준비·침묵, 기술 문제=마이크·연결 문제.
- 날짜는 회의 날짜를 기준으로 '다음 주 화요일' 같은 말을 실제 날짜로 바꾼다. 날짜를 알 수 없는 일정은 schedule 에 넣지 않는다.
- 녹음에 없는 내용은 만들지 않는다. 해당 내용이 없으면 빈 배열."""


# ---------- 제미나이 ----------

def _gemini(method, url, data=None, headers=None, timeout=600):
    h = {"x-goog-api-key": os.environ["GEMINI_API_KEY"]}
    h.update(headers or {})
    req = urllib.request.Request(url, data=data, headers=h, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        body = r.read()
    return json.loads(body) if body else {}


def upload_audio(path, mime):
    size = os.path.getsize(path)
    start = urllib.request.Request(
        f"{GEMINI}/upload/v1beta/files", method="POST",
        data=json.dumps({"file": {"display_name": "meeting"}}).encode(),
        headers={"x-goog-api-key": os.environ["GEMINI_API_KEY"], "Content-Type": "application/json",
                 "X-Goog-Upload-Protocol": "resumable", "X-Goog-Upload-Command": "start",
                 "X-Goog-Upload-Header-Content-Length": str(size), "X-Goog-Upload-Header-Content-Type": mime})
    with urllib.request.urlopen(start, timeout=60) as r:
        url = r.headers["X-Goog-Upload-URL"]
    with open(path, "rb") as f:
        file = _gemini("POST", url, f.read(), {"X-Goog-Upload-Command": "upload, finalize",
                                               "X-Goog-Upload-Offset": "0"})["file"]
    for _ in range(60):
        if file.get("state") != "PROCESSING":
            break
        time.sleep(5)
        file = _gemini("GET", f"{GEMINI}/v1beta/{file['name']}")
    if file.get("state") != "ACTIVE":
        raise RuntimeError(f"녹음 업로드 실패: {file.get('state')}")
    return file


def models():
    return [m for m in [os.environ.get("GEMINI_MODEL"), "gemini-3.8-flash", "gemini-flash-latest"] if m]


def transcribe(path, mime, meeting_date):
    file = upload_audio(path, mime)
    body = json.dumps({
        "systemInstruction": {"parts": [{"text": SYSTEM}]},
        "contents": [{"role": "user", "parts": [
            {"file_data": {"mime_type": mime, "file_uri": file["uri"]}},
            {"text": f"회의 날짜: {meeting_date} (한국 시간). 위 JSON 형식으로 정리해줘."}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.2,
                             "maxOutputTokens": 65536}}).encode("utf-8")
    last = "모델 없음"
    try:
        for m in models():
            for wait in (0, 15, 45):
                time.sleep(wait)
                try:
                    j = _gemini("POST", f"{GEMINI}/v1beta/models/{m}:generateContent", body,
                                {"Content-Type": "application/json"})
                except urllib.error.HTTPError as e:
                    last = f"{m}: HTTP {e.code}"
                    if e.code in (429, 500, 502, 503, 504):
                        continue
                    break
                parts = ((j.get("candidates") or [{}])[0].get("content") or {}).get("parts") or []
                text = "".join(p.get("text", "") for p in parts if not p.get("thought")).strip()
                text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text)
                try:
                    return m, json.loads(text)
                except json.JSONDecodeError:
                    last = f"{m}: JSON 아님"
                    break
        raise RuntimeError(last)
    finally:
        try:
            _gemini("DELETE", f"{GEMINI}/v1beta/{file['name']}", timeout=30)
        except Exception:  # noqa: BLE001 - 정리 실패는 무시 (제미나이가 48시간 뒤 자동 삭제)
            pass


# ---------- 나누기 (네트워크 없음, 테스트 대상) ----------

def _s(x):
    return str(x or "").strip()


def secs(mmss):
    """'MM:SS' 또는 'H:MM:SS' → 초. 못 읽으면 None."""
    parts = _s(mmss).split(":")
    if not 2 <= len(parts) <= 3 or not all(p.isdigit() for p in parts):
        return None
    n = 0
    for p in parts:
        n = n * 60 + int(p)
    return n


def mmss(n):
    return f"{n // 3600}:{n // 60 % 60:02d}:{n % 60:02d}" if n >= 3600 else f"{n // 60:02d}:{n % 60:02d}"


def split(result):
    """제미나이 결과를 공개 / 비공개로 나눈다. 민감 단어가 있는 공개 항목은 비공개(기타)로 옮긴다."""
    private = []
    for p in result.get("private") or []:
        p = p if isinstance(p, dict) else {"content": p}
        cat = _s(p.get("category"))
        if _s(p.get("content")):
            private.append({"category": cat if cat in CATEGORIES else "기타 비공개",
                            "company": _s(p.get("company")), "content": _s(p.get("content"))})

    def keep(text):
        if SENSITIVE.search(text):
            private.append({"category": "기타 비공개", "company": "", "content": text})
            return False
        return bool(text)

    title = _s(result.get("title")) or "라운지 회의"
    if SENSITIVE.search(title):
        private.append({"category": "기타 비공개", "company": "", "content": f"(회의 제목) {title}"})
        title = "라운지 회의"
    summary = [x for x in map(_s, result.get("summary") or []) if keep(x)]
    decisions = [x for x in map(_s, result.get("decisions") or []) if keep(x)]
    todos = []
    for t in result.get("todos") or []:
        t = {k: _s(t.get(k)) for k in ("who", "what", "due")} if isinstance(t, dict) else {"who": "", "what": _s(t), "due": ""}
        if t["what"] and keep(" ".join(t.values()).strip()):
            todos.append(t)
    schedule = []
    for s in result.get("schedule") or []:
        if not isinstance(s, dict):
            continue
        s = {k: _s(s.get(k)) for k in ("date", "time", "title", "who")}
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", s["date"]) and s["title"] and keep(" ".join(s.values())):
            schedule.append(s)
    time_use = []
    for seg in result.get("time_use") or []:
        if not isinstance(seg, dict):
            continue
        a, b = secs(seg.get("start")), secs(seg.get("end"))
        if a is None or b is None or b <= a:
            continue
        kind = _s(seg.get("kind"))
        note = _s(seg.get("note"))
        time_use.append({"start": a, "end": b, "kind": kind if kind in KINDS else "잡담",
                         "note": "(비공개 이야기)" if SENSITIVE.search(note) else note})
    tips = [x for x in map(_s, result.get("time_tips") or []) if x and not SENSITIVE.search(x)]
    return {"title": title, "summary": summary, "decisions": decisions, "todos": todos, "schedule": schedule,
            "time_use": time_use, "time_tips": tips, "private": private}


def time_report(p):
    """회의 시간 점검: 종류별 분, 본론 비율, 아까운 구간 (긴 순서 최대 5개)."""
    segs = p["time_use"]
    if not segs:
        return None
    total = max(s["end"] for s in segs) - min(s["start"] for s in segs)
    by = {k: 0 for k in KINDS}
    for s in segs:
        by[s["kind"]] += s["end"] - s["start"]
    waste = sorted((s for s in segs if s["kind"] != "본론" and s["end"] - s["start"] >= 60),
                   key=lambda s: s["start"] - s["end"])[:5]
    return {"total_min": round(total / 60), "focus_pct": round(100 * by["본론"] / total) if total else 0,
            "by_min": {k: round(v / 60) for k, v in by.items() if v},
            "waste": [f"{mmss(s['start'])}~{mmss(s['end'])} {s['kind']} {round((s['end'] - s['start']) / 60)}분"
                      + (f": {s['note']}" if s["note"] else "") for s in sorted(waste, key=lambda s: s["start"])],
            "tips": p["time_tips"]}


def bullets(items):
    return "\n".join(f"- {x}" for x in items) or "- (없음)"


def todo_line(t):
    who = f"**{t['who']}** " if t["who"] else ""
    due = f" (~{t['due']})" if t["due"] else ""
    return f"{who}{t['what']}{due}"


def sched_line(s):
    return f"{s['date']}{' ' + s['time'] if s.get('time') else ''} {s['title']}{' · ' + s['who'] if s.get('who') else ''}"


def time_lines(tr):
    if not tr:
        return ["- (시간 정보 없음)"]
    kinds = ", ".join(f"{k} {v}분" for k, v in tr["by_min"].items())
    out = [f"- 총 {tr['total_min']}분 중 본론 {tr['focus_pct']}% ({kinds})"]
    out += [f"- 아까운 구간 {w}" for w in tr["waste"]]
    out += [f"- 제안: {t}" for t in tr["tips"]]
    return out


def meeting_markdown(date, p, model):
    tr = time_report(p)
    return "\n".join([
        f"# {date} {p['title']}", "",
        "## 요약", bullets(p["summary"]), "",
        "## 정한 것", bullets(p["decisions"]), "",
        "## 할 일", bullets([todo_line(t) for t in p["todos"]]), "",
        "## 일정", bullets([sched_line(s) for s in p["schedule"]]), "",
        "## 회의 시간 점검", "\n".join(time_lines(tr)), "",
        f"_자동 정리 ({model}). 녹취록과 채용·면접·경력 이야기는 드라이브 `회의록` 폴더에만 있어요._", ""])


def private_docs(date, p):
    """주제별 드라이브 문서 {(주제, 문서 이름): 본문}."""
    out = {}
    for cat in CATEGORIES:
        items = [x for x in p["private"] if x["category"] == cat]
        if not items:
            continue
        companies = sorted({x["company"] for x in items if x["company"]})
        name = f"{date} {', '.join(companies)}".strip() if companies else f"{date} 회의"
        lines = [f"{date} 라운지 회의 · {cat}", ""]
        for x in items:
            lines.append(f"• {'[' + x['company'] + '] ' if x['company'] else ''}{x['content']}")
        out[(cat, name)] = "\n".join(lines)
    return out


def discord_summary(date, p, link):
    lines = [f"📝 **{date} 라운지 회의 정리: {p['title']}**", "", "**요약**", bullets(p["summary"])]
    if p["decisions"]:
        lines += ["", "**정한 것**", bullets(p["decisions"])]
    if p["todos"]:
        lines += ["", "**할 일**", bullets([todo_line(t) for t in p["todos"]])]
    lines += ["", "**회의 시간 점검**"] + time_lines(time_report(p))
    if link:
        lines += ["", f"자세히: {link}"]
    return "\n".join(lines)


def discord_schedule(date, schedule):
    return "\n".join([f"📅 **{date} 회의에서 잡힌 일정**", bullets([sched_line(s) for s in schedule]),
                      f"전체 일정: {HOMEPAGE}"])


def add_schedule(path, items, date):
    data = {"updated": "", "items": []}
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
    seen = {(r["date"], r["title"]) for r in data["items"]}
    new = [dict(s, meeting=date) for s in items if (s["date"], s["title"]) not in seen]
    data["items"] = sorted(data["items"] + new, key=lambda r: (r["date"], r.get("time", "")))
    data["updated"] = dt.datetime.now(KST).strftime("%Y-%m-%d %H:%M")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
        f.write("\n")
    return new


# ---------- 비공개 저장소 ----------

def meetings_repo():
    repo, tok = os.environ.get("MEETINGS_REPO"), os.environ.get("MEETINGS_REPO_TOKEN")
    return (repo, tok) if repo and tok else (None, None)


def _gh(method, url, tok, body=None):
    req = urllib.request.Request(url, method=method, data=json.dumps(body).encode() if body else None,
                                 headers={"Authorization": f"Bearer {tok}", "Accept": "application/vnd.github+json",
                                          "User-Agent": "tfd-pm-workspace"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def repo_files(prefix="meetings"):
    repo, tok = meetings_repo()
    if not repo:
        return []
    try:
        return [f["name"] for f in _gh("GET", f"https://api.github.com/repos/{repo}/contents/{prefix}", tok)]
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return []
        raise


def save_meeting(date, text):
    """비공개 저장소 meetings/<날짜>.md 에 올리고 주소를 돌려준다. 설정이 없으면 빈 문자열."""
    repo, tok = meetings_repo()
    if not repo:
        return ""
    names = set(repo_files())
    name, n = f"{date}.md", 2
    while name in names:
        name, n = f"{date}-{n}.md", n + 1
    j = _gh("PUT", f"https://api.github.com/repos/{repo}/contents/meetings/{urllib.parse.quote(name)}", tok,
            {"message": f"회의 정리 {date}", "content": base64.b64encode(text.encode("utf-8")).decode()})
    return j["content"]["html_url"]


# ---------- 실행 ----------

def meeting_date(f):
    m = re.search(r"(20\d\d)[-_.]?(\d\d)[-_.]?(\d\d)", f["name"])  # 파일 이름에 날짜가 있으면 그걸 쓴다
    if m:
        return f"{m[1]}-{m[2]}-{m[3]}"
    return dt.datetime.fromisoformat(f["createdTime"].replace("Z", "+00:00")).astimezone(KST).strftime("%Y-%m-%d")


def process(f, folders):
    ext = os.path.splitext(f["name"])[1].lower()
    date = meeting_date(f)
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "audio" + ext)
        gdrive.download(f["id"], path)
        model, result = transcribe(path, MIME[ext], date)
    p = split(result)
    gdrive.create_doc(folders["transcript"], f"{date} {p['title']} 녹취록",
                      f"{date} {p['title']}\n\n{_s(result.get('transcript')) or '(녹취록 없음)'}\n\n자동 정리 ({model})")
    for (cat, name), text in private_docs(date, p).items():
        gdrive.create_doc(gdrive.ensure_folder(folders["private"], cat), name, text)
    link = save_meeting(date, meeting_markdown(date, p, model))
    new = add_schedule(SCHEDULE_JSON, p["schedule"], date)
    print("디스코드 요약:", discord.send(discord_summary(date, p, link), url_env=SUMMARY_HOOK, username=AGENT))
    if new:
        print("디스코드 일정:", discord.send(discord_schedule(date, new), url_env=SCHEDULE_HOOK, username=AGENT))
    gdrive.move(f["id"], folders["inbox"], folders["done"])
    # 공개 저장소 로그라 내용은 찍지 않고 개수만
    print(f"처리 완료 {date}: 요약 {len(p['summary'])}줄, 새 일정 {len(new)}개, 비공개 {len(p['private'])}개, "
          f"비공개 저장소 {'저장' if link else '건너뜀(설정 없음)'}")


def main():
    missing = [k for k in ("GEMINI_API_KEY", "GDRIVE_FOLDER_ID") if not os.environ.get(k)]
    if missing or not gdrive.available():
        print("설정이 아직 없어 건너뜀:", ", ".join(missing) or "드라이브 로그인 정보")
        return 0
    root = os.environ["GDRIVE_FOLDER_ID"]
    folders = {k: gdrive.ensure_folder(root, name) for k, name in
               (("inbox", "원본"), ("done", "처리됨"), ("transcript", "녹취록"), ("private", "비공개"))}
    files = gdrive.list_children(folders["inbox"], folders=False)
    if not files:
        print("새 녹음 없음")
        return 0
    failed = 0
    for i, f in enumerate(files, 1):
        ext = os.path.splitext(f["name"])[1].lower()
        if ext not in MIME:
            print(f"{i}번째 파일 건너뜀: {ext or '확장자 없음'} 형식은 못 읽어요. Craig에서 'Single-track mixed' MP3·AAC·FLAC로 받아 주세요.")
            continue
        try:
            process(f, folders)
        except Exception as e:  # noqa: BLE001 - 파일 하나 실패해도 나머지는 계속
            failed += 1
            print(f"{i}번째 파일 실패 (다음 실행 때 다시 시도): {type(e).__name__} {getattr(e, 'code', '')}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
