# 작업 지침 (모든 채팅·세션이 먼저 읽고 지킨다)

이 저장소는 공개다. 여기에는 메일, 실명, 비밀값(토큰·웹훅 주소)을 절대 쓰지 않는다.

## 0. 사이트가 둘로 나뉘었다 (2026-12-21)
- **Workspace 화면은 별도 사이트로 옮겼다**: https://darudari.github.io/pm-workspace/ (저장소 `darudari/pm-workspace`). 오피스·일정 관리·게임·장르 비교·순위 변동 화면은 **그 저장소에서** 고친다.
- 이 사이트(`tfd-pm-workspace`)는 업데이트 판단 AI 에이전트(포트폴리오)다. 여기 `docs/pm-dashboard/me.js`는 예전 `#me` 링크를 새 주소로 넘겨주기만 하고, 같은 폴더의 `meoffice.js`·`mestudy.js`·`me*.css`는 옮기기 전 사본이라 고치지 않는다.
- 이 저장소에 남은 Workspace 몫: 데이터 자동 수집(`steam_games.json`, `study.json`, `study_schedule.json` — 새 사이트가 읽어 감), 디스코드·회의록 스크립트, Apps Script.

## 1. 작업 범위
- 일하는 곳은 **Workspace(`#me`)의 오피스 쪽뿐**이다: 로봇 3D 장면, 상단 탭(오피스 · 일정 관리 · 게임 · 장르 비교 · 순위 변동), 그리고 여기에 연결된 디스코드·구글 드라이브·Apps Script.
  - 파일: `docs/pm-dashboard/me.js`, `meoffice.js`, `mestudy.js`, `me.css`, `meoffice.css`, `mestudy.css`, `study.json`, `apps_script/study_board.gs`, `apps_script/notion_tasks.gs`, `scripts/study_notify.py`, `scripts/meeting_notes.py`(일정·프로젝트 부분)
- **업무 화면(`#office`, 퍼스트 디센던트)은 포트폴리오 제출용이다. 절대 건드리지 않는다.** 그 화면이 쓰는 파일(`index.html`의 업무 부분, `office.js`, `app.js`, `biz.js` 등)도 고치지 않는다. 열어 보는 것도 필요할 때만.
- 새 페이지를 따로 만들지 않는다. 필요한 건 Workspace 안의 탭·패널로 넣는다. (Workspace 사이트 자체를 나눈 건 2026-12-21 지민 결정)

## 2. 일하는 순서
1. 고치기 전에 기존 코드와 커밋 이력(`git log`), README를 먼저 읽고, **이미 있는 것 위에 이어서** 만든다.
2. 지민에게 계획이나 미리보기(전후 화면)를 먼저 보여 준다.
3. 지민이 OK 한 뒤에만 머지한다.
4. 지민과는 **한국어**로 이야기한다.

## 3. 개인정보 (1순위)
- 사이트·`study.json`·공개 저장소에 나가는 것은 **닉네임, 일감 제목, 날짜, 상태**뿐이다.
- 실명, 메일, 전화번호, 디스코드 ID, 불참 사유, 자소서·면접·채용 이야기는 절대 공개하지 않는다. 이런 건 비공개 시트·드라이브에만 둔다.
- 공개 데이터는 Apps Script `studyJson`과 `scripts/meeting_notes.py`의 `public_study`가 두 번 거른다. 이 필터를 약하게 만들지 않는다.

## 4. 권한 (2순위)
- 관리(구성·탭·일감 배정·일정·설정)는 **지민과 사업PM될래용만** 한다.
- 멤버는 **구글 로그인 활동 기록 폼**으로, 지민이 정한 칸(완료·시작·불참)만 입력할 수 있다. 로그인 메일이 시트 `멤버` 탭의 메일과 같아야 반영된다.
- 멤버는 오피스·탭·구조·설정을 바꿀 수 없다. 개인 링크(`?study=닉네임#me`)는 보기와 폼 열기만 된다.
- 공개 저장소라 누구나 볼 수는 있지만 고칠 수는 없다 (머지는 지민만).

## 5. 용어
- 화면·알림에서는 **"프로젝트"** 라고 쓴다. "스터디"라고 쓰지 않는다. (코드 이름 `study`와 시트·폼 파일 이름은 연결 때문에 그대로 둔다)
- 탭 이름은 **"일정 관리"**. 로드맵은 "게임 개발" 하나뿐이고, 자소서·면접 단계는 없다.

