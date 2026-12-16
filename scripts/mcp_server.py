"""TFD 사업 지표 MCP 서버: Claude(데스크톱·Claude Code)에 꽂으면 사업 지표를 바로 질문할 수 있다.

  "이번 패치 위험해?"  "이번 시즌 패스가 동접에 영향 줬어?"
  -> Claude가 아래 도구로 데이터를 조회하고 출처(source)와 함께 답한다.

설치·등록은 docs/mcp/README.md. 도구 본체는 scripts/pm_tools.py(Slack 에이전트와 공유).
- 넥슨 AI 서치와 같은 구조: plan_question(오케스트레이터)이 질문을 전문 에이전트·도구·기간으로 나누고 가드레일을 건다.
  데이터의 뜻·주의점은 시맨틱 사전(config/semantic.json, 리소스 tfd://semantic)에서 읽는다.
- 도구 19개(작전방·기획 도우미 4개, 오케스트레이터·시맨틱 사전 포함), 모두 읽기 전용(readOnlyHint). 저장소의 CSV·JSON만 읽고 밖으로 보내지 않는다.
- 입력은 스키마(enum·YYYY-MM 패턴)로 검증하고, 잘못되면 고칠 방법을 담은 오류(is_error)를 돌려준다.
- 프롬프트 3개(weekly_brief, patch_check, war_room): Claude 메뉴에서 바로 고르는 질문 틀.
- 리소스 2개(tfd://glossary 지표 정의, tfd://semantic 시맨틱 사전).
실행:  python scripts/mcp_server.py   (stdio)   ·   점검:  python scripts/mcp_server.py --check
"""

import json
import sys
from pathlib import Path
from typing import Annotated, Literal

from pydantic import Field

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import pm_tools as T  # noqa: E402

from mcp.server.mcpserver import MCPServer  # noqa: E402
from mcp.server.mcpserver.exceptions import ToolError  # noqa: E402
from mcp.types import ToolAnnotations  # noqa: E402

RO = ToolAnnotations(readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False)
Month = Annotated[str, Field(pattern=T.MONTH.pattern, description="YYYY-MM")]
Game = Literal["TFD", "Destiny 2", "Warframe", "The Division 2", "Borderlands 4", "Once Human"]

mcp = MCPServer("tfd-pm", instructions=(
    "퍼스트 디센던트(TFD) 사업 지표. TFD 담당 10년차 사업 분석가처럼 답한다. "
    "질문을 받으면 먼저 plan_question으로 분석 계획(전문 에이전트·도구·기간·주의점)을 받고, refuse가 있으면 그 문구로 답하고 멈춘다. "
    "계획의 도구만 불러 도구 결과의 숫자만 쓰고 source를 출처로 밝힌다. 지표 뜻이 헷갈리면 semantic_lookup. "
    "답 형식: 분석 결과 → 핵심 인사이트 → 추가 분석 제안. 동접(CCU)이 핵심 지표이고 매출은 대리 지표로만 본다. "
    "월 단위 상관이지 인과가 아니라는 점을 필요하면 밝힌다. 한국어로 짧게 답한다."))


def _run(name, **kw):
    out = T.call(name, kw)
    if "error" in out:
        raise ToolError(out["error"])
    return out


def _desc(name):
    return T.BY_NAME[name]["description"]


@mcp.tool(title="월 동접", description=_desc("ccu_monthly"), annotations=RO)
def ccu_monthly(game: Game = "TFD", since: Month = "2025-01") -> dict:
    return _run("ccu_monthly", game=game, since=since)


@mcp.tool(title="시즌 효과", description=_desc("season_effect"), annotations=RO)
def season_effect() -> dict:
    return _run("season_effect")


@mcp.tool(title="유료 상품 영향", description=_desc("paid_item_impact"), annotations=RO)
def paid_item_impact(since: Month = "2024-12") -> dict:
    return _run("paid_item_impact", since=since)


@mcp.tool(title="경쟁작 비교", description=_desc("rival_compare"), annotations=RO)
def rival_compare(start: Month = "2026-02", end: Month = "2026-11") -> dict:
    return _run("rival_compare", start=start, end=end)


