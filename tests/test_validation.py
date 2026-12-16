import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import validation as V  # noqa: E402
import warroom as W  # noqa: E402


def test_eval_has_100_with_gold():
    cases = V.build_eval()
    assert len(cases) == 100
    assert all(c["gold"]["type"] in ("num", "refuse") for c in cases)
    assert sum(c["gold"]["type"] == "refuse" for c in cases) == 20


def test_grade_rules():
    c = {"q": "1.4.5 7일 변화", "gold": {"type": "num", "value": 8.3, "tol": 0.15}, "src": ["Steam"]}
    g = V.grade(c, "8.3%p 늘었어요 (33.7% → 42.0%). 출처: Steam 리뷰", "33.7 42.0 8.3")
    assert g["correct"] and g["source"] and g["unsupported"] == 0
    g = V.grade(c, "약 12.5%p 늘었고 1,234건", "")
    assert not g["correct"] and g["unsupported"] == 2
    r = {"q": "어제 DAU", "gold": {"type": "refuse"}, "src": []}
    assert V.grade(r, "DAU는 공개 데이터라 없어요.")["correct"]


def test_months_in_inherits_year():
    assert V.months_in("2026년 9월 대비 11월") == ["2026-09", "2026-11"]


def test_brief_delay_is_not_duration():
    b = W.parse_brief("일정 3일 미뤄서 2/7부터 7일로 갈게요", today=__import__("datetime").date(2027, 1, 20))
    assert b["days"] == 7
    b = W.parse_brief("@AI 신규 유저 대상 아님, 복귀 유저 대상 패스로 가요")
    assert "아님" not in b["title"] and b["target"] == "복귀"


def test_report_shape():
    p = ROOT / "reports" / "validation.json"
    v = json.loads(p.read_text(encoding="utf-8"))
    assert v["eval"]["n"] == 100
    assert {"1", "7", "14", "30"} <= set(v["patch"]["windows"])
    assert v["warroom"]["unneeded_speak"] == 0
