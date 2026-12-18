# TFD 사업PM 대시보드

**AI 에이전트로 라이브 게임의 사업 지표 모니터링을 자동화했다.** 질문은 하나다: "업데이트가 동접과 매출을 움직였나?"

- 핵심 지표: Steam 동시접속자(동접). 매출액은 비공개라 유료 상품 출시 달 동접, Steam 주간 판매 순위, 넥슨 IR로 대신 본다.
- 첫 화면: KPI 4개 + 한 줄 판단 + 인사이트 4개(각각 PM 액션)
- 원본 대시보드(`docs/dashboard`)의 디자인·레이아웃 위에 사업PM 화면(`biz.js`, `biz.css`)을 얹었다. 원본은 건드리지 않는다.

## AI 운영 체계

| 단계 | 무엇 | 파일 |
|---|---|---|
| 매일 수집 | Steam 동접·리뷰·공지, 경쟁 5종, 넥슨 API (GitHub Actions 09:17 KST) | `scripts/collect.py`, `scripts/rival.py` |
| LLM 분류 | 패치노트 → 변경 유형·유료 상품 태그, 원문 인용 대조로 환각 차단 | `data/tfd_history/tags`, `scripts/tfd_types.py`, `scripts/paid_updates.py` |
| 주간 리포트 에이전트 | 지표 계산 → Claude 요약 → 근거 없는 숫자 차단 → Slack (월 09:47 KST) | `scripts/weekly_pm_report.py`, `.github/workflows/weekly_report.yml` |
| 질문형 에이전트 (MCP) | Claude에서 "이번 시즌 패스가 동접에 영향 줬어?" → 계획(`plan_question`) 뒤 15개 읽기 전용 도구로 조회해 출처와 답 | `scripts/mcp_server.py` |
| AI 서치 구조 | 시맨틱 사전 → 오케스트레이터 → 전문 에이전트 4 → 3단 답 → 모니터링·사람 검수 (Slack·MCP·대시보드 공통) | `config/semantic.json`, `scripts/orchestrator.py`, `router.js`, `scripts/qa_monitor.py` |
| 대시보드 갱신 | 주간 리포트 뒤 내장 데이터 다시 채움 | `scripts/make_pm_dashboard.py` |

MCP 연결 (Claude Code): `pip install "mcp>=2"` 후 `claude mcp add tfd-pm -- python scripts/mcp_server.py`

Secrets (선택): `ANTHROPIC_API_KEY`(없으면 규칙 기반 요약), `SLACK_WEBHOOK_URL`(없으면 발송 생략)

## 데이터 한계
- 과거 월별 동접은 외부 집계(steambase, tracker.gg)를 옮긴 값이다(`data/external/README.md`). 직접 수집은 2026-12-11부터라 업데이트별 7일·30일 동접 변화는 이후 업데이트부터 계산된다.
- 유료 상품 효과는 월 단위 상관이며 같은 달 시즌 효과가 섞여 있다.
- TFD는 부분 유료라 Steam 할인 이력이 없다. 게임 안 할인은 패치노트 태그(예: 칼리버 할인 쿠폰)로만 잡힌다.

## 개인 화면 (`#me`, `me.js`, `me.css`)
- 홈(오피스)에서 옆으로 밀기(터치·트랙패드), → 방향키, 오른쪽 끝 작은 화살표로 들어간다. 메뉴에는 없다.
- 🎮 게임: 숙제 체크(매일·매주 자동 초기화), 게임별 플레이 시간, 최근 7일 막대, 메모
- 📚 스터디: 집중 타이머(25·50분, 끝나면 공부 시간에 더함), 오늘·이번 주·연속일, 주간 목표, 16주 잔디, 할 일
- 기록은 그 브라우저의 localStorage에만 저장한다. 저장소·사이트에는 아무것도 올라가지 않는다. 백업은 JSON 내려받기·불러오기.
