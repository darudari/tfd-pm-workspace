"""Discord 웹후크로 글을 보낸다. DISCORD_WEBHOOK_URL 이 없으면 건너뛴다 (무료).

Discord는 글 하나에 2000자까지라 길면 줄 단위로 나눠 보낸다.
@everyone 같은 멘션은 막는다. 기본 파이썬 User-Agent는 Discord가 막아서 이름을 붙인다.
"""
import json
import os
import urllib.request

LIMIT = 1900


def chunks(text):
    out, cur = [], ""
    for line in text.split("\n"):
        while len(line) > LIMIT:
            out.append(cur) if cur else None
            cur, out = "", out + [line[:LIMIT]]
            line = line[LIMIT:]
        if len(cur) + len(line) + 1 > LIMIT:
            out.append(cur)
            cur = ""
        cur = f"{cur}\n{line}" if cur else line
    if cur:
        out.append(cur)
    return out


def send(text):
    url = os.environ.get("DISCORD_WEBHOOK_URL")
    if not url:
        return "건너뜀(DISCORD_WEBHOOK_URL 없음)"
    status = None
    for part in chunks(text):
        body = json.dumps({"content": part, "allowed_mentions": {"parse": []}}).encode("utf-8")
        req = urllib.request.Request(url + ("&" if "?" in url else "?") + "wait=true", data=body,
                                     headers={"Content-Type": "application/json", "User-Agent": "tfd-pm-workspace (github actions, 1.0)"})
        with urllib.request.urlopen(req, timeout=20) as r:
            status = r.status
    return f"보냄({status})"
