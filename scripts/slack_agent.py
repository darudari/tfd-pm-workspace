"""TFD 사업PM Slack 에이전트: Slack에서 @멘션·DM으로 물으면 Claude가 사업 지표 도구를 직접 불러 답한다.

  구조 (넥슨 'AI 서치'와 같은 틀을 공개 데이터로 축소):
    시맨틱 사전(config/semantic.json) -> 오케스트레이터(scripts/orchestrator.py: 라우팅·날짜 해석·가드레일)
    -> 전문 에이전트 4개(KPI·패치 리스크·경쟁작/시점·작전방 사례)가 자기 도구만 써서 -> 3단 답(분석 결과·핵심 인사이트·추가 분석 제안)
    -> 모니터링(scripts/qa_monitor.py: 기록·자동 표시·사람 검수)
  @tfd-pm 이번 패치 위험해?
  @tfd-pm 이번 시즌 패스가 동접에 영향 줬어?
  -> Claude가 patch_risk, paid_item_impact 같은 도구(scripts/pm_tools.py, MCP 서버와 같은 것)를 골라 부르고,
     결과 숫자만으로 답한다. 답 아래에 부른 도구와 출처 파일을 붙인다.
  -> 답에 도구 결과에 없는 숫자가 있으면 '확인 필요' 경고를 단다(환각 차단).

실행 (PC에서, 공개 주소 필요 없음 · Socket Mode):
  pip install "anthropic>=2.20" "slack_bolt>=1.21"
  set SLACK_BOT_TOKEN=xoxb-...  SLACK_APP_TOKEN=xapp-...  ANTHROPIC_API_KEY=...  USE_CLAUDE=1
  (USE_CLAUDE=1 이 없으면 키가 있어도 질문봇은 Claude 를 부르지 않는다. 비용 0)
  python scripts/slack_agent.py
Slack 없이 시험:  python scripts/slack_agent.py ask "이번 패치 위험해?"

라이브 이벤트 작전방 (scripts/warroom.py, 규칙 엔진이라 ANTHROPIC_API_KEY 없이 무료로 돈다):
  @tfd-pm 작전방 설 연휴 복귀 유저 패키지     -> 이 스레드가 작전방이 된다 (되묻기·사례·점검·부서별 공유본)
  (스레드 안) @tfd-pm 9,900원, 2/4부터 7일    -> 빠진 정보 채우기. 가격이 바뀌면 바뀐 부분만 부서별로
  (스레드 안) @tfd-pm 승인 2                 -> 가격 변경·외부 공지 승인 (사람만, WARROOM_APPROVERS로 제한 가능)
  (스레드 안) @tfd-pm 회고 결과 / 배운 점     -> 사례 도서관에 등록
  (스레드 안) 문서 공지문: <고친 글>          -> 부서 문서 갱신. 확정 기획과 가격·날짜·대상이 다르면 그때만 경고
  (스레드 안) @tfd-pm 보기 경영진             -> 같은 방을 부서 시점으로 (사업PM·개발·운영/CS·마케팅·경영진)
  (스레드 안) @QA 이 패키지 테스트할 항목 뽑아 줘  -> 부른 AI만 답한다 (scripts/warroom_agents.py, 데이터 기반 · 출처 표시)
              @사례 비슷한 거 예전에 어땠어? / @기획 빠진 거 있어? / @점검 출시해도 돼? / @마케팅 14,900이면 반발 클까?
  (스레드 안, 멘션 없이) 사람끼리 대화         -> 봇은 지켜보다가 협업이 어긋난 순간(의견 충돌·반복·잊힌 기준·
                                                승인 전 공지·빈 계획·빠진 부서)에만 한마디. 나머지는 조용히.
                                                Slack 앱에 channels:history 권한과 message.channels 이벤트 필요
  선택 환경변수: WARROOM_DEPT_CHANNELS="개발=C..,운영/CS=C..,마케팅=C..,경영진=C.." (부서 채널로도 보냄)
               WARROOM_PRIVATE_CHANNELS="C..,C.." (이 채널의 작전방 내용은 다른 채널로 옮기지 않음)
               WARROOM_ROLES="U..=개발,U..=운영/CS,U..=마케팅" (누가 어느 부서인지. 없으면 '빠진 부서'는 판단 안 함)
  키가 없으면 작전방만 켜지고, 일반 질문에는 '대기 중'이라고 답한다.
주간 리포트 자동 발송은 weekly_report.yml(매주 월 09:47 KST)이 SLACK_WEBHOOK_URL 로 보낸다.
설정 방법: docs/slack/README.md
"""

