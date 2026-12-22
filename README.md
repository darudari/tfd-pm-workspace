# 퍼스트 디센던트 시즌 업데이트 사후 검증 — 데이터 수집기

> 사업PM 대시보드 `docs/pm-dashboard/` · Slack 에이전트 `docs/slack/` · MCP 서버 `docs/mcp/` · 테스트 `python -m pytest tests -q`

매일 09:17(KST) GitHub Actions가 `scripts/collect.py`를 실행해 `data/`에 쌓고 커밋합니다.

| 데이터 | 경로 | 비고 |
|---|---|---|
| 넥슨 오픈 API 메타데이터 (ko/en) | `data/meta/` | 덮어쓰기. **git 기록이 곧 버전 이력** (`git log -p data/meta/ko/weapon.json`) |
| 리더보드 (보이드 요격전·침식 정화) | `data/leaderboard/날짜.json` | `NEXON_API_KEY` 시크릿 필요. 하루치(약 80개 표)를 한 파일에 묶음 |
| 추천 모듈 (보이드 요격전 성공 기록 기반, 최근 7일) | `data/recommendation/날짜.json` | `NEXON_API_KEY` 시크릿 필요. 계승자 5명 × Tier4 무기 × 현재 시즌 '보이드 요격전: 임계점 돌파' 리더보드 보스(아이스 메이든). 기록이 부족하면 빈 목록 |
| Steam 리뷰 | `data/steam/reviews/YYYY-MM.json` | 리뷰 id 기준. 처음 본 원문 보존, 수정되면 `edits`에 추가. 첫 실행 때 90일치 백필 |
| Steam 리뷰 요약·동시접속자 | `data/steam/daily_summary.csv` | 하루 1행 |
| 넥슨 게임 시세 (마비노기 경매장 · 영웅전 거래소) | `data/nexon_market/게임/YYYY-MM.csv` | 매일 21:43 KST. API가 최근 1시간·1주만 줘서 하루 단위 숫자로 쌓음. 유저 정보 없음, 화면에는 아직 안 씀 |
| Steam 공지(패치노트) | `data/steam/news/` | |

## 설정
1. 넥슨 오픈 API에서 개발 단계 앱 등록 → API Key 발급
2. 저장소 Settings → Secrets and variables → Actions → `NEXON_API_KEY` 추가
3. Actions 탭 → daily-collect → Run workflow
4. (선택) 넥슨 탭: 열쇠는 게임마다 따로 발급 → `NEXON_KEY_MAPLESTORY`, `NEXON_KEY_MAPLESTORYM`, `NEXON_KEY_HEROES`, `NEXON_KEY_MABINOGI` 추가 → Actions 탭 → Nexon games → Run workflow

메타데이터·Steam 데이터는 API Key 없이도 수집됩니다.

## 참고
- 넥슨 오픈 API 고지: 크롤링한 데이터는 30일 이내에 갱신할 의무가 있음. 공개 전에 이용약관 확인.
- 2026-12-10 콜로세움-A 업데이트 직전 메타데이터는 수집 시작 전이라 없음 → Steam 패치노트로 보완.
- Steam 리뷰는 2026-10-22에 바뀐 `IUserReviewsService/GetAppReviews` 사용(키 불필요). 업데이트 반응을 보려는 목적이라 리뷰 폭탄(off-topic)도 포함해 수집.
