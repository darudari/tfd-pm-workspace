"""여러 스크립트가 같이 쓰는 작은 함수들 (stats.py, make_dashboard.py, rival.py).

표준 라이브러리만 사용한다.
"""

import csv
import datetime as dt
import json
import os
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
CONFIG = ROOT / "config"
KST = dt.timezone(dt.timedelta(hours=9))
MODES = {"void-intercept-battle": "보이드 요격전", "void-erosion-purge-challenge": "침식 정화"}


def read_csv(path):
    """빈 줄은 뺀다. 파일이 없으면 빈 목록."""
    path = Path(path)
    if not path.exists():
        return []
    with path.open(encoding="utf-8-sig", newline="") as f:
        return [r for r in csv.DictReader(f) if any((v or "").strip() for v in r.values())]


def read_json(path, default=None):
    path = Path(path)
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


def kst_day(ts):
    return dt.datetime.fromtimestamp(int(ts), KST).date()


def descendant_names():
    return {d["descendant_id"]: d["descendant_name"] for d in read_json(DATA / "meta" / "ko" / "descendant.json", [])}


def leaderboard_boards(path):
    """하루치 리더보드 파일 -> {(모드, 인원): 상위 파티 목록}. 예전 이름(Squad2)과 새 이름(Squad_2)이 같은 날 둘 다 있으면 새 이름."""
    boards = {}
    for key, v in read_json(path, {}).items():
        mode, kind = key.split("_", 1)
        if not kind.startswith("Squad"):
            continue
        size = kind.replace("Squad", "").lstrip("_")
        if (mode, size) in boards and "Squad_" not in kind:
            continue
        boards[(mode, size)] = v.get("leaderboard", [])
    return boards


def daily_picks():
    """표 이름 -> 날짜 -> {"n": 파티 수, "pick": {계승자: 그 계승자가 들어간 파티 비율(%)}}"""
    names = descendant_names()
    out = defaultdict(dict)
    for path in sorted((DATA / "leaderboard").glob("*.json")):
        for (mode, size), parties in leaderboard_boards(path).items():
            if not parties:
                continue
            c = Counter(i for p in parties for i in {m["descendant_id"] for m in p["member"]})
            out[f"{MODES.get(mode, mode)} {size}인"][path.stem] = {
                "n": len(parties), "pick": {names.get(i, i): round(n * 100 / len(parties), 1) for i, n in c.items()}}
    return out


def claude_enabled():
    """Claude(유료 API)를 써도 되는지. USE_CLAUDE=1 로 직접 켜고 ANTHROPIC_API_KEY 도 있을 때만 True.
    키만 등록돼 있으면 꺼진 그대로다. 다른 용도로 키를 넣었다가 실수로 과금되지 않게 하는 스위치.
    GitHub Actions 에서는 저장소 Settings > Secrets and variables > Actions > Variables 의 USE_CLAUDE 로 켠다."""
    on = os.environ.get("USE_CLAUDE", "").strip().lower() in {"1", "true", "on", "yes"}
    return on and bool(os.environ.get("ANTHROPIC_API_KEY", "").strip())
