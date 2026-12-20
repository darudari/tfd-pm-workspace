# 스터디 관리 (study.html)

퍼스트 디센던트 홈과 분리된 스터디 전용 페이지 `https://darudari.github.io/tfd-pm-workspace/study.html` 에 다음 일정, 로드맵, 스터디원 로봇 카드(말풍선), 일감 간트차트, "활동 기록하기" 버튼이 나온다.
AI를 쓰지 않는다. 로봇 말풍선과 알림은 전부 규칙으로 만든다 (운영 비용 0).

## 누가 무엇을 하나

| 사람 | 하는 일 | 어디서 |
| --- | --- | --- |
| 관리자 (지민) | 일감 배정 · 일정 · 로드맵 단계 | `스터디 관리` 구글 시트 (또는 사업PM될래용에게 말하기) |
| 스터디원 | 완료 · 시작 · 불참 신고 | 스터디 페이지의 "활동 기록하기" 버튼 → 구글 폼 |
| 사업PM될래용 (Apps Script) | 시트·폼 반영, 폼 선택지 갱신, 디스코드 알림 | `apps_script/study_board.gs` |
| GitHub Actions | 20분마다 pm-meetings의 study.json을 스터디 페이지로 복사 | `.github/workflows/meeting_notes.yml` |

## 개인 링크

- 스터디원: `https://darudari.github.io/tfd-pm-workspace/study.html?me=민트`
  한 번 열면 그 브라우저가 기억한다. 내 로봇이 마감·회의·불참 신고를 말풍선으로 알려 주고, 활동 기록 폼에 닉네임이 미리 골라져 있다.
- 관리자: `?me=admin` → 개인 링크 목록과 일감 관리 시트 바로가기가 보인다. 시트 자체는 구글 권한으로 막혀 있다.
- 기억 지우기: `?me=`

## 공개 범위

홈페이지는 공개라 닉네임, 일감 제목, 날짜, 상태만 나간다. 불참 사유와 디스코드 ID는 시트에만 남는다
(Apps Script와 `scripts/meeting_notes.py`의 `public_study`가 두 번 거른다).

## 처음 한 번 설정

1. 회의록 정리에 쓰는 Apps Script 프로젝트를 열고, 파일 추가(+) → 스크립트 → 이름 `study_board` → `apps_script/study_board.gs` 내용을 붙여 넣고 저장.
2. 함수 목록에서 `studySetup` 선택 → 실행 → 권한 허용.
3. 실행 로그에 나온 시트 주소(관리자용)와 폼 주소를 확인. 시트의 `멤버` 탭에 실제 닉네임을 적는다.
4. 20분 안에 홈페이지에 반영된다. 바로 보려면 GitHub Actions → meeting notes → Run workflow (notes).

디스코드 알림은 회의록과 같은 `DISCORD_SCHEDULE_WEBHOOK` (#pm-일정알림) 으로 간다:
새 일감 배정, 완료, 시작, 불참 신고, 매일 오전 9시 마감 체크, 일정 1시간 전.
