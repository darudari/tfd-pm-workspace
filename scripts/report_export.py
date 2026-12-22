"""주간 사업 리포트 내보내기: 워드 파일(코파일럿에 넣어 쓰는 용도), 노션 페이지, 지라 할 일.

사용법:  python scripts/report_export.py            (reports/weekly/latest.json 을 읽어 내보낸다)
         python scripts/report_export.py --dry-run  (보낼 내용만 출력, 파일·전송 없음)

- 워드: reports/weekly/<날짜>.docx 와 사이트에서 받는 docs/pm-dashboard/weekly.docx (python-docx 가 없으면 건너뜀)
- 노션: NOTION_REPORT_TOKEN, NOTION_REPORT_PAGE 가 둘 다 있을 때만. 그 페이지 아래에 새 페이지를 만든다
- 지라: JIRA_SITE(예: https://이름.atlassian.net), JIRA_EMAIL, JIRA_TOKEN, JIRA_PROJECT 가 모두 있을 때만
        '다음 주 확인할 것'을 다음 월요일 기한의 할 일로 등록한다. 종류 이름은 JIRA_ISSUE_TYPE (기본 Task)
같은 날짜로 다시 돌려도 이미 있는 페이지·할 일은 만들지 않는다. AI 호출 없음.
키는 GitHub Secrets 에만 둔다. 공개 저장소라 실행 기록에 주소·메일·응답 내용을 찍지 않는다.
"""

import argparse
import base64
import datetime as dt
import json
import os
import re
import shutil
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEEKLY = ROOT / "reports" / "weekly"
SITE_DOCX = ROOT / "docs" / "pm-dashboard" / "weekly.docx"
SITE = "https://darudari.github.io/tfd-pm-workspace/#office"
NOTION_VERSION = "2026-03-11"
TODO = "다음 주 확인할 것"


def sections(text):
    """'**제목**' 줄과 '- 항목' 줄로 된 리포트 -> (한 줄 요약, [(제목, [항목])])."""
    summary, out = "", []
    for line in text.splitlines():
        line = line.strip()
        m = re.match(r"^\*\*(.+?)\*\*\s*:?\s*(.*)$", line)
        if m and m.group(1).startswith("한 줄 요약"):
            summary = m.group(2)
        elif m:
            out.append((m.group(1), []))
        elif line.startswith("- ") and out:
            out[-1][1].append(line[2:].replace("**", ""))
    return summary, out


def title(rep):
    return f"TFD 주간 사업 리포트 · {rep['date']}"


def todos(rep):
    return next((items for head, items in sections(rep["text"])[1] if head.startswith(TODO)), [])


def due(rep):
    """리포트 날짜 다음에 오는 월요일 (다음 리포트가 나오는 날)."""
    d = dt.date.fromisoformat(rep["date"])
    return (d + dt.timedelta(days=7 - d.weekday())).isoformat()


def notion_markdown(rep):
    summary, secs = sections(rep["text"])
    out = ["## 한 줄 요약", summary, "## 내 판단", "_사업PM이 직접 적는 칸입니다._"]
    for head, items in secs:
        todo = head.startswith(TODO)
        out.append(f"## {head}" + (f" (기한 {due(rep)})" if todo else ""))
        out.append("\n".join(("- [ ] " if todo else "- ") + x for x in items))
    out += ["---", f"요약: {rep['engine']} · [원본 분석 보기]({SITE})"]
    return "\n\n".join(out)


