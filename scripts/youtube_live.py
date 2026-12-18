"""지금 라이브 중인 퍼스트 디센던트 유튜브 방송을 찾아 data/youtube_live.json 에 저장한다.

목표는 '새 업데이트에 대한 반응'이라서, 최신 업데이트 뒤 며칠 동안만 확인한다.
최신 업데이트는 config/tfd_updates.csv 와 매일 모으는 Steam 공지 제목('Update 1.4.11', 'Patch 1.4.10')에서 찾는다.
업데이트 기간이 아니면 API를 부르지 않는다 (할당량 0).

키: 환경 변수 YOUTUBE_API_KEY (파일·로그에 쓰지 않음).
할당량: search.list 100유닛 + videos.list 1유닛 = 한 번에 약 101유닛 (하루 기본 10,000유닛, 무료).
  워크플로는 저녁(KST 18~24시)에 매시 1번 = 하루 최대 7번 ≈ 707유닛, 업데이트 기간에만.

환경 변수:
  LIVE_DAYS_AFTER_UPDATE  업데이트 날부터 며칠 동안 확인할지 (기본 7)
  LIVE_FORCE=1            업데이트 기간이 아니어도 확인 (Actions 탭에서 수동 실행할 때)
  LIVE_MIN_GAP_MIN        마지막 확인 뒤 이 분 안이면 건너뜀 (기본 40). GitHub이 예약을 자주 빼먹어서
                          예약을 매시 3번 걸어 두고, 실제 확인은 대략 매시 1번만 하게 하는 장치 (할당량 그대로)
  DISCORD_TEST=1          라이브 확인 없이 디스코드로 테스트 글 하나만 보냄 (Actions 탭 수동 실행 옵션)

새 라이브가 잡히면 DISCORD_WEBHOOK_URL 이 있을 때 Discord로 알린다 (SLACK_WEBHOOK_URL 이 있으면 Slack에도. 없으면 건너뜀, 무료).
알림 기록은 같은 파일의 alerts 에 최근 20개까지 남긴다.

API로 확인했으면 방송이 없어도 확인 시각(checked_at_kst)을 남긴다.
바뀌었으면 GitHub Actions 출력 changed=true 를 남긴다.
"""
import datetime as dt
import json
import os
import re
import sys
import urllib.parse
import urllib.request
from datetime import datetime

from common import CONFIG, DATA, KST, read_csv, read_json
import discord

API = "https://www.googleapis.com/youtube/v3/"
QUERY = "퍼스트 디센던트|The First Descendant"
MATCH = ("퍼스트 디센던트", "퍼스트디센던트", "first descendant", "tfd")
OUT = DATA / "youtube_live.json"


def get(path, **params):
    url = API + path + "?" + urllib.parse.urlencode(params)
    with urllib.request.urlopen(url, timeout=30) as r:
        return json.load(r)


def latest_update():
    """(버전, 날짜) - 가장 최근 업데이트.

    config/tfd_updates.csv(손으로 갱신) 와 매일 모으는 Steam 공지(data/steam/news/) 중 더 최근 것.
    공지 제목: 'Update 1.4.11' 또는 'Patch 1.4.10' 이 있고 일정·점검·예고 글이 아닌 것.
    (tfd_history.py 는 큰 업데이트만 보려고 'Update'만 쓰지만, 여기는 작은 패치 반응도 본다.)
    """
    found = [(r["date"], r["version"]) for r in read_csv(CONFIG / "tfd_updates.csv") if r.get("date")]
    for p in (DATA / "steam" / "news").glob("*.json"):
        title = (read_json(p, {}) or {}).get("title", "")
        m = re.search(r"\b(?:Update|Patch) (\d+\.\d+\.\d+)\b", title)
        if m and not re.search(r"schedule|maintenance|notice|preview", title, re.I):
            found.append((p.name[:10], m.group(1)))
    if not found:
        return None, None
    day, version = max(found)
    return version, dt.date.fromisoformat(day)


def in_update_window(today):
    days = int(os.environ.get("LIVE_DAYS_AFTER_UPDATE") or 7)
    version, day = latest_update()
    if day is None:
        return True, "업데이트 목록 없음: 확인함"
    if 0 <= (today - day).days < days:
        return True, f"업데이트 {version}({day}) 기간, {days - (today - day).days}일 남음"
    return False, f"업데이트 기간 아님 (최신 {version}, {day}부터 {days}일)"


def find_lives(key):
    found = get("search", part="snippet", type="video", eventType="live", q=QUERY, maxResults=25, key=key)
    items = [i for i in found.get("items", [])
             if i["id"].get("videoId") and any(m in (i["snippet"]["title"] + " " + i["snippet"].get("description", "")).lower() for m in MATCH)]
    lives = []
    if items:
        ids = ",".join(i["id"]["videoId"] for i in items)
        info = get("videos", part="snippet,liveStreamingDetails", id=ids, key=key)
        for v in info.get("items", []):
            d = v.get("liveStreamingDetails", {})
            if d.get("actualEndTime") or not d.get("actualStartTime"):
                continue
            lives.append({
                "video_id": v["id"], "title": v["snippet"]["title"], "channel": v["snippet"]["channelTitle"],
                "lang": v["snippet"].get("defaultAudioLanguage") or v["snippet"].get("defaultLanguage") or "",
                "viewers": int(d["concurrentViewers"]) if d.get("concurrentViewers") else None,
                "started": d["actualStartTime"], "url": f"https://www.youtube.com/watch?v={v['id']}",
            })
    lives.sort(key=lambda x: -(x["viewers"] or 0))
    return lives[:10]