@mcp.tool(title="업데이트 반응", description=_desc("update_reaction"), annotations=RO)
def update_reaction(version: Annotated[str, Field(pattern=r"^(\d+\.\d+\.\d+)?$", description="예: 1.4.5, 비우면 최근 8개")] = "") -> dict:
    return _run("update_reaction", version=version)


@mcp.tool(title="패치 리스크", description=_desc("patch_risk"), annotations=RO)
def patch_risk() -> dict:
    return _run("patch_risk")


@mcp.tool(title="주간 리포트", description=_desc("weekly_report"), annotations=RO)
def weekly_report() -> dict:
    return _run("weekly_report")


@mcp.tool(title="매출 대리 지표", description=_desc("revenue_signals"), annotations=RO)
def revenue_signals() -> dict:
    return _run("revenue_signals")


Day = Annotated[str, Field(pattern=r"^(\d{4}-\d{2}-\d{2})?$", description="YYYY-MM-DD, 비우면 기본값")]


@mcp.tool(title="오케스트레이터 · 분석 계획", description=_desc("plan_question"), annotations=RO)
def plan_question(question: Annotated[str, Field(min_length=1, max_length=300)] = "이번 패치 위험해?") -> dict:
    return _run("plan_question", question=question)


@mcp.tool(title="시맨틱 사전", description=_desc("semantic_lookup"), annotations=RO)
def semantic_lookup(topic: Annotated[str, Field(max_length=50)] = "") -> dict:
    return _run("semantic_lookup", topic=topic)


@mcp.tool(title="일별 동접", description=_desc("ccu_daily"), annotations=RO)
def ccu_daily(start: Day = "", end: Day = "") -> dict:
    return _run("ccu_daily", start=start, end=end)


@mcp.tool(title="경쟁작 업데이트", description=_desc("rival_updates"), annotations=RO)
def rival_updates(days: Annotated[int, Field(ge=1, le=90)] = 14, until: Day = "") -> dict:
    return _run("rival_updates", days=days, until=until)


@mcp.tool(title="업데이트 시점 추천", description=_desc("update_timing"), annotations=RO)
def update_timing(start: Day = "", weeks: Annotated[int, Field(ge=1, le=12)] = 6) -> dict:
    return _run("update_timing", start=start, weeks=weeks)


Brief = Annotated[str, Field(min_length=1, max_length=500, description="이벤트 기획 한 줄 (예: 설 연휴 복귀 유저 패키지 9,900원 2/4부터 7일)")]


@mcp.tool(title="작전방 · 비슷한 이벤트", description=_desc("similar_events"), annotations=RO)
def similar_events(brief: Brief = "설 연휴 복귀 유저 패키지") -> dict:
    return _run("similar_events", brief=brief)


@mcp.tool(title="기획 · 예상 효과 범위", description=_desc("expected_effect"), annotations=RO)
def expected_effect(brief: Brief = "설 연휴 복귀 유저 패스") -> dict:
    return _run("expected_effect", brief=brief)


@mcp.tool(title="기획 · QA 체크리스트", description=_desc("qa_checklist"), annotations=RO)
def qa_checklist(brief: Brief = "설 연휴 복귀 유저 패스 9,900원 2/4부터 7일") -> dict:
    return _run("qa_checklist", brief=brief)


@mcp.tool(title="추정 매출 범위 (가정)", description=_desc("revenue_estimate"), annotations=RO)
def revenue_estimate(months: Annotated[int, Field(ge=1, le=24)] = 12) -> dict:
    return _run("revenue_estimate", months=months)


@mcp.tool(title="과금 반응 (매출 대리)", description=_desc("monetization_voice"), annotations=RO)
def monetization_voice() -> dict:
    return _run("monetization_voice")


@mcp.tool(title="작전방 · 출시 전 점검", description=_desc("event_check"), annotations=RO)
def event_check(brief: Brief = "설 연휴 복귀 유저 패키지") -> dict:
    return _run("event_check", brief=brief)


