"""사업 지표 도구·MCP 서버 테스트.  실행: python -m pytest tests -q"""
import asyncio
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import pm_tools as T  # noqa: E402


@pytest.mark.parametrize("name", [t["name"] for t in T.TOOLS])
def test_every_tool_runs_and_cites_source(name):
    out = T.call(name, {})
    assert "error" not in out, out
    assert out["source"]
    json.dumps(out, ensure_ascii=False)  # 직렬화 가능


def test_schemas_are_valid_and_match_functions():
    import inspect
    for t in T.api_tools():
        s = t["input_schema"]
        assert s["type"] == "object" and s["additionalProperties"] is False
        params = set(inspect.signature(T.BY_NAME[t["name"]]["fn"]).parameters)
        assert set(s["properties"]) == params, t["name"]


@pytest.mark.parametrize("name,args,msg", [
    ("ccu_monthly", {"game": "Fortnite"}, "game은"),
    ("ccu_monthly", {"since": "26-10"}, "YYYY-MM"),
    ("rival_compare", {"start": "2026-11", "end": "2026-02"}, "앞이어야"),
    ("update_reaction", {"version": "9.9.9"}, "없어요"),
    ("update_reaction", {"version": "abc"}, "형식"),
    ("season_effect", {"x": 1}, "모르는 입력"),
    ("nope", {}, "없는 도구"),
])
def test_bad_input_returns_readable_error(name, args, msg):
    out = T.call(name, args)
    assert msg in out["error"]


def test_known_numbers():
    se = T.season_effect()
    assert se["index"]["시즌 4 (1.4.0)"]["2026-10"] == 83  # 달력 기준 지수
    k = se["keep_2m"]  # 시작월 기준 2개월 뒤 유지율 (시즌 4는 8/20 시작 → 시작월 9월 → 11월)
    assert (k["시즌 4 (1.4.0)"]["month"], k["시즌 4 (1.4.0)"]["pct"]) == ("2026-11", 80)
    assert (k["시즌 3 (1.3.0)"]["month"], k["시즌 3 (1.3.0)"]["pct"]) == ("2025-10", 79)
    assert T.season_anchor("2026-08-20") == "2026-09" and T.season_anchor("2025-08-07") == "2025-08"
    tfd = next(r for r in T.rival_compare()["rows"] if r["game"] == "TFD")
    assert tfd["change_pct"] == -49
    assert T.paid_item_impact()["median_change_pct_by_kind"]["패스"] == 29


def test_patch_risk_shape():
    d = T.patch_risk()
    assert d["latest"]["level"] in {"높음", "주의", "낮음"}
    assert "rows" not in d["backtest"]


def test_mcp_stdio_roundtrip():
    """실제로 서버 프로세스를 띄워 Claude 클라이언트처럼 붙어 본다."""
    pytest.importorskip("mcp")
    from mcp import ClientSession, StdioServerParameters
    from mcp.client.stdio import stdio_client

    async def go():
        p = StdioServerParameters(command=sys.executable, args=[str(ROOT / "scripts" / "mcp_server.py")])
        async with stdio_client(p) as (r, w), ClientSession(r, w) as s:
            await s.initialize()
            tools = {t.name: t for t in (await s.list_tools()).tools}
            assert len(tools) == 19 and all(t.annotations.read_only_hint for t in tools.values())
            ok = await s.call_tool("patch_risk", {})
            assert not ok.is_error and "latest" in ok.content[0].text
            bad = await s.call_tool("update_reaction", {"version": "9.9.9"})
            assert bad.is_error and "없어요" in bad.content[0].text
            assert len((await s.list_prompts()).prompts) == 4
            plan = await s.call_tool("plan_question", {"question": "지난달 매출액 얼마야?"})
            assert not plan.is_error and "refuse" in plan.content[0].text
    asyncio.run(go())
