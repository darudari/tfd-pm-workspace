"""실행 진입점: 여러 방송 수집 → 반응 분석 → 실시간 대시보드 + 리포트 저장."""
import argparse
import asyncio
import logging
from contextlib import asynccontextmanager
from pathlib import Path

import uvicorn
from fastapi import FastAPI
from fastapi.responses import FileResponse, JSONResponse

from .analysis import detect_moments
from .config import Settings, parse_video_id
from .report import build
from .store import StreamStore
from .summarize import summarize

log = logging.getLogger("gamereact")
STATIC = Path(__file__).parent / "static"


class App:
    def __init__(self, args, settings):
        self.args, self.s = args, settings
        self.last_report = None
        self.report_lock = asyncio.Lock()
        if args.demo:
            from .demo import DemoClock, DemoCollector
            clock = DemoClock(args.speed)
            self.stores = [StreamStore("DEMOAAAAAAA", clock), StreamStore("DEMOBBBBBBB", clock)]
            self.collector = DemoCollector(self.stores, clock)
            self.chat_poll = None
        else:
            from .youtube import YouTubeCollector
            ids = list(dict.fromkeys(parse_video_id(v) for v in (args.video or settings.videos)))
            if not ids:
                raise SystemExit("분석할 방송을 --video 로 하나 이상 지정하세요.")
            if len(ids) > 5:
                raise SystemExit("무료 할당량을 고려해 한 번에 최대 5개 방송까지 지원합니다.")
            self.stores = [StreamStore(v) for v in ids]
            self.chat_poll = settings.chat_poll_sec(len(ids))
            self.collector = YouTubeCollector(settings.youtube_api_key, self.stores, self.chat_poll,
                                              settings.viewer_poll_sec)

    def snapshot(self, include_current=False):
        out = []
        for st in self.stores:
            tl = st.timeline()
            out.append({"summary": st.summary(), "timeline": tl,
                        "moments": detect_moments(tl, self.s, include_current)})
        return out

    async def make_report(self):
        async with self.report_lock:
            data = self.snapshot(include_current=True)
            text, engine = await asyncio.to_thread(summarize, data, self.s)
            path = build(data, text, engine, self.s)
            self.last_report = str(path / "report.html")
            log.info("리포트 저장: %s", path.resolve())
            return self.last_report

    async def watch_end(self):
        """모든 방송이 끝나거나 --minutes 가 지나면 리포트를 만든다."""
        waited = 0
        while True:
            await asyncio.sleep(5)
            waited += 5
            ended = all(s.meta["status"] != "라이브" for s in self.stores)
            timeout = self.args.minutes and waited >= self.args.minutes * 60
            if ended or timeout:
                log.info("관측 종료(%s). 리포트를 만듭니다.", "방송 종료" if ended else "지정 시간 경과")
                await self.make_report()
                return


def build_app(core: App):
    tasks = []

    @asynccontextmanager
    async def lifespan(app):
        await core.collector.init()
        if core.chat_poll:
            log.info("채팅 조회 간격 %.0f초 (방송 %d개, 하루 %.1f시간 기준 할당량 계산)",
                     core.chat_poll, len(core.stores), core.s.hours)
        tasks.extend([asyncio.create_task(core.collector.run()), asyncio.create_task(core.watch_end())])
        yield
        for t in tasks:
            t.cancel()
        if not core.last_report and any(s.totals["chats"] for s in core.stores):
            log.info("종료 전에 리포트를 저장합니다…")
            await core.make_report()

    app = FastAPI(lifespan=lifespan)

    @app.get("/")
    def dashboard():
        return FileResponse(STATIC / "dashboard.html")

    @app.get("/api/state")
    def state():
        data = core.snapshot()
        for d in data:
            d["timeline"] = [{k: r[k] for k in ("minute", "chats", "viewers", "pos_ratio", "neg_ratio")} for r in d["timeline"][-60:]]
            d["moments"] = d["moments"][-8:][::-1]
        return JSONResponse({"streams": data, "units_used": core.collector.units_used,
                             "chat_poll_sec": core.chat_poll, "summarizer": core.s.summarizer,
                             "last_report": core.last_report})

    @app.post("/api/report")
    async def report():
        return {"path": await core.make_report()}

    @app.get("/report")
    def last_report():
        if not core.last_report:
            return JSONResponse({"error": "아직 리포트가 없습니다"}, status_code=404)
        return FileResponse(core.last_report)

    return app


def main():
    p = argparse.ArgumentParser(description="유튜브 게임 라이브 방송 반응 분석")
    p.add_argument("--video", action="append", help="라이브 방송 주소 또는 ID (여러 번 지정 가능, 최대 5개)")
    p.add_argument("--hours", type=float, help="오늘 분석할 총 시간. 무료 할당량에 맞춰 조회 간격을 정합니다 (기본 3)")
    p.add_argument("--minutes", type=float, help="이 시간(분)만 관측하고 리포트를 저장")
    p.add_argument("--summarizer", choices=["none", "ollama", "claude"], help="리포트 요약 엔진 (기본 none=무료 규칙 기반)")
    p.add_argument("--demo", action="store_true", help="API 없이 가상 방송 2개로 실행")
    p.add_argument("--speed", type=float, default=10.0, help="데모 빨리 감기 배속")
    p.add_argument("--port", type=int, default=8765)
    args = p.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s", datefmt="%H:%M:%S")
    logging.getLogger("httpx").setLevel(logging.WARNING)  # 요청 URL에 API 키가 들어 있어 로그에 남지 않게
    s = Settings()
    if args.hours:
        s.hours = args.hours
    if args.summarizer:
        s.summarizer = args.summarizer
    core = App(args, s)
    log.info("대시보드: http://localhost:%d  (Ctrl+C 로 멈추면 리포트가 저장됩니다)", args.port)
    uvicorn.run(build_app(core), host="127.0.0.1", port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
