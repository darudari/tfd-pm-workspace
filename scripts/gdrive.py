"""구글 드라이브 최소 기능 (표준 라이브러리만, 설치 필요 없음).

지민님 구글 계정으로 한 번 로그인해서 받은 refresh token 으로 동작한다.
(개인 구글 계정은 서비스 계정으로 파일을 만들 수 없어서 이 방식을 쓴다.)

환경 변수: GDRIVE_CLIENT_ID, GDRIVE_CLIENT_SECRET, GDRIVE_REFRESH_TOKEN
"""
import json
import os
import urllib.parse
import urllib.request
import uuid

API = "https://www.googleapis.com/drive/v3"
UPLOAD = "https://www.googleapis.com/upload/drive/v3/files"
FOLDER = "application/vnd.google-apps.folder"
DOC = "application/vnd.google-apps.document"
_token = None


def available():
    return all(os.environ.get(k) for k in ("GDRIVE_CLIENT_ID", "GDRIVE_CLIENT_SECRET", "GDRIVE_REFRESH_TOKEN"))


def token():
    global _token
    if _token is None:
        body = urllib.parse.urlencode({
            "client_id": os.environ["GDRIVE_CLIENT_ID"],
            "client_secret": os.environ["GDRIVE_CLIENT_SECRET"],
            "refresh_token": os.environ["GDRIVE_REFRESH_TOKEN"],
            "grant_type": "refresh_token"}).encode()
        with urllib.request.urlopen("https://oauth2.googleapis.com/token", body, timeout=30) as r:
            _token = json.load(r)["access_token"]
    return _token


def _req(method, url, data=None, headers=None, raw=False, timeout=120):
    h = {"Authorization": f"Bearer {token()}"}
    h.update(headers or {})
    req = urllib.request.Request(url, data=data, headers=h, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        body = r.read()
    return body if raw else (json.loads(body) if body else {})


def q(s):
    return s.replace("\\", "\\\\").replace("'", "\\'")


def list_children(folder_id, folders=None):
    query = f"'{q(folder_id)}' in parents and trashed=false"
    if folders is True:
        query += f" and mimeType='{FOLDER}'"
    elif folders is False:
        query += f" and mimeType!='{FOLDER}'"
    out, page = [], None
    while True:
        params = {"q": query, "fields": "nextPageToken,files(id,name,mimeType,size,createdTime)",
                  "orderBy": "createdTime", "pageSize": 100}
        if page:
            params["pageToken"] = page
        j = _req("GET", f"{API}/files?{urllib.parse.urlencode(params)}")
        out += j.get("files", [])
        page = j.get("nextPageToken")
        if not page:
            return out


def ensure_folder(parent_id, name):
    for f in list_children(parent_id, folders=True):
        if f["name"] == name:
            return f["id"]
    meta = json.dumps({"name": name, "mimeType": FOLDER, "parents": [parent_id]}).encode()
    return _req("POST", f"{API}/files", meta, {"Content-Type": "application/json"})["id"]


def download(file_id, path):
    data = _req("GET", f"{API}/files/{file_id}?alt=media", raw=True, timeout=600)
    with open(path, "wb") as f:
        f.write(data)
    return len(data)


def create_doc(parent_id, name, text):
    """텍스트를 구글 문서로 만든다. 문서 주소를 돌려준다."""
    boundary = uuid.uuid4().hex
    meta = json.dumps({"name": name, "mimeType": DOC, "parents": [parent_id]})
    body = (f"--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{meta}\r\n"
            f"--{boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n{text}\r\n--{boundary}--").encode("utf-8")
    j = _req("POST", f"{UPLOAD}?uploadType=multipart&fields=id,webViewLink", body,
             {"Content-Type": f"multipart/related; boundary={boundary}"})
    return j.get("webViewLink") or f"https://docs.google.com/document/d/{j['id']}"


def move(file_id, from_id, to_id):
    params = urllib.parse.urlencode({"addParents": to_id, "removeParents": from_id})
    _req("PATCH", f"{API}/files/{file_id}?{params}", b"{}", {"Content-Type": "application/json"})
