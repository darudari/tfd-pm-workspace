# 업데이트 판단 AI 에이전트

## 시스템 구조

```mermaid
flowchart LR
  subgraph S[데이터 연동]
    N[넥슨 오픈 API]
    T[Steam API]
    Y[YouTube API]
  end
  S --> G[GitHub Actions<br/>자동 수집]
  G --> D[(데이터 저장)]
  D --> A[사업 PM 에이전트<br/>일일 요약·위험 신호]
  D --> O[오케스트레이터<br/>의도 분석·라우팅]
  O --> K[KPI]
  O --> P[패치 리스크]
  O --> M[경쟁작·시점]
  O --> W[이벤트 사례]
  A --> V[근거 숫자 검증]
  V --> H[대시보드]
  K & P & M & W --> Q["MCP · Slack<br/>대시보드"]
```

## AI 기능

| 기능 | 핵심 | 코드 |
|---|---|---|
| **사업 PM 에이전트** | 도구 10개 자율 선택 · 일일 요약 · 위험 신호 · 대시보드 한 줄 분석 | `scripts/pm_agent.py` |
| **오케스트레이터** | 의도 분석 · 기간 해석 · 전문 에이전트 4개 라우팅 | `scripts/orchestrator.py` |
| **시맨틱 사전** | 데이터 11종의 정의·단위·해석 기준 | `config/semantic.json` |
| **MCP 서버** | Claude 연동 · 읽기 전용 도구 19개 | `scripts/mcp_server.py` |
| **유튜브 반응 분석** | 라이브 탐색 · 채팅 수집 · 번역 · 긍정/부정 분류 | `scripts/youtube_live.py`<br/>`scripts/stream_translate.py` |
| **패치노트 분류** | 변경 유형 · 유료 상품 태깅 · 원문 인용 대조 | `scripts/patch_risk.py`<br/>`scripts/tfd_types.py` |
| **주간 리포트** | 지표 계산 · AI 요약 · Word/Notion/Jira 내보내기 | `scripts/weekly_pm_report.py`<br/>`scripts/report_export.py` |

## 설계 포인트

| 항목 | 내용 |
|---|---|
| **환각 방지** | 근거 데이터와 숫자 대조 · 불일치 시 재작성 |
| **토큰 절감** | 에이전트별 도구 분리 · 입력 토큰 약 64% 절감 (추정) |
| **자동 평가** | 질문 100개 · 라우팅 정확도 94% · 범위 밖 질문 거절 95% |
| **안정성** | 자동 재시도 · 예비 모델 전환 |
| **운영 비용** | 0원 · 무료 등급 기반 |

## 연동 서비스

| 구분 | 서비스 |
|---|---|
| **AI** | Gemini · Claude · Claude Code |
| **데이터** | 넥슨 오픈 API · Steam API · YouTube Data API |
| **자동화·배포** | GitHub Actions · GitHub Pages |
| **업무 도구 (선택 연동)** | Slack · Notion · Jira · Word |

## 수집 데이터

| 데이터 | 주기 | 경로 |
|---|---|---|
| 계승자·무기·모듈 수치 | 매일 | `data/meta/` |
| 리더보드·추천 모듈 | 매일 | `data/leaderboard/` `data/recommendation/` |
| Steam 리뷰·공지 | 매일 | `data/steam/reviews/` `data/steam/news/` |
| Steam 동시접속자 | 3시간 | `data/steam/` |
| 유튜브 라이브 채팅 | 하루 4회 | `game-reaction-analyzer/reports/` |

## 바로가기

[사이트](https://darudari.github.io/tfd-pm-workspace/#office) · [MCP 서버](docs/mcp/README.md) · [Slack 에이전트](docs/slack/README.md)

<details>
<summary>설치·실행</summary>

| 항목 | 내용 |
|---|---|
| **필수 키** | `NEXON_API_KEY` `GEMINI_API_KEY` `YOUTUBE_API_KEY` |
| **키 등록 위치** | Settings → Secrets and variables → Actions |
| **수집 실행** | Actions → daily-collect → Run workflow |
| **테스트** | `python -m pytest tests -q` |
| **MCP 설치** | `pip install "mcp>=2"` |
| **MCP 연결** | `claude mcp add tfd-pm -- python scripts/mcp_server.py` |

</details>
