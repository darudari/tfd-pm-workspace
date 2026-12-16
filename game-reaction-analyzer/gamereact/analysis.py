"""타임라인에서 '반응이 크게 움직인 순간'을 찾는다."""
import statistics


def fmt_minute(i):
    return f"{i // 60}:{i % 60:02d}" if i >= 60 else f"{i}분"


def vod_link(video_id, minute):
    return f"https://youtu.be/{video_id}?t={max(0, minute * 60 - 30)}"


def detect_moments(rows, s, include_current=False):
    """rows: StreamStore.timeline(). 마지막 행은 진행 중인 분이라 기본으로 제외."""
    done = rows if include_current else rows[:-1]
    moments = []
    for k, r in enumerate(done):
        prev = [x["chats"] for x in done[max(0, k - 10):k]]
        base = statistics.median(prev) if len(prev) >= 3 else None
        kinds = []
        if base is not None and r["chats"] >= s.spike_min_chats and r["chats"] >= s.spike_ratio * max(base, 1):
            tone = "환호" if r["hype_ratio"] >= r["neg_ratio"] * 1.5 and r["hype_ratio"] >= 0.2 else \
                   "부정" if r["neg_ratio"] >= 0.2 else "질문" if r["question_ratio"] >= 0.3 else "일반"
            kinds.append(("채팅 급증", f"분당 {r['chats']}개 (평소 {base:g}개의 {r['chats'] / max(base, 1):.1f}배), 성격: {tone}"))
        if base is not None and base >= 3 and r["chats"] <= 0.3 * base and k >= 3:
            kinds.append(("채팅 급감", f"분당 {r['chats']}개 (평소 {base:g}개)"))
        if r["chats"] >= 8 and r["neg_ratio"] >= s.negative_ratio:
            kinds.append(("부정 반응 집중", f"부정 {int(r['neg_ratio'] * 100)}% / 채팅 {r['chats']}개"))
        if k >= 2 and r["viewers"] and done[k - 2]["viewers"]:
            v0 = done[k - 2]["viewers"]
            pct = (r["viewers"] - v0) / v0 * 100
            if pct >= s.viewer_jump_pct:
                kinds.append(("시청자 급증", f"{v0}→{r['viewers']}명 (+{pct:.0f}%)"))
            elif pct <= -s.viewer_jump_pct:
                kinds.append(("시청자 이탈", f"{v0}→{r['viewers']}명 ({pct:.0f}%)"))
        for kind, detail in kinds:
            moments.append({"minute": r["minute"], "kind": kind, "detail": detail,
                            "keywords": r["top_words"], "categories": r["categories"],
                            "samples": r["samples"][:4]})
    return _merge(moments)


def _merge(moments):
    """같은 종류가 연속된 분에 이어지면 한 구간으로 묶는다."""
    out = []
    for m in moments:
        last = next((o for o in reversed(out) if o["kind"] == m["kind"]), None)
        if last and m["minute"] - last["end"] <= 1:
            last["end"] = m["minute"]
            last["keywords"] = list(dict.fromkeys(last["keywords"] + m["keywords"]))[:6]
            last["samples"] = (last["samples"] + m["samples"])[:5]
            continue
        out.append({**m, "start": m["minute"], "end": m["minute"]})
    for o in out:
        o["label"] = fmt_minute(o["start"]) + ("" if o["start"] == o["end"] else f"~{fmt_minute(o['end'])}")
    return out
