# 스터디 관리 (Workspace 오피스)

Workspace(`#me`) 안에서만 돌아간다. 업무(퍼스트 디센던트) 화면은 건드리지 않는다.

- **오피스 탭**: 로봇 = 스터디원 (`study.json`의 `members[].robot`). 일감 진행 중 → 자리에서 작업(모니터에 일감 이름), 마감 지남 → 작업 + 경고, 오늘 불참 → 충전대, 할 일 없음 → 잠(zzz). 사업PM될래용 = 관리자.
  Task Graph는 다음 일정과 선택한 로봇 기준 현황을 보여 주고, 입력창에 "일정", "민트 할 일", "불참", "마감", "진행 상황"을 적으면 사업PM될래용이 시트 데이터로 답한다 (기존 이벤트 흐름 그대로, 이름이 나온 멤버 로봇에게 전달 연출).
- **일정 관리 탭**: 다음 일정, 활동 기록 버튼, 멤버 상태, 일감 간트차트. (로드맵 단계는 게임 개발 하나만 둔다. 자소서·면접 단계는 뺐다)
- 코드: `docs/pm-dashboard/mestudy.js`(데이터·탭), `meoffice.js`의 '스터디 연결' 부분, `mestudy.css`. me.js가 Workspace 안에서만 불러온다.
AI를 쓰지 않는다. 로봇 말풍선과 알림은 전부 규칙으로 만든다 (운영 비용 0).

## 누가 무엇을 하나

| 사람 | 하는 일 | 어디서 |
| --- | --- | --- |
| 관리자 (지민) | 일감 배정 · 일정 · 로드맵 단계 | `스터디 관리` 구글 시트 (또는 사업PM될래용에게 말하기) |
| 스터디원 | 완료 · 시작 · 불참 신고 | Workspace 일정 관리 탭의 "활동 기록하기" 버튼 → 구글 폼 |
| 사업PM될래용 (Apps Script) | 시트·폼 반영, 폼 선택지 갱신, 디스코드 알림 | `apps_script/study_board.gs` |
| GitHub Actions | 20분마다 pm-meetings의 study.json을 Workspace로 복사 | `.github/workflows/meeting_notes.yml` |

## 개인 링크

- 스터디원: `https://darudari.github.io/tfd-pm-workspace/?study=민트#me`
  한 번 열면 그 브라우저가 기억한다. 오피스에서 내 로봇이 선택되고 Task Graph에 마감·회의·불참 안내가 뜨며, 활동 기록 폼에 닉네임이 미리 골라져 있다.
- 관리자: `?study=admin#me` → 일정 관리 탭에 개인 링크 목록과 일감 관리 시트 바로가기가 보인다. 시트 자체는 구글 권한으로 막혀 있다.
- 일정 관리 탭 바로 열기 (디스코드 알림 링크): `?tab=study#me`
- 기억 지우기: `?study=#me`

## 공개 범위

홈페이지는 공개라 닉네임, 일감 제목, 날짜, 상태만 나간다. 불참 사유와 디스코드 ID는 시트에만 남는다
(Apps Script와 `scripts/meeting_notes.py`의 `public_study`가 두 번 거른다).

## 처음 한 번 설정

1. 회의록 정리에 쓰는 Apps Script 프로젝트를 열고, 파일 추가(+) → 스크립트 → 이름 `study_board` → `apps_script/study_board.gs` 내용을 붙여 넣고 저장.
2. 함수 목록에서 `studySetup` 선택 → 실행 → 권한 허용.
3. 실행 로그에 나온 시트 주소(관리자용)와 폼 주소를 확인. 시트의 `멤버` 탭에 실제 닉네임을 적는다.
4. 20분 안에 Workspace에 반영된다. 바로 보려면 GitHub Actions → meeting notes → Run workflow (notes).

디스코드 알림은 회의록과 같은 `DISCORD_SCHEDULE_WEBHOOK` (#pm-일정알림) 으로 간다:
새 일감 배정, 완료, 시작, 불참 신고, 매일 오전 9시 마감 체크, 일정 1시간 전.

## 노션 연결 (일감 원본 = 노션)

팀 노션 `Game Business Workspace`의 업무 DB(업무명 · 상태 · 담당자 · 마감일)가 일감 원본이다. 멤버 · 일정 · 로드맵 · 불참 · 폼은 시트 그대로.
코드: `apps_script/notion_tasks.gs` (같은 Apps Script 프로젝트에 새 파일 `notion_tasks`). AI 없음, 노션 API 무료라 비용 0.

- 15분마다 `notionSync`가 노션을 읽어 study.json을 갱신하고, 새로 배정된 일감은 #pm-일정알림으로 알린다.
- 멤버가 폼에서 시작 · 완료를 고르면 노션 상태가 `진행` · `완료`로 바뀐다 (로그인 메일 확인은 지금과 같다).
- 상태: 제안 · 보류 → 할 일, 진행 · 검토 → 진행 중, 완료 → 완료. 마감일이 기간이면 앞 날짜 = 시작, 뒤 날짜 = 마감.
- 담당자는 노션 사람 → 닉네임 표(`NOTION_PEOPLE_MAP`, Apps Script 속성)로만 이어진다. 실명은 표에만 있고 사이트로 나가지 않는다. 표에 없는 사람은 미배정.

처음 한 번:
1. 팀프로젝트 워크스페이스 관리자가 노션 연동 설정에서 내부 연동을 만든다 (읽기 · 수정 권한, 사용자 정보는 이메일 없이).
2. Game Business Workspace 페이지 ⋯ → 연결 추가 → 그 연동.
3. Apps Script 속성에 `NOTION_TOKEN`, `NOTION_PEOPLE_MAP`(예: `{"노션 이름": "정이"}`)을 넣고 `notionSetup` 실행 → 로그에 나온 업무 DB ID를 `NOTION_TASKS_DB`에 넣고 한 번 더 실행.
4. 끄려면 `NOTION_TASKS_DB` 속성을 지운다 (다시 시트 '일감' 탭을 쓴다).

## 멤버 등록 · 폼 로그인

- `멤버` 탭: 닉네임 | 로봇(색 이름 써도 됨: 민트·옐로우·퍼플·코랄·오렌지) | 디스코드 ID | 구글 메일
- 활동 기록 폼은 구글 로그인 필수. 로그인한 메일이 그 닉네임 줄의 메일과 같을 때만 기록이 반영된다 (메일 칸이 비어 있으면 반영 안 됨).
- 메일은 시트에만 있다. study.json·사이트에는 닉네임·로봇만 나간다 (Apps Script `studyJson`, `meeting_notes.py` `public_study` 두 번 거름).
- 로봇 색은 한 사람당 하나, 겹치지 않게.
