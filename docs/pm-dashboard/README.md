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
| 주간 리포트 에이전트 | 지표 계산 → Claude 요약 → 근거 없는 숫자 차단 → 대시보드 (월 09:47 KST, 디스코드 발송 안 함) | `scripts/weekly_pm_report.py`, `.github/workflows/weekly_report.yml` |
| 리포트 내보내기 | 주간 리포트를 워드 파일(코파일럿에 넣어 쓰기), 노션 페이지, 지라 할 일로 내보낸다. 키(GitHub Secrets)가 없으면 노션·지라는 건너뜀 | `scripts/report_export.py` |
| 질문형 에이전트 (MCP) | Claude에서 "이번 시즌 패스가 동접에 영향 줬어?" → 계획(`plan_question`) 뒤 15개 읽기 전용 도구로 조회해 출처와 답 | `scripts/mcp_server.py` |
| AI 서치 구조 | 시맨틱 사전 → 오케스트레이터 → 전문 에이전트 4 → 3단 답 → 모니터링·사람 검수 (Slack·MCP·대시보드 공통) | `config/semantic.json`, `scripts/orchestrator.py`, `router.js`, `scripts/qa_monitor.py` |
| 루터 슈터 비교 | Steam 'Looter Shooter'(353880) 태그 게임의 동접·긍정률·리뷰 수와 리뷰 1,000개 이상 게임의 중앙값 (고르기는 50개 이상) → 대시보드 탭(`#dash`) 비교표 (매일 21:23 KST, 키 없음) | `scripts/looter_games.py`, `looter_games.json`, `dash.js` |
| 플레이 노트 | 직접 플레이하며 본 이벤트·BM (사람이 적음, 닉네임·녹화 시각은 빼고 올림) → 플레이 노트 탭(`#play`) 카드 | `dash.js`의 `PLAY.notes`, `img/play/` |
| Steam 탭 | 한국 게임 · 인기 순위 100위 · 인기 신작 표 (`#steam`, 메뉴에서는 숨김·주소로만 열림). `steam_games.json`을 읽기만 한다 | `dash.js`, `dash.css` |
| 넥슨 탭 | 메이플스토리 · 메이플스토리M · 마비노기 영웅전의 업데이트·이벤트·캐시샵 공지 제목과 날짜, 마비노기 경매장 1시간 거래 합계 (`#nexon`, 메뉴에서는 숨김·주소로만 열림, 매일 21:43 KST). 열쇠가 등록된 게임만 나오고 하나도 없으면 화면이 열리지 않는다. 유저 정보 API는 부르지 않는다 | `scripts/nexon_games.py` → `nexon_games.json`, `dash.js`, `dash.css` |
| 대시보드 갱신 | 주간 리포트 뒤 내장 데이터 다시 채움 | `scripts/make_pm_dashboard.py` |

MCP 연결 (Claude Code): `pip install "mcp>=2"` 후 `claude mcp add tfd-pm -- python scripts/mcp_server.py`

Secrets (선택): `ANTHROPIC_API_KEY`(없으면 규칙 기반 요약), `SLACK_WEBHOOK_URL`(없으면 발송 생략)

## 데이터 한계
- 과거 월별 동접은 외부 집계(steambase, tracker.gg)를 옮긴 값이다(`data/external/README.md`). 직접 수집은 2026-12-11부터라 업데이트별 7일·30일 동접 변화는 이후 업데이트부터 계산된다.
- 유료 상품 효과는 월 단위 상관이며 같은 달 시즌 효과가 섞여 있다.
- TFD는 부분 유료라 Steam 할인 이력이 없다. 게임 안 할인은 패치노트 태그(예: 칼리버 할인 쿠폰)로만 잡힌다.

## 개인 화면 (`#me`, `me.js`, `me.css`) · Steam 게임 분석
- 홈(오피스)에서 옆으로 밀기(터치·트랙패드), → 방향키, 오른쪽 끝 작은 화살표로 들어간다. 메뉴에는 없다.
- 데이터: `steam_games.json` (`scripts/steam_games.py`, 워크플로 `steam_games.yml` 3시간마다). 공개 Steam·YouTube 수치뿐이라 어느 기기에서 열어도 같다.
- 추적 대상: ① 한국 게임(`config/steam_kr_games.csv` + 배급·개발사 `config/steam_kr_companies.txt` 자동) ② Steam 동접 100위 ③ 인기 신작 100(출시 90일 이내)
- 한국 회사 신작·출시 예정은 인기와 상관없이 꼭 추적: 한국 회사 이름별 Steam 검색(출시순·출시 예정) + 매일 새로 나온 Steam 게임 전부(최신 출시순, 이미 본 게임까지)를 배급·개발사로 판별. 판별한 게임은 `data/steam_games/seen.json`에 남겨 다시 묻지 않는다. 출시 예정은 매일 다시 확인해 출시 날 '출시' 사건을 남긴다.
- 순위 변동 규칙: 진입 → (신작이 동접 100위 들면) 안착 → (출시 90일) 신작 졸업 → (순위표 밖) 관찰 14일 → 이탈(수집만 멈춤, 기록 보관) → 재진입. 한국 게임은 이탈 없음.
- 보기: 게임(사업 KPI · 동접 추이 · 업적 달성 · 유튜브 반응 · 장르 안 위치) · 장르 비교(Steam 장르 자동 묶음) · 순위 변동(규칙 · 사건 기록)
- 추정 판매(리뷰 1개당 20~60장)는 줄무늬 칸에 '추정'으로 표시한다. 업적 이름은 GitHub Secret `STEAM_API_KEY`(무료)가 있을 때만 나온다.
- 예전 게임 숙제·스터디 기록(localStorage)은 2026-12-19에 화면에서 뺐다. 브라우저에 남은 기록은 지우지 않는다.
- 스터디 (2026-12-20): 오피스 로봇이 스터디원 상태(작업·잠·불참)대로 움직이고, 상단 `일정 관리` 탭에 일정·멤버·간트가 있다. `mestudy.js`·`mestudy.css`, 자세한 건 `docs/study/README.md`.
