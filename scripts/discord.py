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


def payload(part, username=None, avatar_url=None):
    body = {"content": part, "allowed_mentions": {"parse": []}}
    if username:
        body["username"] = username[:80]
    if avatar_url:
        body["avatar_url"] = avatar_url
    return body


def send(text, url_env="DISCORD_WEBHOOK_URL", username=None, avatar_url=None):
    """url_env: 어느 웹후크로 보낼지 (기본은 기존 알림 채널). username·avatar_url: 보내는 이름·사진을 이 글에만 바꿈."""
    url = os.environ.get(url_env)
    if not url:
        return f"건너뜀({url_env} 없음)"
    status = None
    for part in chunks(text):
        body = json.dumps(payload(part, username, avatar_url)).encode("utf-8")
        req = urllib.request.Request(url + ("&" if "?" in url else "?") + "wait=true", data=body,
                                     headers={"Content-Type": "application/json", "User-Agent": "tfd-pm-workspace (github actions, 1.0)"})
        with urllib.request.urlopen(req, timeout=20) as r:
            status = r.status
    return f"보냄({status})"