import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import pm_tools as T  # noqa: E402
from common import claude_enabled  # noqa: E402

MODEL = os.environ.get("CLAUDE_MODEL", "claude-opus-5-5")
MAX_STEPS = 6
SYSTEM = """당신은 라이브 서비스 게임 '퍼스트 디센던트(TFD)'의 사업PM을 돕는 Slack 에이전트입니다.
- 질문에 답하려면 먼저 도구로 데이터를 조회합니다. 도구 결과에 있는 숫자만 씁니다. 추측한 숫자는 쓰지 않습니다.
- 동접(CCU)이 핵심 지표, 매출은 대리 지표(유료 상품 출시 달 동접, Steam 판매 순위, 넥슨 IR)입니다.
- 월 단위 상관은 인과가 아니므로 필요하면 '상관'이라고 밝힙니다. 데이터가 없으면 없다고 말합니다.
- 답은 한국어, Slack용으로 짧게: 첫 줄에 *한 줄 결론*, 그다음 근거 숫자 2~4개 글머리표, 마지막에 할 일 1개.
- 출처는 시스템이 자동으로 붙이니 본문에 파일 경로를 쓰지 않습니다."""


def numbers_not_in(text, results):
    """답에 나온 숫자 중 도구 결과에 없는 것. 0~14 같은 작은 수와 연도·월은 무시."""
    blob = json.dumps(results, ensure_ascii=False).replace(",", "")
    have = set(re.findall(r"\d+(?:\.\d+)?", blob))
    have |= {str(abs(round(float(x)))) for x in list(have)} | {str(i) for i in range(15)}
    said = re.findall(r"\d+(?:\.\d+)?", text.replace(",", ""))
    return sorted({x for x in said if x not in have and not re.fullmatch(r"20\d\d", x)})


def create(client, **kw):
    import anthropic
    try:  # 안전 분류기가 거절하면 서버가 다른 모델로 이어 받게 한다
        return client.beta.messages.create(betas=["server-side-fallback-2026-07-01"], fallbacks="default", **kw)
    except anthropic.BadRequestError:
        return client.messages.create(**kw)


def ai_route(client, question, plan):
    """규칙 라우팅 뒤 Claude가 에이전트를 한 번 더 고른다. 다르면 AI 선택을 쓰고 표시한다. 실패하면 규칙 결과 그대로."""
    import orchestrator as O
    try:
        r = create(client, model=MODEL, max_tokens=300, output_config={"effort": "low"},
                   messages=[{"role": "user", "content": O.classify_prompt(question)}])
        pick = O.parse_choice("".join(b.text for b in r.content if b.type == "text"))
    except Exception:  # noqa: BLE001 - 라우팅 보조는 실패해도 답은 계속
        return plan
    if not pick or pick == plan["agent"]["id"]:
        plan["flags"].append("규칙·AI 라우팅 일치" if pick else "AI 라우팅 응답 없음 → 규칙")
        return plan
    if pick == "refuse":
        plan["flags"].append("AI는 거절 의견 → 규칙대로 답하고 검수 대기")
        return plan
    p2 = O.route(question, force=pick)
    p2["flags"].append(f"AI 라우팅: 규칙 {plan['agent']['id']} → {pick}")
    return p2


