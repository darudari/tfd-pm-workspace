"""매주 월요일 아침 9시: 지난주 회의 정리 목록 → #pm-주간정리, 앞으로 2주 일정 → #pm-일정알림.

제미나이를 부르지 않는다 (저장소 파일만 읽어서 무료).
사용: python scripts/meeting_weekly.py
"""
import datetime as dt
import json
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import discord  # noqa: E402
from meeting_notes import (AGENT, HOMEPAGE, KST, SCHEDULE_HOOK, SCHEDULE_JSON, SUMMARY_HOOK,  # noqa: E402
                           meetings_repo, repo_files, sched_line)


def last_week(names, today):
    start = today - dt.timedelta(days=7)
    out = []
    for n in sorted(names):
        try:
            day = dt.date.fromisoformat(n[:10])
        except ValueError:
            continue
        if start <= day < today:
            out.append(n)
    return out


def upcoming(items, today, days=14):
    end = (today + dt.timedelta(days=days)).isoformat()
    return [r for r in items if today.isoformat() <= r["date"] < end]


def main(today=None):
    today = today or dt.datetime.now(KST).date()
    repo, _ = meetings_repo()
    names = last_week(repo_files(), today)
    if names:
        base = f"https://github.com/{repo}/blob/main/meetings/"
        text = "\n".join([f"🗂️ **지난주 라운지 회의 정리 ({len(names)}개)**"] + [f"- {base}{n}" for n in names])
        print("주간정리:", discord.send(text, url_env=SUMMARY_HOOK, username=AGENT))
    items = []
    if os.path.exists(SCHEDULE_JSON):
        with open(SCHEDULE_JSON, encoding="utf-8") as f:
            items = json.load(f).get("items", [])
    rows = upcoming(items, today)
    text = "\n".join([f"📅 **앞으로 2주 일정 ({today:%m/%d} 기준)**"] +
                     ([f"- {sched_line(r)}" for r in rows] or ["- 잡힌 일정 없음"]) + [f"전체 일정: <{HOMEPAGE}>"])
    print("일정알림:", discord.send(text, url_env=SCHEDULE_HOOK, username=AGENT))
    return 0


if __name__ == "__main__":
    sys.exit(main())
