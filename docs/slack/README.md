# Slack 에이전트 설정 (10분)

하나의 Slack 앱으로 두 가지를 한다.
- **질문 답변**: `@tfd-pm 이번 패치 위험해?` → Claude가 지표 도구를 불러 답하고, 부른 도구·출처를 붙인다 (`scripts/slack_agent.py`)
- **주간 리포트**: 매주 월 09:47(KST) GitHub Actions가 채널로 보낸다 (`weekly_report.yml`)

## 1. 앱 만들기
1. https://api.slack.com/apps → **Create New App** → **From a manifest** → 워크스페이스 선택
2. `docs/slack/manifest.json` 내용을 붙여넣기 → Create
3. **Basic Information → App-Level Tokens → Generate**: 이름 아무거나, scope `connections:write` → `xapp-…` 복사 (= `SLACK_APP_TOKEN`)
4. **Install App → Install to Workspace** → 리포트 받을 채널 선택 → 허용
   - `Bot User OAuth Token` `xoxb-…` 복사 (= `SLACK_BOT_TOKEN`)
   - **Incoming Webhooks** 메뉴의 Webhook URL 복사 (= `SLACK_WEBHOOK_URL`)
5. 그 채널에서 `/invite @tfd-pm`

## 2. 주간 리포트 (GitHub)
저장소 **Settings → Secrets and variables → Actions → New repository secret**
- `SLACK_WEBHOOK_URL` = 위 Webhook URL
- `ANTHROPIC_API_KEY` = Claude API 키 (없으면 규칙 기반 요약으로 보냄)

바로 시험: **Actions → weekly-pm-report → Run workflow**

## 3. 질문 답변 봇 (PC에서 실행)
Socket Mode라 공개 주소·서버가 필요 없다. PC가 켜져 있는 동안 답한다.
```
pip install "anthropic>=2.20" "slack_bolt>=1.21"
set SLACK_BOT_TOKEN=xoxb-...
set SLACK_APP_TOKEN=xapp-...
set ANTHROPIC_API_KEY=sk-ant-...
python scripts/slack_agent.py
```
(맥·리눅스는 `set` 대신 `export`) · Slack 없이 시험: `python scripts/slack_agent.py ask "이번 패치 위험해?"`

답하는 순서 (AI 서치 구조): 질문 → 오케스트레이터가 전문 에이전트(KPI·패치 리스크·경쟁작·시점·작전방 사례)와 기간을 정함 → 그 에이전트 도구만 씀 → *분석 결과 / 핵심 인사이트 / 추가 분석 제안*.
매출액·DAU처럼 데이터에 없는 질문, 수집 전 기간은 Claude를 부르지 않고 바로 거절한다. `ANTHROPIC_API_KEY`가 없으면 분석 계획까지만 답한다.
질문·답은 `data/qa_log/`(git 제외)에 남고 `python scripts/qa_monitor.py`가 경고·검수 대기를 정리한다.

토큰은 파일에 저장하지 말고 환경변수로만. `.env`는 `.gitignore`에 들어 있다.