def answer(question, client=None, channel="slack"):
    """질문 -> 오케스트레이터 계획 -> (전문 에이전트 도구만) Claude -> 3단 답 + 검사 + 기록.
    반환 {"text","plan","tools":[(이름, 입력)],"sources","unverified","format_ok"}"""
    import orchestrator as O
    import qa_monitor as M
    plan = O.route(question)
    if plan["refuse"]:  # 가드레일: 모델을 부르지 않고 거절 (비용 0)
        a = {"text": plan["refuse"], "plan": plan, "tools": [], "sources": [], "unverified": [], "format_ok": True}
        M.log_qa({"channel": channel, "question": question, "agent": None, "refuse": plan["refuse"], "answer": plan["refuse"]})
        return a
    import anthropic
    client = client or anthropic.Anthropic()
    plan = ai_route(client, question, plan)
    allowed = set(plan["tools"]) | {"semantic_lookup"}
    tools = [t for t in T.api_tools() if t["name"] in allowed]
    messages = [{"role": "user", "content": question}]
    used, results, errors = [], [], []
    for _ in range(MAX_STEPS):
        resp = create(client, model=MODEL, max_tokens=8000, system=O.system_prompt(plan), tools=tools,
                      output_config={"effort": "medium"}, messages=messages)
        if resp.stop_reason == "refusal":
            return {"text": "이 질문에는 답할 수 없어요.", "plan": plan, "tools": used, "sources": [], "unverified": [],
                    "format_ok": True}
        messages.append({"role": "assistant", "content": resp.content})
        calls = [b for b in resp.content if b.type == "tool_use"]
        if resp.stop_reason != "tool_use" or not calls:
            break
        out = []
        for c in calls:
            r = T.call(c.name, c.input) if c.name in allowed else {"error": f"이 질문에는 {c.name}을 쓰지 않아요"}
            used.append((c.name, c.input))
            results.append(r)
            if "error" in r:
                errors.append(c.name)
            out.append({"type": "tool_result", "tool_use_id": c.id, "is_error": "error" in r,
                        "content": json.dumps(r, ensure_ascii=False)})
        messages.append({"role": "user", "content": out})
    text = "".join(b.text for b in resp.content if b.type == "text").strip() or "답을 만들지 못했어요."
    srcs = sorted({s.strip() for r in results for s in str(r.get("source", "")).split(",") if s.strip()})
    a = {"text": text, "plan": plan, "tools": used, "sources": srcs, "unverified": numbers_not_in(text, results),
         "format_ok": O.format_ok(text)}
    M.log_qa({"channel": channel, "question": question, "agent": plan["agent"]["id"], "tools_planned": plan["tools"],
              "tools_used": [n for n, _ in used], "tool_errors": errors, "date_range": plan["date_range"],
              "unverified": a["unverified"], "plan_flags": plan["flags"], "answer": text})
    return a


def plan_line(plan):
    if plan.get("refuse"):
        return ":no_entry: 가드레일: 답하지 않음"
    dr = plan.get("date_range")
    helpers = "".join(f" + {h['name']}" for h in plan.get("helpers", []))
    return (f":compass: {plan['agent']['name']}{helpers} · 기간 {dr['label'] if dr else '최신'} · 조회 "
            + " → ".join(plan["tools"]))


def to_slack(a):
    """Slack 메시지 블록: 답 + (경고) + 부른 도구·출처 한 줄."""
    blocks = [{"type": "context", "elements": [{"type": "mrkdwn", "text": plan_line(a["plan"])}]}] if a.get("plan") else []
    blocks.append({"type": "section", "text": {"type": "mrkdwn", "text": a["text"][:2900]}})
    if not a.get("format_ok", True):
        blocks.append({"type": "context", "elements": [{"type": "mrkdwn", "text": ":memo: 3단 형식이 빠졌어요 (검수 대기)"}]})
    if a["unverified"]:
        blocks.append({"type": "context", "elements": [{"type": "mrkdwn",
                       "text": f":warning: 데이터에서 확인 안 된 숫자: {', '.join(a['unverified'])}"}]})
    tools = " → ".join(n for n, _ in a["tools"]) or "도구 안 씀"
    blocks.append({"type": "context", "elements": [{"type": "mrkdwn",
                   "text": f":mag: {tools}  ·  출처 {', '.join(a['sources']) or '없음'}"}]})
    return blocks


