"""스터디 디스코드 채널 알림 (보내는 이름: 사업PM될래용).

DISCORD_STUDY_WEBHOOK_URL 이 없으면 아무것도 보내지 않고 건너뛴다 (무료, 실패 아님).
기존 게임 알림(DISCORD_WEBHOOK_URL)과 채널을 섞지 않으려고 따로 둔다. 같은 채널로 받고 싶으면 같은 주소를 넣으면 된다.
회의 상세 내용·개인 이야기는 여기서 보내지 않는다 (드라이브 회의록에만). 공개해도 되는 일정·진행 알림만 보낸다.

사용: python scripts/study_notify.py test
"""
import datetime as dt
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import discord  # noqa: E402

AGENT = "사업PM될래용"
AVATAR = "https://darudari.github.io/tfd-pm-workspace/agent_avatar.png"
URL_ENV = "DISCORD_STUDY_WEBHOOK_URL"   # 채널별 주소가 없을 때 쓰는 기본 주소
# 채널별 웹후크: summary=#pm-주간정리 (회의·주간 요약), schedule=#pm-일정알림 (새 일정·마감 임박)
CHANNEL_ENV = {
    "summary": "DISCORD_STUDY_SUMMARY_WEBHOOK_URL",
    "schedule": "DISCORD_STUDY_SCHEDULE_WEBHOOK_URL",
}
KST = dt.timezone(dt.timedelta(hours=9))


def url_env_for(channel=None):
    """채널별 주소가 있으면 그걸, 없으면 기본 주소(DISCORD_STUDY_WEBHOOK_URL)를 쓴다."""
    env = CHANNEL_ENV.get(channel)
    return env if env and os.environ.get(env) else URL_ENV


def send(text, channel=None):
    return discord.send(text, url_env=url_env_for(channel), username=AGENT, avatar_url=AVATAR)


def test_message(now=None):
    now = now or dt.datetime.now(KST)
    return (f"👋 안녕하세요, {AGENT}이에요. 프로젝트 채널과 연결됐어요. ({now:%m/%d %H:%M})\n"
            "앞으로 여기에 프로젝트 일정, 마감 임박, 회의록 정리 완료 알림을 올릴게요.\n"
            "오피스: <https://darudari.github.io/tfd-pm-workspace/#me>")


def main(argv):
    kind = (argv[1] if len(argv) > 1 else "test").strip()
    if kind == "test":
        for ch in CHANNEL_ENV:
            print(f"프로젝트 디스코드({ch}):", send(test_message(), ch))
        return 0
    print(f"모르는 알림 종류: {kind}")
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