## 6. 디자인 (오피스와 똑같이)
- 연한 라벤더 배경 위 반투명 흰 유리 패널(글래스모피즘, 뒤 흐림), 흰 테두리, 보랏빛 은은한 그림자, 둥근 캡슐 버튼.
- 색: 3D 배경 `#EDE7F5`, 화면 바탕 `#F1EFF6`, 유리 `rgba(255,255,255,.58)`, 유리 테두리 `rgba(255,255,255,.85)`, 그림자 `rgba(96,84,150,.16)`, 글자 `#24242E` / 보조 `#6F6F80`, 포인트 코발트 `#105BFF`.
- 아이콘: 먹색(`#24242E`) 선 아이콘, 반투명 흰 유리 동그라미 버튼 안.
- 로봇: 사업PM될래용(메인) 블루 `#105BFF`·그늘 `#003BCB`·하이라이트 `#489BFF`, 얼굴 `#061125`, 눈 시안 `#00F5FF`, 실버 헤드셋. 나머지 민트 `#13DDB1`, 옐로우 `#FFBC00`, 퍼플 `#974DFF`, 코랄 `#FF6B8B`, 오렌지 `#FF7A32`.
- 폰트: Pretendard. 새 CSS는 `meoffice.css`의 `--o-*` 토큰을 그대로 쓴다. 새 색을 만들지 않는다.
- 로봇 크기·카메라(쿼터뷰)는 2026-12-20에 정한 값을 유지한다.

## 7. 비용
- 멤버 로봇에는 AI를 붙이지 않는다. 로봇 상태·말·알림은 전부 규칙으로 만든다.
- 운영 비용은 0에 가깝게: GitHub Pages, GitHub Actions, Apps Script, 디스코드 웹훅만 쓴다. Gemini는 회의 녹음 정리에만, 새 녹음이 있을 때만 쓴다.

## 8. 어디에 무엇이 있나 (비밀값 없이 이름만)
- 사이트: Workspace는 https://darudari.github.io/pm-workspace/ (오피스 `#me`, 일정 관리 탭 `?tab=study#me`). 데이터 파일은 여전히 이 저장소 GitHub Pages `docs/pm-dashboard`에서 나간다.
- 로봇 = 멤버: `study.json`의 `members[].robot`(mint·pudding·popo·mochi·coco). 사업PM될래용 = 관리자(luda).
- 디스코드 (보내는 이름: 사업PM될래용): `#pm-일정알림`(일정·일감·마감·불참), `#pm-주간정리`(회의 요약·주간 정리). 웹훅 주소는 GitHub Secrets·Apps Script 속성에만 있다.
- 구글 드라이브 공유 폴더 안:
  - `스터디 관리` 시트: 멤버 · 일감 · 일정 · 로드맵 · 불참 탭 (파일 이름은 바꾸지 않는다)
  - `사업PM 스터디 활동 기록` 폼 (구글 로그인 필수)
  - `회의 녹음` 폴더
- Apps Script 프로젝트 `회의록 정리`: `Code.gs`(= `apps_script/meeting_notes.gs`), `study_board.gs`, `notion_tasks.gs`. 저장소 파일을 고치면 Apps Script에도 같은 내용으로 저장한다.
- 노션: 팀프로젝트 워크스페이스 `Game Business Workspace`. 팀원은 노션에서 일하고(업무 DB 상태·담당·마감), 오피스는 노션이 못 하는 자동화(회의록→일감→노션, 노션 변경→디스코드, 마감 알림, 로봇 현황)를 맡는다. 같은 칸을 둘 다 바꾸면 오피스(시트)가 이긴다. 회의록 DB에는 요약만, 채용·면접 내용은 안 보낸다. 연동 키·DB ID·사람→닉네임 표는 Apps Script 속성에만 있다.
- 비공개 저장소 `darudari/pm-meetings`: 회의록, `schedule.json`, `study.json` 원본. GitHub Actions(`meeting_notes.yml`, 20분마다)가 공개용 칸만 이 저장소로 복사한다. 필요 Secret: `MEETINGS_REPO_TOKEN`(읽기 전용).
- 회의록 흐름: 디스코드 녹음(Craig) → 드라이브 `회의 녹음` → Apps Script + Gemini 요약 → 일정은 `#pm-일정알림`과 사이트, 요약은 `#pm-주간정리`와 비공개 저장소, 채용·면접 이야기는 드라이브 비공개 폴더에만.
- 자세한 설명: `docs/study/README.md`, `docs/pm-dashboard/README.md`