# ---------------------------------------------------------------- 작전방

def _room_path(channel, thread):
    import warroom as W
    W.STATE.mkdir(parents=True, exist_ok=True)
    return W.STATE / f"{channel}_{thread}.json"


def _env_map(name):
    out = {}
    for part in os.environ.get(name, "").split(","):
        if "=" in part:
            k, v = part.split("=", 1)
            out[k.strip()] = v.strip()
    return out


def warroom_handle(channel, thread, user, text, is_root, mentioned=True):
    """작전방 메시지 처리 -> (스레드에 쓸 글, [(부서 채널, 글)]). 작전방이 아니면 None.
    mentioned=False(봇을 부르지 않은 글)면 어긋남이 있을 때만 글이 생기고, 없으면 ""(조용히)."""
    import datetime as dt
    import warroom as W
    path = _room_path(channel, thread)
    private = channel in os.environ.get("WARROOM_PRIVATE_CHANNELS", "")
    if is_root and text.startswith("작전방"):
        room = W.Room(name=channel, private=private)
        out = room.post(user, text[3:].strip() or "이벤트")
    elif path.exists():
        room = W.Room.from_json(json.loads(path.read_text(encoding="utf-8")))
        room.today = dt.date.today()
        room.roles = _env_map("WARROOM_ROLES")
        import warroom_agents as A
        if A.called(text):  # @사례 @기획 @점검 @QA @마케팅: 부른 AI만 데이터로 답한다 (비용 0)
            ops = A.Ops(room.today)
            ops.brief = dict(room.brief)
            outs = ops.post(room.roles.get(user, user), text)
            room.brief = ops.brief
            path.write_text(json.dumps(room.to_json(), ensure_ascii=False), encoding="utf-8")
            return "\n\n".join(A.render(o) for o in outs), []
        dm = re.match(r"문서\s+([^:：]+)[:：]\s*(.+)", text, re.S)  # 부서 문서 고치기: 문서 공지문: ...
        if dm:
            names = {d[1]: d[0] for d in W.DOCS} | {d[0]: d[0] for d in W.DOCS}
            doc = names.get(dm.group(1).strip())
            if not doc:
                return "문서 이름은 " + ", ".join(d[1] for d in W.DOCS) + " 중 하나예요.", []
            who = room.roles.get(user, user)
            out = room.edit_doc(who, doc, dm.group(2).strip()) or room.check_gate()
            path.write_text(json.dumps(room.to_json(), ensure_ascii=False), encoding="utf-8")
            return W.render(out) if out else ("✓" if mentioned else ""), []
        if mentioned and re.match(r"보기\s+", text):  # 역할 바꿔 보기: 보기 경영진
            try:
                v = room.role_view(text.split(None, 1)[1].strip())
            except ValueError as e:
                return str(e), []
            return f"*[{v['role']} 화면]*\n" + "\n".join("• " + x for x in v["items"]) + (
                f"\n🔒 내가 줄 승인: {', '.join(v['approvals'])}" if v["approvals"] else ""), []
        if not mentioned:
            out = room.post(user, text, mentioned=False)
            path.write_text(json.dumps(room.to_json(), ensure_ascii=False), encoding="utf-8")
            return W.render(out), []
        m = re.match(r"승인\s*#?(\d+)", text)
        approvers = [x for x in os.environ.get("WARROOM_APPROVERS", "").split(",") if x]
        if m:
            if approvers and user not in approvers:
                return "승인 권한이 없어요 (WARROOM_APPROVERS).", []
            try:
                p = room.approve(int(m.group(1)), user)
                out = None
                msg = f"✅ 승인됨 #{p['id']} {p['label']} — {p['what']} (<@{user}>)"
                if (g := room.check_gate()):
                    msg += "\n" + W.render(g)
            except ValueError as e:
                return str(e), []
            path.write_text(json.dumps(room.to_json(), ensure_ascii=False), encoding="utf-8")
            return msg, []
        if text.startswith("회고"):
            body = text[2:].strip()
            result, _, lessons = body.partition("/")
            d = room.register_case(user, result.strip(), [x.strip() for x in lessons.split(";") if x.strip()] or ["(배운 점 미입력)"])
            path.write_text(json.dumps(room.to_json(), ensure_ascii=False), encoding="utf-8")
            return f"📚 사례로 등록했어요: {d['id']} · 다음 기획부터 '비슷한 이벤트'에 나와요", []
        out = room.post(user, text)
    else:
        return None
    path.write_text(json.dumps(room.to_json(), ensure_ascii=False), encoding="utf-8")
    fan = []
    if out and out.get("views"):
        for dept, ch in _env_map("WARROOM_DEPT_CHANNELS").items():
            ok, _ = W.can_share({"name": channel, "private": room.private}, {"name": ch})
            if ok and dept in out["views"]:
                v = out["views"][dept]
                fan.append((ch, f"*[{dept}] {room.brief.get('title', '')}*\n" + "\n".join("• " + x for x in v["items"])
                            + (f"\n🔒 승인 필요: {', '.join(v['approval'])}" if v["approval"] else "")))
    return W.render(out), fan


