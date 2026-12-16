"""분석 리포트 저장: report.html (그래프 포함), report.md, timeline.csv, data.json. 닉네임은 들어가지 않는다."""
import csv
import html
import json
import time
from pathlib import Path

from .analysis import fmt_minute, vod_link

COLORS = ["#3b82f6", "#f97316", "#10b981", "#a855f7", "#ef4444"]


def _svg_line(series_list, height=160, width=760, label=""):
    pts_all = [(x, y) for s in series_list for x, y in s["points"] if y is not None]
    if len(pts_all) < 2:
        return "<p class=mute>데이터 부족</p>"
    x0, x1 = min(p[0] for p in pts_all), max(p[0] for p in pts_all)
    y1 = max(p[1] for p in pts_all) * 1.1 or 1
    sx = lambda x: 40 + (x - x0) / ((x1 - x0) or 1) * (width - 50)
    sy = lambda y: height - 20 - y / y1 * (height - 30)
    out = [f'<svg viewBox="0 0 {width} {height}" class=chart role=img aria-label="{html.escape(label)}">',
           f'<line x1=40 y1={height-20} x2={width-10} y2={height-20} stroke="#ccc"/>',
           f'<text x=4 y=14 class=ax>{int(y1)}</text><text x=4 y={height-22} class=ax>0</text>',
           f'<text x=40 y={height-4} class=ax>{fmt_minute(x0)}</text>',
           f'<text x={width-10} y={height-4} class=ax text-anchor=end>{fmt_minute(x1)}</text>']
    for s in series_list:
        pts = " ".join(f"{sx(x):.1f},{sy(y):.1f}" for x, y in s["points"] if y is not None)
        out.append(f'<polyline points="{pts}" fill=none stroke="{s["color"]}" stroke-width=2/>')
        for m in s.get("marks", []):
            out.append(f'<line x1={sx(m):.1f} x2={sx(m):.1f} y1=8 y2={height-20} stroke="{s["color"]}" '
                       f'stroke-dasharray="3 3" opacity=.5/>')
    out.append("</svg>")
    return "".join(out)