def call(method, url, headers, body=None):
    req = urllib.request.Request(url, method=method, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json", "Accept": "application/json", **headers})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read() or b"{}")


def to_notion(rep, env):
    token, page = env.get("NOTION_REPORT_TOKEN"), env.get("NOTION_REPORT_PAGE")
    if not (token and page):
        return "건너뜀 (키 없음)"
    head = {"Authorization": f"Bearer {token}", "Notion-Version": NOTION_VERSION}
    cursor = ""
    while True:
        got = call("GET", f"https://api.notion.com/v1/blocks/{page}/children?page_size=100{cursor}", head)
        if any((b.get("child_page") or {}).get("title") == title(rep) for b in got["results"]):
            return "이미 있음"
        if not got.get("has_more"):
            break
        cursor = f"&start_cursor={got['next_cursor']}"
    call("POST", "https://api.notion.com/v1/pages", head, {
        "parent": {"type": "page_id", "page_id": page},
        "icon": {"type": "emoji", "emoji": "📊"},
        "properties": {"title": {"title": [{"text": {"content": title(rep)}}]}},
        "markdown": notion_markdown(rep)})
    return "페이지 1개 만듦"


def jira_issue(rep, text, env):
    para = lambda *c: {"type": "paragraph", "content": list(c)}  # noqa: E731
    summary = sections(rep["text"])[0]
    return {"fields": {
        "project": {"key": env["JIRA_PROJECT"]}, "issuetype": {"name": env.get("JIRA_ISSUE_TYPE") or "Task"},
        "summary": text[:250], "duedate": due(rep), "labels": ["tfd-weekly", f"tfd-weekly-{rep['date']}"],
        "description": {"type": "doc", "version": 1, "content": [
            para({"type": "text", "text": text}),
            para({"type": "text", "text": f"근거 ({rep['date']} 주간 리포트): {summary or '리포트 참고'}"}),
            para({"type": "text", "text": "원본 분석 보기", "marks": [{"type": "link", "attrs": {"href": SITE}}]})]}}}


def to_jira(rep, env):
    if not all(env.get(k) for k in ("JIRA_SITE", "JIRA_EMAIL", "JIRA_TOKEN", "JIRA_PROJECT")):
        return "건너뜀 (키 없음)"
    base = env["JIRA_SITE"].rstrip("/") + "/rest/api/3"
    auth = base64.b64encode(f"{env['JIRA_EMAIL']}:{env['JIRA_TOKEN']}".encode()).decode()
    head = {"Authorization": f"Basic {auth}"}
    jql = f'project = "{env["JIRA_PROJECT"]}" AND labels = "tfd-weekly-{rep["date"]}"'
    have = {i["fields"]["summary"] for i in call("POST", f"{base}/search/jql", head,
                                                 {"jql": jql, "fields": ["summary"], "maxResults": 100})["issues"]}
    new = [t for t in todos(rep) if t[:250] not in have]
    for t in new:
        call("POST", f"{base}/issue", head, jira_issue(rep, t, env))
    return f"할 일 {len(new)}개 만듦"


def to_docx(rep, path):
    try:
        from docx import Document
        from docx.oxml.ns import qn
        from docx.shared import Pt
    except ImportError:
        return "건너뜀 (python-docx 없음)"
    doc = Document()
    for name in ("Normal", "Title", "Heading 1", "List Bullet"):
        st = doc.styles[name]
        st.font.name = "맑은 고딕"
        fonts = st.element.get_or_add_rPr().get_or_add_rFonts()
        for k in [k for k in fonts.attrib if k.endswith("Theme")]:
            del fonts.attrib[k]
        for k in ("w:eastAsia", "w:hAnsi", "w:cs"):
            fonts.set(qn(k), "맑은 고딕")
    doc.styles["Normal"].font.size = Pt(11)
    doc.core_properties.author = "TFD 업데이트 판단 AI 에이전트"
    doc.core_properties.title = title(rep)
    summary, secs = sections(rep["text"])
    doc.add_paragraph("TFD 주간 사업 리포트", style="Title")
    doc.add_paragraph(f"{rep['date']} · 요약: {rep['engine']}")
    doc.add_heading("한 줄 요약", 1)
    doc.add_paragraph(summary)
    for head, items in secs:
        doc.add_heading(head + (f" (기한 {due(rep)})" if head.startswith(TODO) else ""), 1)
        for x in items:
            doc.add_paragraph(x, style="List Bullet")
    doc.add_paragraph(f"원본 분석: {SITE}")
    doc.save(str(path))
    return "저장함"


def save_docx(rep):
    path = WEEKLY / f"{rep['date']}.docx"
    done = to_docx(rep, path)
    if path.exists():
        shutil.copyfile(path, SITE_DOCX)
    return done


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    rep = json.loads((WEEKLY / "latest.json").read_text(encoding="utf-8"))
    if a.dry_run:
        print(f"# {title(rep)}\n\n{notion_markdown(rep)}\n\n지라 할 일 (기한 {due(rep)}):")
        print("\n".join(f"- {t}" for t in todos(rep)))
        return 0
    failed = 0
    for name, fn in (("워드", lambda: save_docx(rep)),
                     ("노션", lambda: to_notion(rep, os.environ)), ("지라", lambda: to_jira(rep, os.environ))):
        try:
            print(f"{name}: {fn()}")
        except Exception as e:  # 하나가 실패해도 나머지는 보낸다. 응답 내용은 찍지 않는다
            failed = 1
            print(f"{name}: 실패 {type(e).__name__} {e.code if isinstance(e, urllib.error.HTTPError) else ''}")
    return failed


if __name__ == "__main__":
    sys.exit(main())
