"""환경 변수 기반 설정."""
import os
import re
from dataclasses import dataclass, field

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass


def parse_video_id(value: str) -> str:
    """유튜브 주소(watch, live, youtu.be) 또는 영상 ID에서 11자리 ID를 뽑는다."""
    value = (value or "").strip()
    m = re.search(r"(?:v=|/live/|youtu\.be/|/shorts/)([A-Za-z0-9_-]{11})", value)
    if m:
        return m.group(1)
    if re.fullmatch(r"[A-Za-z0-9_-]{11}", value):
        return value
    raise ValueError(f"유튜브 영상 ID를 찾을 수 없습니다: {value!r}")


def _env(name, default):
    return os.getenv(name) or default


@dataclass
class Settings:
    youtube_api_key: str = _env("YOUTUBE_API_KEY", "")
    videos: list = field(default_factory=lambda: [v for v in re.split(r"[,\s]+", _env("YOUTUBE_VIDEOS", "")) if v])
    hours: float = float(_env("PLANNED_HOURS", "3"))          # 하루에 분석할 총 시간 (할당량 계산용)
    daily_quota: int = int(_env("DAILY_QUOTA", "9000"))       # 기본 10,000 유닛 중 여유분을 남긴 값
    viewer_poll_sec: float = float(_env("VIEWER_POLL_SEC", "30"))
    min_chat_poll_sec: float = float(_env("MIN_CHAT_POLL_SEC", "8"))
    # 요약 엔진: none(무료, 규칙 기반) | ollama(무료, 내 PC) | claude(유료)
    summarizer: str = _env("SUMMARIZER", "none")
    ollama_url: str = _env("OLLAMA_URL", "http://localhost:11434")
    ollama_model: str = _env("OLLAMA_MODEL", "qwen3:8b")
    anthropic_api_key: str = _env("ANTHROPIC_API_KEY", "")
    claude_model: str = _env("CLAUDE_MODEL", "claude-opus-5-5")
    # Claude(유료) 스위치: SUMMARIZER=claude 라도 USE_CLAUDE=1 이 아니면 쓰지 않는다
    use_claude: bool = _env("USE_CLAUDE", "0").strip().lower() in {"1", "true", "on", "yes"}
    # 순간 탐지 임계값
    spike_ratio: float = float(_env("SPIKE_RATIO", "2.0"))     # 분당 채팅이 최근 중앙값의 몇 배면 급증
    spike_min_chats: int = int(_env("SPIKE_MIN_CHATS", "10"))
    viewer_jump_pct: float = float(_env("VIEWER_JUMP_PCT", "8"))
    negative_ratio: float = float(_env("NEGATIVE_RATIO", "0.3"))
    report_dir: str = _env("REPORT_DIR", "reports")

    def chat_poll_sec(self, n_streams: int) -> float:
        """하루 할당량 안에서 planned hours 동안 버티도록 채팅 조회 간격을 계산한다.

        채팅 조회(liveChatMessages.list) = 5 유닛/회/방송,
        시청자 조회(videos.list, 여러 방송을 한 번에) = 1 유닛/회.
        """
        viewer_units_per_hr = 3600 / self.viewer_poll_sec
        chat_units_per_hr = self.daily_quota / self.hours - viewer_units_per_hr
        if chat_units_per_hr <= 0:
            raise ValueError("계획한 시간이 너무 길어 할당량 안에 들어가지 않습니다.")
        polls_per_hr_per_stream = chat_units_per_hr / (5 * max(1, n_streams))
        return max(self.min_chat_poll_sec, 3600 / polls_per_hr_per_stream)