def build(streams, summary_text, engine, settings, out_root=None):
    stamp = time.strftime("%Y%m%d-%H%M%S")
    out = Path(out_root or settings.report_dir) / stamp
    out.mkdir(parents=True, exist_ok=True)

    # ---- CSV ----
    with (out / "timeline.csv").open("w", newline="", encoding="utf-8-sig") as fp:
        w = csv.writer(fp)
        w.writerow(["video_id", "title", "minute", "viewers", "chats", "unique_chatters", "pos_ratio", "neg_ratio",
                    "hype_ratio", "question_ratio", "top_words", "categories"])
        for st in streams:
            for r in st["timeline"]:
                w.writerow([st["summary"]["video_id"], st["summary"]["title"], r["minute"], r["viewers"], r["chats"],
                            r["unique_chatters"], r["pos_ratio"], r["neg_ratio"], r["hype_ratio"], r["question_ratio"],
                            " ".join(r["top_words"]), json.dumps(r["categories"], ensure_ascii=False)])

    # ---- JSON (예시 채팅 포함, 닉네임 없음) ----
    (out / "data.json").write_text(json.dumps({"generated": stamp, "summary_engine": engine, "summary": summary_text,
                                               "streams": streams}, ensure_ascii=False, indent=1), encoding="utf-8")

    # ---- Markdown ----
    md = [f"# 게임 라이브 방송 반응 리포트 ({time.strftime('%Y-%m-%d %H:%M')})", "",
          f"요약 엔진: {engine}", "", "## 요약", "", summary_text, "", "## 방송 비교", "",
          "| 방송 | 채널 | 관측 | 평균/최고 시청자 | 채팅 | 긍정 | 부정 | 환호 | 질문 |", "|---|---|---|---|---|---|---|---|---|"]
    for st in streams:
        s = st["summary"]
        md.append(f"| {s['title']} | {s['channel']} | {s['minutes_observed']}분 | {s['avg_viewers']}/{s['peak_viewers']} | "
                  f"{s['total_chats']} | {s['pos_ratio']:.0%} | {s['neg_ratio']:.0%} | {s['hype_ratio']:.0%} | {s['question_ratio']:.0%} |")
    for st in streams:
        s = st["summary"]
        md += ["", f"## {s['title']}", "", f"- 영상: https://youtu.be/{s['video_id']}",
               f"- 게임 평가 항목 언급: " + (", ".join(f"{c} {n}" for c, n in s["categories"]) or "없음"),
               f"- 자주 나온 단어: " + ", ".join(f"{w}({n})" for w, n in s["top_words"]), "", "### 주요 순간", ""]
        for m in st["moments"]:
            md.append(f"- **{m['label']} {m['kind']}** {m['detail']} · 키워드: {', '.join(m['keywords'][:5])} · "
                      f"[다시보기]({vod_link(s['video_id'], m['start'])})")
            for smp in m["samples"][:3]:
                md.append(f"  - “{smp}”")
        if not st["moments"]:
            md.append("- 감지된 순간 없음")
    (out / "report.md").write_text("\n".join(md), encoding="utf-8")

    # ---- HTML ----
    e = html.escape
    cards = []
    for i, st in enumerate(streams):
        s, c = st["summary"], COLORS[i % len(COLORS)]
        chat_pts = [(r["minute"], r["chats"]) for r in st["timeline"]]
        view_pts = [(r["minute"], r["viewers"]) for r in st["timeline"]]
        marks = [m["start"] for m in st["moments"] if m["kind"] == "채팅 급증"]
        maxcat = max([n for _, n in s["categories"]] or [1])
        cats = "".join(f'<div class=bar><span>{e(cname)}</span><i style="width:{n / maxcat * 100:.0f}%;background:{c}"></i><b>{n}</b></div>'
                       for cname, n in s["categories"]) or "<p class=mute>언급 없음</p>"
        moms = "".join(
            f'<li><b>{e(m["label"])} {e(m["kind"])}</b> {e(m["detail"])}<br><span class=mute>키워드: {e(", ".join(m["keywords"][:5]))}</span>'
            f' · <a href="{vod_link(s["video_id"], m["start"])}" target=_blank>다시보기</a>'
            + "".join(f'<div class=q>“{e(x)}”</div>' for x in m["samples"][:3]) + "</li>"
            for m in st["moments"]) or "<li class=mute>감지된 순간 없음</li>"
        cards.append(f"""<section class=card><h2 style="border-color:{c}">{e(s['title'])}</h2>
<p class=mute>{e(s['channel'])} · 관측 {s['minutes_observed']}분 · 평균 시청자 {s['avg_viewers']} · 최고 {s['peak_viewers']} · 채팅 {s['total_chats']}개 · 채팅 참여자 {s['unique_chatters']}명</p>
<h3>분당 채팅 (점선: 채팅 급증)</h3>{_svg_line([{'points': chat_pts, 'color': c, 'marks': marks}], label='분당 채팅')}
<h3>동시 시청자</h3>{_svg_line([{'points': view_pts, 'color': c}], height=120, label='동시 시청자')}
<div class=two><div><h3>게임 평가 항목 언급</h3>{cats}</div>
<div><h3>자주 나온 단어</h3><p>{' '.join(f'<span class=chip>{e(w)} {n}</span>' for w, n in s['top_words'])}</p></div></div>
<h3>주요 순간</h3><ul class=moments>{moms}</ul></section>""")
    rows = "".join(
        f"<tr><td><i class=dot style='background:{COLORS[i % len(COLORS)]}'></i>{e(st['summary']['title'])}</td>"
        f"<td>{st['summary']['avg_viewers']}</td><td>{st['summary']['total_chats']}</td>"
        f"<td>{st['summary']['pos_ratio']:.0%}</td><td>{st['summary']['neg_ratio']:.0%}</td>"
        f"<td>{st['summary']['hype_ratio']:.0%}</td><td>{len(st['moments'])}</td></tr>" for i, st in enumerate(streams))
    page = f"""<!DOCTYPE html><html lang=ko><head><meta charset=utf-8><title>게임 방송 반응 리포트</title>
<style>body{{font:15px/1.6 -apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;max-width:860px;margin:32px auto;padding:0 16px;color:#1f2328}}
h1{{font-size:24px}}h2{{font-size:19px;border-left:5px solid;padding-left:10px}}h3{{font-size:14px;color:#57606a;margin:18px 0 6px}}
.card{{border:1px solid #d0d7de;border-radius:10px;padding:18px;margin:20px 0}}.mute{{color:#6e7781;font-size:13px}}
.chart{{width:100%;height:auto}}.ax{{font-size:11px;fill:#6e7781}}table{{border-collapse:collapse;width:100%}}
td,th{{border-bottom:1px solid #eaeef2;padding:6px;text-align:right}}td:first-child,th:first-child{{text-align:left}}
.dot{{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px}}
.bar{{display:grid;grid-template-columns:90px 1fr 36px;align-items:center;gap:8px;font-size:13px}}.bar i{{height:10px;border-radius:3px;display:block}}
.two{{display:grid;grid-template-columns:1fr 1fr;gap:20px}}.chip{{display:inline-block;background:#f3f4f6;border-radius:99px;padding:1px 9px;margin:2px;font-size:13px}}
.moments li{{margin:10px 0}}.q{{font-size:13px;color:#57606a;margin-left:8px}}.summary{{white-space:pre-wrap;background:#f6f8fa;border-radius:8px;padding:14px}}</style></head>
<body><h1>게임 라이브 방송 반응 리포트</h1><p class=mute>{time.strftime('%Y-%m-%d %H:%M')} 생성 · 요약 엔진: {e(engine)} · 닉네임은 저장하지 않았습니다</p>
<h3>요약</h3><div class=summary>{e(summary_text)}</div>
<h3>방송 비교</h3><table><tr><th>방송</th><th>평균 시청자</th><th>채팅</th><th>긍정</th><th>부정</th><th>환호</th><th>주요 순간</th></tr>{rows}</table>
{''.join(cards)}</body></html>"""
    (out / "report.html").write_text(page, encoding="utf-8")
    return out
