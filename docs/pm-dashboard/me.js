/* Workspace(#me: 오피스·일정 관리·게임·장르 비교·순위 변동)는 2026-12-21에 별도 사이트로 옮겼다.
   새 주소: https://darudari.github.io/pm-workspace/  (화면 코드는 darudari/pm-workspace 저장소)
   예전 링크(…/tfd-pm-workspace/#me, ?tab=study#me, ?study=닉네임#me)로 들어오면 새 주소로 보낸다.
   이 사이트(업데이트 판단 AI, 포트폴리오)의 업무 화면은 그대로 두고, 여기서 Workspace로 가는 밀기·버튼은 없다.
   같은 폴더의 meoffice.js·mestudy.js·me*.css 는 옮기기 전 사본이라 더 고치지 않는다 (#me 화면을 그리지 않으므로 동작하지 않음). */
(function () {
  const NEW = 'https://darudari.github.io/pm-workspace/';
  const go = () => { if (location.hash === '#me') location.replace(NEW + location.search + '#me'); };
  go();
  addEventListener('hashchange', go);
})();
