"""드라이브 연결용 refresh token 을 한 번만 받는 도구. 지민님 컴퓨터에서 실행한다.

1) 구글 클라우드 콘솔에서 만든 OAuth 클라이언트(데스크톱 앱)의 ID와 비밀번호를 준비한다.
2) python scripts/drive_auth.py <클라이언트ID> <클라이언트비밀번호>
3) 열리는 브라우저에서 구글 로그인 → 허용. ("확인되지 않은 앱" 경고가 나오면 고급 → 이동)
4) 화면에 나온 GDRIVE_REFRESH_TOKEN 값을 GitHub 비밀값에 넣는다. 이 값은 다른 곳에 붙여넣지 않는다.
"""
import http.server
import json
import secrets
import sys
import urllib.parse
import urllib.request
import webbrowser

SCOPE = "https://www.googleapis.com/auth/drive"
PORT = 8765


def main(client_id, client_secret):
    redirect = f"http://127.0.0.1:{PORT}"
    state = secrets.token_urlsafe(16)
    url = "https://accounts.google.com/o/oauth2/v2/auth?" + urllib.parse.urlencode({
        "client_id": client_id, "redirect_uri": redirect, "response_type": "code", "scope": SCOPE,
        "access_type": "offline", "prompt": "consent", "state": state})
    got = {}

    class H(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            qs = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
            if qs.get("state", [""])[0] == state and "code" in qs:
                got["code"] = qs["code"][0]
            self.send_response(200)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.end_headers()
            self.wfile.write("완료! 이 창을 닫고 터미널을 보세요.".encode())

        def log_message(self, *a):
            pass

    print("브라우저에서 구글 로그인을 해주세요. 안 열리면 이 주소를 직접 여세요:\n" + url)
    webbrowser.open(url)
    srv = http.server.HTTPServer(("127.0.0.1", PORT), H)
    while "code" not in got:
        srv.handle_request()
    body = urllib.parse.urlencode({"code": got["code"], "client_id": client_id, "client_secret": client_secret,
                                   "redirect_uri": redirect, "grant_type": "authorization_code"}).encode()
    with urllib.request.urlopen("https://oauth2.googleapis.com/token", body, timeout=30) as r:
        tok = json.load(r)
    if "refresh_token" not in tok:
        sys.exit("refresh token 을 못 받았어요. 다시 실행해 주세요.")
    print("\nGitHub 비밀값 GDRIVE_REFRESH_TOKEN 에 아래 값을 넣으세요:\n" + tok["refresh_token"])


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
