"""YouTube Data API v3 수집기. 여러 방송의 시청자 수는 한 번의 호출(1 유닛)로, 채팅은 방송마다(5 유닛) 가져온다."""
import asyncio
import logging
import time
from datetime import datetime

import httpx

API = "https://www.googleapis.com/youtube/v3"
log = logging.getLogger(__name__)


class YouTubeError(RuntimeError):
    pass


def _ts(value):
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp() if value else None
    except ValueError:
        return None


class YouTubeCollector:
    def __init__(self, api_key, stores, chat_poll_sec, viewer_poll_sec):
        if not api_key:
            raise YouTubeError("YOUTUBE_API_KEY 가 비어 있습니다 (.env 확인)")
        self.key = api_key
        self.stores = {s.video_id: s for s in stores}
        self.chat_poll_sec = chat_poll_sec
        self.viewer_poll_sec = viewer_poll_sec
        self.chat_ids = {}
        self.client = httpx.AsyncClient(timeout=15)
        self.units_used = 0

    async def _get(self, path, cost, **params):
        params["key"] = self.key
        r = await self.client.get(f"{API}/{path}", params=params)
        self.units_used += cost
        if r.status_code != 200:
            try:
                err = r.json()["error"]
                reason = err.get("errors", [{}])[0].get("reason", "")
                msg = f"{r.status_code} {reason}: {err.get('message')}"
            except Exception:
                msg = f"{r.status_code}: {r.text[:200]}"
            raise YouTubeError(msg)
        return r.json()

    async def _videos(self):
        data = await self._get("videos", 1, part="snippet,liveStreamingDetails", id=",".join(self.stores))
        return {it["id"]: it for it in data.get("items", [])}

    async def init(self):
        items = await self._videos()
        live = 0
        for vid, store in self.stores.items():
            it = items.get(vid)
            if not it:
                store.set_meta(status="영상을 찾을 수 없음")
                log.warning("%s: 영상을 찾을 수 없습니다", vid)
                continue
            sn, d = it["snippet"], it.get("liveStreamingDetails", {})
            is_live = sn.get("liveBroadcastContent") == "live"
            store.set_meta(title=sn.get("title", ""), channel=sn.get("channelTitle", ""),
                           status="라이브" if is_live else "라이브 아님",
                           start_ts=_ts(d.get("actualStartTime")) or time.time(),
                           chat_enabled=bool(d.get("activeLiveChatId")))
            if is_live:
                live += 1
                if d.get("activeLiveChatId"):
                    self.chat_ids[vid] = d["activeLiveChatId"]
                if "concurrentViewers" in d:
                    store.add_viewers(time.time(), int(d["concurrentViewers"]))
            log.info("%s | %s | %s", store.meta["status"], sn.get("channelTitle"), sn.get("title"))
        if not live:
            raise YouTubeError("지정한 영상 중 라이브 중인 방송이 없습니다.")

    async def viewers_loop(self):
        while any(s.meta["status"] == "라이브" for s in self.stores.values()):
            await asyncio.sleep(self.viewer_poll_sec)
            try:
                items = await self._videos()
            except (YouTubeError, httpx.HTTPError) as e:
                log.warning("시청자 수 조회 실패: %s", e)
                continue
            for vid, store in self.stores.items():
                it = items.get(vid)
                if not it or store.meta["status"] != "라이브":
                    continue
                if it["snippet"].get("liveBroadcastContent") != "live":
                    store.set_meta(status="종료")
                    log.info("방송 종료: %s", store.meta["title"])
                    continue
                d = it.get("liveStreamingDetails", {})
                if "concurrentViewers" in d:
                    store.add_viewers(time.time(), int(d["concurrentViewers"]))

    async def chat_loop(self, vid):
        store, chat_id, token = self.stores[vid], self.chat_ids[vid], None
        while store.meta["status"] == "라이브":
            wait = self.chat_poll_sec
            try:
                params = dict(liveChatId=chat_id, part="snippet,authorDetails", maxResults=2000)
                if token:
                    params["pageToken"] = token
                data = await self._get("liveChat/messages", 5, **params)
                token = data.get("nextPageToken")
                now = time.time()
                for it in data.get("items", []):
                    sn, au = it.get("snippet", {}), it.get("authorDetails", {})
                    if au.get("isChatOwner") or au.get("isChatModerator"):
                        continue  # 방송인·매니저 채팅은 시청자 반응에서 제외
                    store.add_chat(min(_ts(sn.get("publishedAt")) or now, now), au.get("channelId", ""),
                                   sn.get("displayMessage") or "", sn.get("type", "textMessageEvent"))
                wait = max(wait, data.get("pollingIntervalMillis", 0) / 1000)
            except YouTubeError as e:
                store.set_meta(last_error=str(e))
                log.warning("채팅 조회 실패(%s): %s", store.meta["channel"], e)
                if any(k in str(e) for k in ("liveChatEnded", "liveChatNotFound", "forbidden", "liveChatDisabled")):
                    store.set_meta(chat_enabled=False)
                    return
                if "quotaExceeded" in str(e):
                    log.error("오늘 API 할당량을 모두 사용했습니다. 지금까지의 데이터로 리포트를 만드세요.")
                    return
                wait *= 3
            except httpx.HTTPError as e:
                log.warning("네트워크 오류: %s", e)
            await asyncio.sleep(wait)

    async def run(self):
        await asyncio.gather(self.viewers_loop(), *(self.chat_loop(v) for v in self.chat_ids))
