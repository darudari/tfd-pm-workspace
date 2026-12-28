"""주간 판매 순위: 나라별 요청과, 두 나라 순위표가 똑같을 때 저장하지 않는지 (네트워크 없음)."""
import csv
import io
import json
import sys
import urllib.parse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import topsellers as T  # noqa: E402


def test_country_code_is_sent_at_top_level(monkeypatch):
    urls = []
    monkeypatch.setattr(T.urllib.request, "urlopen", lambda req, timeout: urls.append(req.full_url) or io.BytesIO(b'{"response": {}}'))
    T.fetch("KR")
    q = json.loads(urllib.parse.parse_qs(urllib.parse.urlparse(urls[0]).query)["input_json"][0])
    assert q["country_code"] == "KR"


def rows(monkeypatch, tmp_path, by_country):
    monkeypatch.setattr(T, "ROOT", tmp_path)
    monkeypatch.setattr(T, "OUT", tmp_path / "t.csv")
    monkeypatch.setattr(T, "games", lambda: {"2074920": "TFD"})
    monkeypatch.setattr(T, "fetch", lambda c: {"start_date": 1797292800, "ranks": [{"appid": a, "rank": i} for i, a in enumerate(by_country[c], 1)]})
    T.main()
    return list(csv.DictReader(T.OUT.open(encoding="utf-8"))) if T.OUT.exists() else []


def test_same_list_for_two_countries_is_not_saved(monkeypatch, tmp_path):
    assert rows(monkeypatch, tmp_path, {"US": [1, 2], "KR": [1, 2]}) == []


def test_each_country_keeps_its_own_rank(monkeypatch, tmp_path):
    out = rows(monkeypatch, tmp_path, {"US": [1, 2], "KR": [2, 2074920]})
    assert [(r["country"], r["rank"]) for r in out] == [("US", ""), ("KR", "2")]