def warroom_daily(client):
    """하루에 한 번: 마감 전날인 작전방에만 알린다 (정해진 때에만 말하기)."""
    import datetime as dt
    import warroom as W
    if not W.STATE.exists():
        return
    for p in W.STATE.glob("*.json"):
        room = W.Room.from_json(json.loads(p.read_text(encoding="utf-8")))
        out = room.tick(dt.date.today())
        if out:
            ch, th = p.stem.split("_", 1)
            client.chat_postMessage(channel=ch, thread_ts=th, text=W.render(out))
            p.write_text(json.dumps(room.to_json(), ensure_ascii=False), encoding="utf-8")


def run_slack():
    from slack_bolt import App
    from slack_bolt.adapter.socket_mode import SocketModeHandler

    app = App(token=os.environ["SLACK_BOT_TOKEN"])

    def reply(event, say, client):
        q = re.sub(r"<@[A-Z0-9]+>", "", event.get("text", "")).strip()
        if not q:
            say(text="예: `이번 패치 위험해?` `이번 시즌 패스가 동접에 영향 줬어?`", thread_ts=event.get("ts"))
            return
        ts = event.get("thread_ts") or event["ts"]
        try:
            wr = warroom_handle(event["channel"], ts, event.get("user", ""), q, is_root=not event.get("thread_ts"))
        except Exception as e:
            print("작전방 오류:", repr(e), file=sys.stderr)
            wr = ("작전방 처리 중 오류가 났어요.", [])
        if wr:
            say(text=wr[0][:3900] or "확인했어요.", thread_ts=ts)
            for ch, txt in wr[1]:
                client.chat_postMessage(channel=ch, text=txt)
            return
        if not claude_enabled():  # USE_CLAUDE=1 + 키일 때만 Claude (유료)
            import orchestrator as O
            plan = O.route(q)  # 키가 없어도 오케스트레이터·가드레일은 비용 0으로 돈다
            if plan["refuse"]:
                say(text=plan["refuse"], thread_ts=ts)
            else:
                say(text=plan_line(plan) + "\n질문봇 답변은 구현 완료 · 대기 중이에요 (USE_CLAUDE=1 + Claude API 키 필요). "
                    "`작전방 <이벤트 기획>`은 지금 쓸 수 있어요.", thread_ts=ts)
            return
        client.reactions_add(channel=event["channel"], timestamp=event["ts"], name="hourglass_flowing_sand")
        try:
            a = answer(q)
            say(text=a["text"], blocks=to_slack(a), thread_ts=ts)
        except Exception as e:  # Slack에는 짧게, 로그에는 자세히
            print("오류:", repr(e), file=sys.stderr)
            say(text=f"지금은 답하지 못했어요 ({type(e).__name__}). 잠시 뒤 다시 물어봐 주세요.", thread_ts=ts)
        finally:
            client.reactions_remove(channel=event["channel"], timestamp=event["ts"], name="hourglass_flowing_sand")

    @app.event("app_mention")
    def on_mention(event, say, client):
        reply(event, say, client)

    bot = {}

    @app.event("message")
    def on_dm(event, say, client):
        if event.get("bot_id") or event.get("subtype"):
            return
        if event.get("channel_type") == "im":
            reply(event, say, client)
            return
        # 작전방 스레드에서 봇을 부르지 않은 글: 지켜보다가 어긋남이 있을 때만 한마디 (부른 글은 app_mention이 받는다)
        th = event.get("thread_ts")
        if not th or not _room_path(event["channel"], th).exists():
            return
        if "user_id" not in bot:
            bot["user_id"] = client.auth_test()["user_id"]
        if f"<@{bot['user_id']}>" in event.get("text", ""):
            return
        try:
            wr = warroom_handle(event["channel"], th, event.get("user", ""), event.get("text", ""), is_root=False,
                                mentioned=False)
        except Exception as e:
            print("작전방 오류:", repr(e), file=sys.stderr)
            return
        if wr and wr[0]:
            say(text=wr[0], thread_ts=th)

    import threading
    import time

    def daily():
        last = None
        while True:
            today = time.strftime("%Y-%m-%d")
            if today != last and time.localtime().tm_hour >= 10:
                try:
                    warroom_daily(app.client)
                except Exception as e:
                    print("작전방 알림 오류:", repr(e), file=sys.stderr)
                last = today
            time.sleep(600)
    threading.Thread(target=daily, daemon=True).start()

    print("TFD 사업PM 에이전트 대기 중 (Ctrl+C로 종료)"
          + ("" if claude_enabled() else " · Claude 꺼짐(USE_CLAUDE=1 + 키 필요): 작전방만 켜짐 (비용 0)"))
    SocketModeHandler(app, os.environ["SLACK_APP_TOKEN"]).start()