def slack_alert(new):
    """새로 시작된 라이브를 Slack으로 알린다. 웹후크가 없으면 건너뛴다."""
    url = os.environ.get("SLACK_WEBHOOK_URL")
    if not url or not new:
        return "건너뜀" if new else ""
    lines = [f"🔴 퍼스트 디센던트 라이브 {len(new)}개 시작"]
    for v in new[:5]:
        viewers = f" · {v['viewers']:,}명" if v.get("viewers") is not None else ""
        lines.append(f"• <{v['url']}|{v['title'][:60]}> ({v['channel']}{viewers})")
    body = json.dumps({"text": "\n".join(lines)}).encode("utf-8")
    req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return f"보냄({r.status})"
    except Exception as e:  # 알림 실패가 수집을 막지 않게
        return f"실패({type(e).__name__})"

def discord_alert(new):
    """새로 시작된 라이브를 Discord로 알린다. 웹후크가 없으면 건너뛴다."""
    if not new:
        return ""
    lines = [f"🔴 퍼스트 디센던트 라이브 {len(new)}개 시작"]
    for v in new[:5]:
        viewers = f" · {v['viewers']:,}명" if v.get("viewers") is not None else ""
        lines.append(f"• [{v['title'][:60]}](<{v['url']}>) ({v['channel']}{viewers})")
    try:
        return discord.send("\n".join(lines))
    except Exception as e:  # 알림 실패가 수집을 막지 않게
        return f"실패({type(e).__name__})"



def recently_checked(prev, now, gap_min):
    """마지막 확인(checked_at_kst)이 gap_min 분 안이면 True. 예약을 여러 번 걸어도 할당량이 늘지 않게."""
    at = (prev or {}).get("checked_at_kst")
    if not at or gap_min <= 0:
        return False
    try:
        last = datetime.strptime(at, "%Y-%m-%dT%H:%M").replace(tzinfo=KST)
    except ValueError:
        return False
    return dt.timedelta(0) <= now - last < dt.timedelta(minutes=gap_min)


def set_output(changed):
    path = os.environ.get("GITHUB_OUTPUT")
    if path:
        with open(path, "a", encoding="utf-8") as f:
            f.write(f"changed={'true' if changed else 'false'}\n")


def main():
    if os.environ.get("DISCORD_TEST") == "1":
        now = datetime.now(KST)
        print("디스코드 테스트:", discord.send(f"✅ [테스트] tfd-pm-workspace 디스코드 연결 확인 ({now:%Y-%m-%d %H:%M} KST)"))
        set_output(False)
        return 0
    key = os.environ.get("YOUTUBE_API_KEY")
    if not key:
        print("YOUTUBE_API_KEY 없음: 건너뜀")
        set_output(False)
        return 0
    now = datetime.now(KST)
    ok, why = in_update_window(now.date())
    if not ok and os.environ.get("LIVE_FORCE") != "1":
        print(f"youtube_live: {why} → API 안 부름 (할당량 0)")
        set_output(False)
        return 0
    prev = read_json(OUT, {}) or {}
    gap = int(os.environ.get("LIVE_MIN_GAP_MIN") or 40)
    if os.environ.get("LIVE_FORCE") != "1" and recently_checked(prev, now, gap):
        print(f"youtube_live: {prev.get('checked_at_kst')}에 이미 확인함 ({gap}분 안) → 건너뜀")
        set_output(False)
        return 0
    lives = find_lives(key)
    before = prev.get("lives") or []
    alerts = prev.get("alerts") or []
    seen = {v["video_id"] for v in before} | {a.get("video_id") for a in alerts}
    new = [v for v in lives if v["video_id"] not in seen]
    sent = discord_alert(new)
    if os.environ.get("SLACK_WEBHOOK_URL"):
        slack_alert(new)
    for v in new:
        alerts.insert(0, {"at_kst": now.strftime("%Y-%m-%dT%H:%M"), "video_id": v["video_id"], "title": v["title"],
                          "channel": v["channel"], "viewers": v["viewers"], "url": v["url"], "slack": sent})
    # 확인할 때마다 확인 시각을 남긴다: 화면이 '지금 라이브 0개'와 '한동안 확인 안 함'을 구분할 수 있게
    changed = True
    if changed:
        out = {"checked_at_kst": now.strftime("%Y-%m-%dT%H:%M"), "query": QUERY, "lives": lives, "alerts": alerts[:20]}
        OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    set_output(changed)
    print(f"youtube_live: {why} · 라이브 {len(lives)}개 ({now:%Y-%m-%dT%H:%M} KST)"
          + ("" if changed else " · 변경 없음, 저장 안 함"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
