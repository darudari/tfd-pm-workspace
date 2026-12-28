"""제미나이 API 공용 호출 (무료 등급). 에이전트·패치 분류·주간 리포트·방송 번역이 같이 쓴다.

- 키: 환경 변수 GEMINI_API_KEY. 없으면 available() 이 False 라서 부르는 쪽이 규칙 기반으로 대신한다.
- 서버가 붐빌 때(5xx)는 10초·30초·60초 기다렸다 다시, 한도(429)는 한 번만 다시, 모델 이름이 바뀌어 400·404면 다음 모델로.
- DEADLINE(time.monotonic 기준)을 정하면 그 전에 스스로 멈추고 오류를 낸다. 작업이 강제로 끊기면 실패 기록이 남지 않는다.
- 결제(Cloud Billing)를 켜지 않은 키는 무료 한도를 넘으면 429로 멈출 뿐 돈이 나가지 않는다.
"""
import json
import os
import re
import time
import urllib.error
import urllib.request

DEADLINE = None
API = "https://generativelanguage.googleapis.com/v1beta/models/{}:generateContent"


def models():
    return [m for m in [os.environ.get("GEMINI_MODEL"), "gemini-3.8-flash", "gemini-flash-latest"] if m]


def available():
    return bool(os.environ.get("GEMINI_API_KEY"))


def _call(body):
    key = os.environ["GEMINI_API_KEY"]
    data = json.dumps(body).encode("utf-8")
    last = "모델 없음"
    left = lambda: DEADLINE - time.monotonic() if DEADLINE else 1e9  # noqa: E731
    for m in models():
        limited = 0
        for wait in (0, 10, 30, 60):
            if left() < wait + 20:
                raise RuntimeError(f"시간 제한 (마지막 응답: {last})")
            time.sleep(wait)
            req = urllib.request.Request(API.format(m), data=data,
                                         headers={"Content-Type": "application/json", "x-goog-api-key": key})
            try:
                with urllib.request.urlopen(req, timeout=min(180, max(10, left()))) as r:
                    j = json.load(r)
            except urllib.error.HTTPError as e:
                last = f"{m}: HTTP {e.code}"
                if e.code == 429:
                    limited += 1
                    if limited > 1:
                        break  # 한도를 넘었으면 더 부르지 않고 다음 모델로
                if e.code in (429, 500, 502, 503, 504):
                    continue
                break  # 400·404: 다음 모델
            except (urllib.error.URLError, TimeoutError) as e:
                last = f"{m}: {e}"
                continue
            cand = (j.get("candidates") or [{}])[0]
            parts = (cand.get("content") or {}).get("parts") or []
            text = "".join(p.get("text", "") for p in parts if not p.get("thought")).strip()
            if not text:
                last = f"{m}: 빈 응답 ({cand.get('finishReason')})"
                break
            return m, text
    raise RuntimeError(last)


def ask_json(prompt, system=None, temperature=0.3):
    body = {"contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {"responseMimeType": "application/json", "temperature": temperature}}
    if system:
        body["systemInstruction"] = {"parts": [{"text": system}]}
    m, text = _call(body)
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text)
    return m, json.loads(text[text.index("{") if "{" in text else 0:])


def ask_text(prompt, system=None, temperature=0.4):
    body = {"contents": [{"role": "user", "parts": [{"text": prompt}]}], "generationConfig": {"temperature": temperature}}
    if system:
        body["systemInstruction"] = {"parts": [{"text": system}]}
    return _call(body)
