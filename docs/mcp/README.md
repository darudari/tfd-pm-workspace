# TFD 사업 지표 MCP 서버

Claude에 꽂으면 "이번 패치 위험해?", "이번 시즌 패스가 동접에 영향 줬어?"를 데이터로 답한다.

| 도구 | 답하는 질문 |
|---|---|
| `ccu_monthly` | 월 평균·최고 동접 (TFD + 경쟁작 5종) |
| `season_effect` | 시즌 효과가 몇 달 가나 (전월=100 지수) |
| `paid_item_impact` | 패스·콜라보·번들 출시 달 동접 변화 |
| `rival_compare` | 경쟁작 대비 동접 변화 순위 |
| `update_reaction` | 업데이트 후 7·14일 비추천 변화 (선행지표) |
| `patch_risk` | 다음 패치 출시 전 리스크 등급과 이유 |
| `weekly_report` | 주간 리포트 에이전트 최신 요약 |
| `revenue_signals` | 매출 대리 지표 (넥슨 IR, Steam 판매 순위) |
| `plan_question` | 오케스트레이터: 질문 → 전문 에이전트·도구·기간 계획, 가드레일 거절 |
| `semantic_lookup` | 시맨틱 사전: 데이터 뜻·단위·주의점 |
| `ccu_daily` | 일별 동접 (12/11부터 자체 수집) |
| `rival_updates` | 최근 N일 경쟁작 업데이트 공지 |
| `update_timing` | 다음 업데이트 후보일 3개 (경쟁작 겹침·연휴 고려, 추정) |
| `similar_events`, `event_check` | 라이브 이벤트 작전방 (사례·출시 전 점검) |
| `expected_effect` | 기획 → 예상 효과 범위 (10~90% 구간, 과거 검증 적중률 포함) |
| `qa_checklist` | 기획 → 출시 전 QA 체크리스트 초안 |
| `monetization_voice` | 매출 대리: 리뷰 속 과금 불만 비율 |

- 프롬프트: `ask`(계획 → 3단 답), `weekly_brief`, `patch_check`, `war_room` · 리소스: `tfd://glossary`(지표 정의), `tfd://semantic`(시맨틱 사전)
- 서버 지시문: 먼저 `plan_question` → 계획의 도구만 → 분석 결과·핵심 인사이트·추가 분석 제안 (TFD 담당 10년차 사업 분석가)
- 전부 읽기 전용. 저장소의 CSV·JSON만 읽고 외부로 보내지 않는다. 결과마다 `source`(파일)를 붙인다.
- 입력은 스키마로 검증(게임 이름 enum, `YYYY-MM`, `1.4.5` 형식). 틀리면 고칠 방법을 담은 오류를 돌려준다.

## 설치
```
pip install "mcp>=2.3"
python scripts/mcp_server.py --check      # 도구 18개가 OK인지 확인
```

**Claude Code** (저장소 폴더에서)
```
claude mcp add tfd-pm -- python scripts/mcp_server.py
```

**Claude Desktop**: 설정 → 개발자 → 설정 편집 (`claude_desktop_config.json`)
```json
{
  "mcpServers": {
    "tfd-pm": {"command": "python", "args": ["<저장소 폴더>/scripts/mcp_server.py"]}
  }
}
```
저장 후 Claude Desktop을 다시 열면 도구 목록에 `tfd-pm`이 보인다.

## 테스트
```
python -m pytest tests -q
```
도구 18개 실행·출처, 입력 스키마, 잘못된 입력 오류, 알려진 숫자(시즌 4 유지율 83% 등), 실제 stdio 연결까지 확인한다.
도구 본체는 `scripts/pm_tools.py`이고 Slack 에이전트(`scripts/slack_agent.py`)도 같은 도구를 쓴다.