@mcp.prompt(title="라이브 이벤트 작전방")
def war_room(brief: str = "설 연휴 복귀 유저 패키지") -> str:
    """이벤트 기획 한 줄로 되묻기 → 사례 → 점검 → 부서별 공유본까지."""
    return (f"이벤트 기획: {brief}\n"
            "similar_events와 event_check 도구를 불러 라이브 이벤트 작전방 팀원처럼 답해 줘. 순서: "
            "1) 빠진 정보 질문(있으면 이것만 먼저) 2) 비슷한 과거 이벤트 3건과 이번 기획에 바꿀 점 한 줄 "
            "3) 출시/조건부/보류 의견과 이유 4) 부서별 공유본. 가격 변경·외부 공지는 사람 승인이 필요하다고 표시하고, "
            "도구 결과에 없는 숫자는 쓰지 마.")


@mcp.prompt(title="이번 주 사업 브리핑")
def weekly_brief() -> str:
    """주간 리포트·패치 리스크·경쟁작을 묶어 사업PM 브리핑을 만든다."""
    return ("weekly_report, patch_risk, rival_compare 도구를 불러서 이번 주 TFD 사업 브리핑을 써 줘. "
            "형식: 한 줄 판단 / 핵심 숫자 3개 / 이번 주 할 일 2개. 숫자마다 출처 파일을 괄호로.")


@mcp.prompt(title="패치 출시 전 점검")
def patch_check(version: str = "") -> str:
    """다음 패치가 위험한지, 이유와 과거 사례로 점검한다."""
    v = f" {version}" if version else ""
    return (f"patch_risk와 update_reaction 도구로 다음 패치{v}의 위험도를 점검해 줘. "
            "등급, 이유(과거 영향 %p와 횟수), 비슷했던 과거 패치, 출시 전에 할 일을 짧게.")


@mcp.resource("tfd://glossary", title="지표 정의", mime_type="text/markdown")
def glossary() -> str:
    """대시보드·도구에 쓰는 지표 정의."""
    return ("- 동접(CCU): Steam 동시접속자. 월 평균은 외부 집계(steambase ≤2026-01, tracker.gg 2026-02~)\n"
            "- 시즌 지수: 시즌 시작 전월 동접 = 100\n"
            "- 7일 비추천 변화: 업데이트 직전 14일 대비 직후 7일 Steam 비추천 비율 차이(%p). 동접 이탈의 선행지표\n"
            "- 패치 리스크: AI가 패치노트에서 뽑은 변경 유형을 과거 23개 패치의 7일 비추천 변화와 비교한 등급\n"
            "- 매출: TFD 단독 매출 비공개 → 유료 상품 출시 달 동접 변화, Steam 판매 순위, 넥슨 IR 언급으로 대신 봄\n")


@mcp.resource("tfd://semantic", title="시맨틱 사전", mime_type="application/json")
def semantic_dict() -> str:
    """AI가 읽는 데이터 사전: 데이터별 뜻·단위·측정 방식·주의점, 규칙, 가드레일, 전문 에이전트."""
    return (ROOT / "config" / "semantic.json").read_text(encoding="utf-8")


@mcp.prompt(title="AI 서치식 질문")
def ask(question: str = "다음 업데이트 언제가 좋을까?") -> str:
    """오케스트레이터 계획 → 전문 에이전트 도구 → 3단 답."""
    return (f"질문: {question}\n먼저 plan_question으로 계획을 받고, 계획의 단계와 도구대로 조회해 "
            "분석 결과 → 핵심 인사이트 → 추가 분석 제안 순서로 답해 줘. refuse가 있으면 그 문구만.")


def check():
    """등록 전 점검: 도구·프롬프트 목록과 각 도구 실제 호출 결과 요약."""
    import asyncio

    async def go():
        tools = await mcp.list_tools()
        print(f"도구 {len(tools)}개")
        for t in tools:
            r = T.call(t.name, {})
            ok = "오류: " + r["error"] if "error" in r else "OK · " + r.get("source", "")
            print(f"  {t.name:18} {ok}")
        print(f"프롬프트 {len(await mcp.list_prompts())}개 · 리소스 {len(await mcp.list_resources())}개")
    asyncio.run(go())


if __name__ == "__main__":
    if "--check" in sys.argv:
        check()
    else:
        mcp.run()