def main():
    if len(sys.argv) >= 3 and sys.argv[1] == "ask":
        a = answer(" ".join(sys.argv[2:]), channel="cli")
        print(plan_line(a["plan"]))
        print(a["text"])
        print("\n도구:", " → ".join(f"{n}({json.dumps(i, ensure_ascii=False)})" for n, i in a["tools"]))
        print("출처:", ", ".join(a["sources"]))
        if a["unverified"]:
            print("확인 안 된 숫자:", a["unverified"])
        return
    if len(sys.argv) >= 3 and sys.argv[1] == "warroom":  # Slack 없이 작전방 시험 (같은 스레드 = 같은 방)
        # 멘션 없는 글 시험: python scripts/slack_agent.py warroom 조용히 <사람> <글>
        quiet = sys.argv[2] == "조용히" and len(sys.argv) >= 5
        who, text = (sys.argv[3], " ".join(sys.argv[4:])) if quiet else ("me", " ".join(sys.argv[2:]))
        r = warroom_handle("LOCAL", "demo", who, text, is_root=sys.argv[2] == "작전방", mentioned=not quiet)
        print((r[0] or "(AI 조용히)") if r else "작전방 스레드가 아니에요. 먼저: python scripts/slack_agent.py warroom 작전방 <기획>")
        return
    missing = [k for k in ("SLACK_BOT_TOKEN", "SLACK_APP_TOKEN") if not os.environ.get(k)]
    if missing:
        sys.exit(f"환경변수 없음: {', '.join(missing)}  (docs/slack/README.md 참고)")
    run_slack()


if __name__ == "__main__":
    main()
