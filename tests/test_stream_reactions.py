"""유튜브 반응 화면: 지난 방송도 남고, 데모와 중복은 빠진다."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import make_dashboard  # noqa: E402


def _stream(vid, title, chats):
    keys = ("channel", "minutes_observed", "unique_chatters", "avg_viewers", "peak_viewers",
            "pos_ratio", "neg_ratio", "hype_ratio", "question_ratio")
    return {"summary": {**{k: 0 for k in keys}, "video_id": vid, "title": title, "total_chats": chats,
                        "categories": [], "top_words": []}, "timeline": [], "moments": []}


def test_past_streams_kept(tmp_path, monkeypatch):
    for name, streams in {
        "20261201-100000": [_stream("demoA", "[데모] 예시", 1)],
        "20261202-100000": [_stream("a", "A", 1), _stream("b", "B", 2)],
        "20261203-100000": [_stream("a", "A", 9)],
    }.items():
        d = tmp_path / "game-reaction-analyzer" / "reports" / name
        d.mkdir(parents=True)
        (d / "data.json").write_text(json.dumps({"generated": name, "streams": streams}), encoding="utf-8")
    monkeypatch.setattr(make_dashboard, "ROOT", tmp_path)
    out = make_dashboard.stream_reactions()
    assert [(s["video_id"], s["chats"], s["date"]) for s in out["streams"]] == [("a", 9, "2026-12-03"), ("b", 2, "2026-12-02")]
